const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const db = require('../db');
const { requireApiKey } = require('../middleware/auth');
const r2 = require('../lib/r2');

const router = express.Router();

// 오너별 지도 설정(oc_owner_maps). 기본값은 화면 쪽 코드(public/assets/map/)가 들고 있고, 여기에는 바꾼 값만 둔다.
// settings = {
//   worlds:  { main: { template: 'flower' } },        코드 파일 지도가 없는 오너만
//   regions: { c: { label, color, img, flake, flakeColor }, ... }
// }
// 구역 값이 없으면(키 자체가 없음) 기본값이라는 뜻이다. img만은 null도 뜻이 있다: "그림 없음"(기본 그림도 안 씀).

const FLOWER_KEYS = ['c', 'n', 'e', 's', 'w'];
// 코드 파일에 지도가 있는 오너(public/assets/map/haji-map.js). 대륙 지도의 구역은 이름만 고칠 수 있다.
const CODE_MAPS = { 하지: { labelOnly: ['L', 'W', 'N', 'C', 'K', 'T', 'H', 'B'] } };
const FLAKES = ['none', 'petal', 'snow', 'leaf', 'drop']; // flower-template.js의 flakes와 같아야 한다
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const RIBBON_MAX = 20;
const LABEL_MAX = 40;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const IMAGE_SIZE = 1024;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
function uploadFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'file_too_large' });
    return res.status(400).json({ error: 'upload_failed' });
  });
}

const find = (owner) => db.prepare('SELECT * FROM oc_owner_maps WHERE owner_name = ?').get(owner);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isFlower = (key) => FLOWER_KEYS.includes(key);
const isLabelOnly = (owner, key) => Object.hasOwn(CODE_MAPS, owner) && CODE_MAPS[owner].labelOnly.includes(key);

function readSettings(row) {
  const s = JSON.parse(row.settings);
  return { ...s, regions: s.regions || {} };
}

function toJson(row) {
  const { worlds, regions } = readSettings(row);
  const out = {};
  for (const [key, r] of Object.entries(regions)) {
    out[key] = r.img ? { ...r, img: r2.toPublicUrl(r.img, row.updated_at) } : r;
  }
  return { owner: row.owner_name, ribbon: row.ribbon, worlds: worlds || {}, regions: out, updatedAt: row.updated_at };
}

// 저장돼 있는 설정을 읽어 고쳐 쓴다(사이에 await가 없어야 다른 요청과 섞이지 않는다).
function change(owner, mutate) {
  return db.transaction(() => {
    const row = find(owner);
    if (!row) return null;
    const settings = readSettings(row);
    const ribbon = mutate(settings) ?? { value: row.ribbon };
    for (const [key, r] of Object.entries(settings.regions)) if (!Object.keys(r).length) delete settings.regions[key];
    db.prepare('UPDATE oc_owner_maps SET ribbon = ?, settings = ?, updated_at = ? WHERE id = ?')
      .run(ribbon.value, JSON.stringify(settings), Math.max(Date.now(), row.updated_at + 1), row.id);
    return find(owner);
  })();
}

// 구역 값 하나를 검사한다. 비우면(null · '') "기본값으로"라는 뜻이라 통과. 잘못됐으면 오류 이름을 돌려준다.
const CHECKS = {
  label: (v) => (typeof v === 'string' && v.trim().length <= LABEL_MAX ? null : 'bad_label'),
  color: (v) => (typeof v === 'string' && COLOR_RE.test(v) ? null : 'bad_color'),
  flake: (v) => (FLAKES.includes(v) ? null : 'bad_flake'),
  flakeColor: (v) => (typeof v === 'string' && COLOR_RE.test(v) ? null : 'bad_color'),
};
const cleanValue = (v) => (typeof v === 'string' ? v.trim() : v) || null;

function checkRegions(owner, regions) {
  if (!isObject(regions)) return 'bad_request';
  for (const [key, patch] of Object.entries(regions)) {
    if (!isObject(patch)) return 'bad_request';
    if (!isFlower(key) && !isLabelOnly(owner, key)) return 'bad_region';
    for (const [field, value] of Object.entries(patch)) {
      if (!Object.hasOwn(CHECKS, field) || (field !== 'label' && !isFlower(key))) return 'bad_field';
      if (cleanValue(value) !== null) {
        const error = CHECKS[field](value);
        if (error) return error;
      }
    }
  }
  return null;
}

router.get('/', (req, res) => {
  res.json({ items: db.prepare('SELECT * FROM oc_owner_maps ORDER BY id').all().map(toJson) });
});

// 보낸 값만 고친다(안 보낸 구역 · 칸은 그대로). null이나 ''을 보내면 그 값을 지워 기본값으로 돌린다.
// 지도가 없으면 만든다. 그림은 아래 /image로 따로 다룬다.
router.put('/:owner', requireApiKey, (req, res) => {
  const { owner } = req.params;
  const body = isObject(req.body) ? req.body : {};
  if (!db.prepare('SELECT 1 FROM oc_owners WHERE name = ?').get(owner)) return res.status(400).json({ error: 'bad_owner' });
  const ribbon = cleanValue(body.ribbon);
  if (ribbon !== null && (typeof ribbon !== 'string' || ribbon.length > RIBBON_MAX)) return res.status(400).json({ error: 'bad_ribbon' });
  const regions = body.regions ?? {};
  const error = checkRegions(owner, regions);
  if (error) return res.status(400).json({ error });

  const created = !find(owner);
  if (created) {
    const settings = Object.hasOwn(CODE_MAPS, owner) ? {} : { worlds: { main: { template: 'flower' } } };
    db.prepare('INSERT INTO oc_owner_maps (owner_name, settings, updated_at) VALUES (?, ?, ?)').run(owner, JSON.stringify(settings), Date.now());
  }
  const row = change(owner, (s) => {
    for (const [key, patch] of Object.entries(regions)) {
      const r = s.regions[key] = s.regions[key] || {};
      for (const [field, raw] of Object.entries(patch)) {
        const value = cleanValue(raw);
        if (value === null) delete r[field];
        else r[field] = /color$/i.test(field) ? value.toUpperCase() : value;
      }
    }
    return body.ribbon !== undefined ? { value: ribbon } : undefined;
  });
  res.status(created ? 201 : 200).json(toJson(row));
});

// 지도 없애기. 코드 파일 지도가 있는 오너는 기본값으로 돌아간다. 캐릭터의 region은 건드리지 않는다(다시 만들면 돌아온다).
router.delete('/:owner', requireApiKey, async (req, res) => {
  const row = find(req.params.owner);
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.prepare('DELETE FROM oc_owner_maps WHERE id = ?').run(row.id);
  try {
    await r2.deleteFolder(`images/maps/${row.id}/`);
  } catch (err) {
    console.error(`map ${row.id}: image folder cleanup failed:`, err);
  }
  res.status(204).end();
});

// 구역 그림. 긴 변 1024 webp 하나만 둔다(원본은 안 남김). 같은 자리에 덮어쓰므로 주소의 ?v=로 캐시를 깬다.
router.post('/:owner/regions/:key/image', requireApiKey, uploadFile, async (req, res) => {
  const { owner, key } = req.params;
  const row = find(owner);
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (!isFlower(key)) return res.status(400).json({ error: 'bad_region' });
  if (!req.file) return res.status(400).json({ error: 'bad_request' });
  if (!IMAGE_TYPES.includes(req.file.mimetype)) return res.status(400).json({ error: 'unsupported_type' });
  let small;
  try {
    small = await sharp(req.file.buffer).rotate()
      .resize({ width: IMAGE_SIZE, height: IMAGE_SIZE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer();
  } catch {
    return res.status(400).json({ error: 'bad_image' });
  }
  const img = `images/maps/${row.id}/${key}.webp`;
  await r2.uploadObject(img, small, 'image/webp');
  const saved = change(owner, (s) => { s.regions[key] = { ...s.regions[key], img }; });
  // 올리는 사이에 지도가 없어졌으면 방금 올린 파일도 치운다
  if (!saved || saved.id !== row.id) {
    await r2.deleteObject(img);
    return res.status(404).json({ error: 'not_found' });
  }
  res.status(201).json(toJson(saved));
});

// 그림 지우기. 기본은 "그림 없음"(색만 칠한 땅), ?default=1이면 코드 파일의 기본 그림으로 돌린다.
router.delete('/:owner/regions/:key/image', requireApiKey, async (req, res) => {
  const { owner, key } = req.params;
  const row = find(owner);
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (!isFlower(key)) return res.status(400).json({ error: 'bad_region' });
  const old = readSettings(row).regions[key]?.img;
  const saved = change(owner, (s) => {
    const r = s.regions[key] = { ...s.regions[key], img: null };
    if (req.query.default) delete r.img;
  });
  if (old) await r2.deleteObject(old);
  res.json(toJson(saved));
});

module.exports = router;
