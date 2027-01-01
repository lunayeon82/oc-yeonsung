const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const db = require('../db');
const { requireApiKey } = require('../middleware/auth');
const r2 = require('../lib/r2');
const { generatePid } = require('../lib/pid');
const { cleanHtml } = require('../lib/cleanHtml');
const { isGif } = require('../lib/characterImages');

const router = express.Router();

// 장은 오너를 이름으로 가리킨다(oc_owners.id는 캐릭터 트리를 저장할 때마다 바뀐다 — schema.sql 참고).
// 지금 화면에는 오너 이름을 바꾸는 기능이 없다. DB에서 직접 바꾸면 oc_world_pages.owner_name도 같이 바꿔야
// 하고, 안 바꿔도 장이 지워지지는 않는다(옛 이름 밑에 남아 안 보일 뿐).

const PID_RE = /^[a-z0-9]{8}$/;
const TITLE_MAX = 60;
const IMAGE_EXTS = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp', 'image/gif': 'gif' };
const VIEW_WIDTH = 1600;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
function uploadFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'file_too_large' });
    return res.status(400).json({ error: 'upload_failed' });
  });
}

const toJson = (row) => ({ pid: row.pid, owner: row.owner_name, title: row.title, body: row.body, updatedAt: row.updated_at });
const find = (pid) => db.prepare('SELECT * FROM oc_world_pages WHERE pid = ?').get(pid);
const listOf = (owner) => db.prepare('SELECT * FROM oc_world_pages WHERE owner_name = ? ORDER BY sort_order, created_at').all(owner);
const cleanTitle = (v) => String(v ?? '').trim().slice(0, TITLE_MAX);

// 화면이 들고 있던 판(updatedAt)과 지금 저장된 판이 다르면 그 사이에 다른 사람이 고친 것.
// updatedAt을 안 보내면 확인하지 않는다("그래도 덮어쓰기").
const isStale = (row, updatedAt) => updatedAt != null && updatedAt !== '' && Number(updatedAt) !== row.updated_at;

router.get('/', (req, res) => {
  const owner = String(req.query.owner || '').trim();
  if (!owner) return res.status(400).json({ error: 'bad_request' });
  res.json({ items: listOf(owner).map(toJson) });
});

// pid는 화면이 미리 정해 보낼 수 있다 — 저장하기 전에 올린 사진이 그 장 폴더에 들어가야 해서.
router.post('/', requireApiKey, (req, res) => {
  const { owner, title, body, pid = generatePid() } = req.body || {};
  if (!PID_RE.test(pid)) return res.status(400).json({ error: 'bad_request' });
  if (!db.prepare('SELECT 1 FROM oc_owners WHERE name = ?').get(String(owner || ''))) return res.status(400).json({ error: 'bad_owner' });
  if (find(pid)) return res.status(409).json({ error: 'already_exists' });
  const now = Date.now();
  db.prepare(`INSERT INTO oc_world_pages (pid, owner_name, title, body, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM oc_world_pages WHERE owner_name = ?), ?, ?)`)
    .run(pid, owner, cleanTitle(title), cleanHtml(body), owner, now, now);
  res.status(201).json(toJson(find(pid)));
});

// 장 순서. 목록에 없는 장(그 사이 다른 사람이 만든 것)은 뒤에 그대로 이어진다.
router.put('/order', requireApiKey, (req, res) => {
  const { owner, order } = req.body || {};
  if (!owner || !Array.isArray(order)) return res.status(400).json({ error: 'bad_request' });
  db.transaction(() => {
    const now = listOf(owner).map((r) => r.pid);
    const wanted = [...new Set(order)].filter((p) => now.includes(p));
    const set = db.prepare('UPDATE oc_world_pages SET sort_order = ? WHERE pid = ?');
    [...wanted, ...now.filter((p) => !wanted.includes(p))].forEach((p, i) => set.run(i, p));
  })();
  res.json({ items: listOf(owner).map(toJson) });
});

router.put('/:pid', requireApiKey, (req, res) => {
  const row = find(req.params.pid);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const { title, body, updatedAt } = req.body || {};
  if (isStale(row, updatedAt)) return res.status(409).json({ error: 'changed', page: toJson(row) });
  db.prepare('UPDATE oc_world_pages SET title = ?, body = ?, updated_at = ? WHERE pid = ?').run(
    title !== undefined ? cleanTitle(title) : row.title,
    body !== undefined ? cleanHtml(body) : row.body,
    Math.max(Date.now(), row.updated_at + 1),
    row.pid,
  );
  res.json(toJson(find(row.pid)));
});

router.delete('/:pid', requireApiKey, async (req, res) => {
  const row = find(req.params.pid);
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (isStale(row, req.query.updatedAt)) return res.status(409).json({ error: 'changed', page: toJson(row) });
  db.prepare('DELETE FROM oc_world_pages WHERE pid = ?').run(row.pid);
  // 그 장의 사진 폴더도 지운다. 단, 사진을 복사해 붙인 다른 장이 있으면 그쪽이 깨지므로 남겨 둔다.
  const folder = `images/worlds/${row.pid}/`;
  const usedElsewhere = db.prepare('SELECT 1 FROM oc_world_pages WHERE instr(body, ?) > 0').get(folder);
  if (!usedElsewhere) {
    try {
      await r2.deleteFolder(folder);
    } catch (err) {
      console.error(`world page ${row.pid}: image folder cleanup failed:`, err);
    }
  }
  res.status(204).end();
});

// 사진 올리기. 아직 저장 안 한 새 장에도 올릴 수 있어야 하므로 장이 있는지는 보지 않는다.
router.post('/:pid/images', requireApiKey, uploadFile, async (req, res) => {
  const { pid } = req.params;
  if (!PID_RE.test(pid) || !req.file) return res.status(400).json({ error: 'bad_request' });
  const ext = IMAGE_EXTS[req.file.mimetype];
  if (!ext) return res.status(400).json({ error: 'unsupported_type' });

  const base = `images/worlds/${pid}/${generatePid()}`;
  const original = `${base}.${ext}`;
  await r2.uploadObject(original, req.file.buffer, req.file.mimetype);
  // 줄인 판 만들기가 실패해도 원본은 올라갔으니 원본을 보여 준다. gif는 움직임이 사라지므로 안 줄인다.
  let shown = original;
  if (!isGif(req.file.mimetype)) {
    try {
      const view = await sharp(req.file.buffer).rotate()
        .resize({ width: VIEW_WIDTH, withoutEnlargement: true })
        .webp({ quality: 82 }).toBuffer();
      await r2.uploadObject(`${base}-view.webp`, view, 'image/webp');
      shown = `${base}-view.webp`;
    } catch (err) {
      console.error(`world image resize failed for ${original}:`, err);
    }
  }
  res.status(201).json({ url: r2.toPublicUrl(shown) });
});

module.exports = router;
