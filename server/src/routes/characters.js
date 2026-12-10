const express = require('express');
const multer = require('multer');
const db = require('../db');
const { requireApiKey } = require('../middleware/auth');
const r2 = require('../lib/r2');
const { portraitSizes, coverSizes } = require('../lib/characterImages');

const router = express.Router();

// 캐릭터 대표 이미지(portrait) — LUNA 프로젝트의 캐릭터 초상화 기능과 동일한 저장 방식/제한을 따름:
// R2 images/portraits/{id}.{ext} 경로, png/jpeg/webp/gif만 허용, 15MB 제한.
const PORTRAIT_EXTS = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp', 'image/gif': 'gif' };
// 배경 그림(cover)도 같은 형식·제한을 쓴다.
const portraitUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function uploadPortraitFile(req, res, next) {
  portraitUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'file_too_large' });
    return res.status(400).json({ error: 'upload_failed' });
  });
}

// ── 캐릭터 이름 ──
// 조합 멤버 · 글 태그 · 그림 태그는 캐릭터를 id가 아니라 이름으로 가리킨다. 그래서
// ① 이름은 전체 캐릭터에서 하나만 쓸 수 있게 막고(겹치면 어느 캐릭터 태그인지 모름)
// ② 이름을 바꾸면 이 세 곳의 이름도 같이 바꾼다. 이미 새 이름이 붙어 있던 글·그림·조합에서는 하나로 합친다.
const NAME_REF_TABLES = ['oc_combo_members', 'oc_story_characters', 'oc_image_characters'];

// renames: [[예전 이름, 새 이름], ...]. 트랜잭션 안에서 부른다.
// 두 캐릭터가 서로 이름을 맞바꾸는 경우에도 섞이지 않도록 임시 이름을 거쳐 두 번에 나눠 바꾼다.
function renameRefs(renames) {
  const list = renames.filter(([from, to]) => from && to && from !== to);
  if (!list.length) return;
  const temp = (i) => `\u0000rename:${i}`;
  for (const table of NAME_REF_TABLES) {
    const toTemp = db.prepare(`UPDATE ${table} SET character_name = ? WHERE character_name = ?`);
    const toNew = db.prepare(`UPDATE OR IGNORE ${table} SET character_name = ? WHERE character_name = ?`);
    const dropLeft = db.prepare(`DELETE FROM ${table} WHERE character_name = ?`);
    list.forEach(([from], i) => toTemp.run(temp(i), from));
    list.forEach(([, to], i) => {
      toNew.run(to, temp(i));
      dropLeft.run(temp(i)); // 남은 것 = 이미 새 이름이 있던 곳 → 하나로 합침
    });
  }
}

// 이름이 겹치는 다른 캐릭터(오너 · 그룹 포함). 없으면 null.
function nameOwner(name, exceptId) {
  return db.prepare(`SELECT c.id, c.name, o.name AS owner, s.label AS grp
    FROM oc_characters c JOIN oc_subgroups s ON s.id = c.subgroup_id JOIN oc_owners o ON o.id = s.owner_id
    WHERE c.name = ? AND c.id != ?`).get(name, exceptId ?? -1) || null;
}

// 트리 안에서 겹치는 이름. 없으면 null.
function duplicateInTree(tree) {
  const seen = new Map();
  for (const owner of (tree.owners || [])) {
    for (const sub of (owner.subgroups || [])) {
      for (const ch of (sub.characters || [])) {
        const name = String(ch.name || '').trim();
        if (!name) continue;
        if (seen.has(name)) return { name, first: seen.get(name), second: { owner: owner.name, grp: sub.label } };
        seen.set(name, { owner: owner.name, grp: sub.label });
      }
    }
  }
  return null;
}

function loadTree() {
  const owners = db.prepare('SELECT * FROM oc_owners ORDER BY sort_order').all();
  const subgroups = db.prepare('SELECT * FROM oc_subgroups ORDER BY sort_order').all();
  const characters = db.prepare('SELECT * FROM oc_characters ORDER BY sort_order').all();
  const sections = db.prepare('SELECT * FROM oc_character_sections ORDER BY sort_order').all();

  const sectionsByChar = new Map();
  for (const s of sections) {
    if (!sectionsByChar.has(s.character_id)) sectionsByChar.set(s.character_id, []);
    sectionsByChar.get(s.character_id).push({ title: s.title, content: s.content });
  }

  const charsBySubgroup = new Map();
  for (const c of characters) {
    if (!charsBySubgroup.has(c.subgroup_id)) charsBySubgroup.set(c.subgroup_id, []);
    charsBySubgroup.get(c.subgroup_id).push({
      id: c.id,
      publicCode: c.public_code,
      name: c.name,
      gender: c.gender,
      isCouple: c.is_couple,
      note: c.note,
      portraitUrl: r2.toPublicUrl(c.portrait_path, c.portrait_updated_at),
      // 줄인 판은 없으면 null — 화면은 원본으로 대신 보여 준다.
      portraitViewUrl: r2.toPublicUrl(c.portrait_view_path, c.portrait_updated_at),
      portraitThumbUrl: r2.toPublicUrl(c.portrait_thumb_path, c.portrait_updated_at),
      tagline: c.tagline || '',
      region: c.region || '',
      coverUrl: r2.toPublicUrl(c.cover_path, c.cover_updated_at),
      coverViewUrl: r2.toPublicUrl(c.cover_view_path, c.cover_updated_at),
      coverColor: c.cover_color || '',
      info: {
        look: c.info_look || '',
        vibe: c.info_vibe || '',
        speech: c.info_speech || '',
        speechEx: c.info_speech_ex || '',
        personality: c.info_personality || '',
        habits: c.info_habits || '',
      },
      customSections: sectionsByChar.get(c.id) || [],
    });
  }

  const subsByOwner = new Map();
  for (const sg of subgroups) {
    if (!subsByOwner.has(sg.owner_id)) subsByOwner.set(sg.owner_id, []);
    subsByOwner.get(sg.owner_id).push({
      label: sg.label,
      code: sg.code,
      characters: charsBySubgroup.get(sg.id) || [],
    });
  }

  return {
    owners: owners.map((o) => ({
      name: o.name,
      code: o.code,
      subgroups: subsByOwner.get(o.id) || [],
    })),
  };
}

const replaceTree = db.transaction((tree) => {
  // PUT /characters used to just DELETE the whole owners/subgroups/characters tree and
  // re-INSERT it from scratch on every save. Since oc_characters.id is a plain
  // INTEGER PRIMARY KEY (not AUTOINCREMENT), that reassigned — and silently reused —
  // every character's id on every admin edit (add/reorder/move), even though
  // portrait_path (images/portraits/{id}.ext), the /:id/portrait routes, and
  // character.html's ?id= URL all key directly off that id. A client with a
  // still-open character page (or a stale URL) would then upload/edit onto whatever
  // *other* character had been reassigned its old id. See CLAUDE.md 2026-08-17 entry.
  //
  // So: characters that already exist are UPDATEd in place (id — and thus portrait —
  // never moves), only genuinely new characters get INSERTed, and only characters
  // actually removed from the tree get DELETEd. Owners/subgroups have no client-held
  // references anywhere else, so they're still simply replaced each save; the new
  // subgroups are created *before* the old ones are dropped so every kept character
  // gets repointed to its new subgroup_id before the old subgroup (and the cascade
  // that would otherwise take the character down with it) is deleted.
  const oldOwnerIds = db.prepare('SELECT id FROM oc_owners').all().map((r) => r.id);
  const oldSubgroupIds = db.prepare('SELECT id FROM oc_subgroups').all().map((r) => r.id);
  const existingCharIds = new Set(db.prepare('SELECT id FROM oc_characters').all().map((r) => r.id));
  const oldNames = new Map(db.prepare('SELECT id, name FROM oc_characters').all().map((r) => [r.id, r.name]));
  const renames = [];

  const insertOwner = db.prepare('INSERT INTO oc_owners (name, code, sort_order) VALUES (?, ?, ?)');
  const insertSub = db.prepare('INSERT INTO oc_subgroups (owner_id, label, code, sort_order) VALUES (?, ?, ?, ?)');
  const insertChar = db.prepare(`INSERT INTO oc_characters
    (public_code, subgroup_id, name, gender, is_couple, sort_order, note, info_look, info_vibe, info_speech, info_speech_ex, info_personality, info_habits)
    VALUES (@publicCode, @subgroupId, @name, @gender, @isCouple, @sortOrder, @note, @look, @vibe, @speech, @speechEx, @personality, @habits)`);
  const updateChar = db.prepare(`UPDATE oc_characters SET
    public_code = @publicCode, subgroup_id = @subgroupId, name = @name, gender = @gender,
    is_couple = @isCouple, sort_order = @sortOrder, note = @note, info_look = @look,
    info_vibe = @vibe, info_speech = @speech, info_speech_ex = @speechEx,
    info_personality = @personality, info_habits = @habits
    WHERE id = @id`);
  const deleteSections = db.prepare('DELETE FROM oc_character_sections WHERE character_id = ?');
  const insertSection = db.prepare('INSERT INTO oc_character_sections (character_id, title, content, sort_order) VALUES (?, ?, ?, ?)');

  // 삭제 되돌리기: 클라이언트가 "지우기 직전 트리"를 다시 저장하면, 그 안의 지워진 캐릭터는
  // 원래 id를 들고 온다. 이런 id(예전에 발급됐지만 지금 행이 없는 id)는 새 id를 주지 않고 그
  // id 그대로 되살린다 — AUTOINCREMENT라 지워진 id는 다른 캐릭터에게 다시 발급되지 않으므로
  // 겹칠 일이 없고, 연성 글의 ?id= 링크도 그대로 이어진다.
  // 캐릭터를 지워도 R2의 대표 그림 파일은 지우지 않으므로(DB 연결만 끊김), 트리에 담겨 온
  // portraitUrl이 바로 그 id의 대표 그림 경로(images/portraits/{id}.{ext})일 때만 연결을 되살린다.
  // 다른 캐릭터의 그림 경로를 붙이는 일은 이 형식 검사로 막힌다.
  // 줄인 판(-view/-thumb)과 배경 그림도 같은 방식으로, 한 줄 소개·구역·배경 색은 트리 값 그대로 되살린다.
  // ⚠ oc_characters에 칸을 더하면 여기 INSERT에도 넣어야 되돌리기 때 빠지지 않는다.
  const maxIssuedId = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'oc_characters'").get()?.seq || 0;
  const restoreChar = db.prepare(`INSERT INTO oc_characters
    (id, public_code, subgroup_id, name, gender, is_couple, sort_order, note, info_look, info_vibe, info_speech, info_speech_ex, info_personality, info_habits,
     portrait_path, portrait_updated_at, portrait_view_path, portrait_thumb_path,
     tagline, region, cover_path, cover_updated_at, cover_view_path, cover_color)
    VALUES (@id, @publicCode, @subgroupId, @name, @gender, @isCouple, @sortOrder, @note, @look, @vibe, @speech, @speechEx, @personality, @habits,
     @portraitPath, @portraitUpdatedAt, @portraitViewPath, @portraitThumbPath,
     @tagline, @region, @coverPath, @coverUpdatedAt, @coverViewPath, @coverColor)`);
  // url이 정확히 images/{folder}/{id}{suffix} 꼴일 때만 경로와 ?v= 값을 돌려준다.
  const ORIGINAL = String.raw`\.(?:png|jpe?g|webp|gif)`;
  const ownPath = (id, url, folder, suffix) => {
    const m = new RegExp(String.raw`(?:^|/)(images/${folder}/(\d+)${suffix})(?:\?v=(\d+))?$`).exec(url || '');
    if (!m || Number(m[2]) !== id) return { path: null, v: null };
    return { path: m[1], v: m[3] ? Number(m[3]) : null };
  };
  const restorableImages = (id, ch) => {
    const portrait = ownPath(id, ch.portraitUrl, 'portraits', ORIGINAL);
    const cover = ownPath(id, ch.coverUrl, 'covers', ORIGINAL);
    return {
      portraitPath: portrait.path,
      portraitUpdatedAt: portrait.v,
      portraitViewPath: portrait.path ? ownPath(id, ch.portraitViewUrl, 'portraits', String.raw`-view\.webp`).path : null,
      portraitThumbPath: portrait.path ? ownPath(id, ch.portraitThumbUrl, 'portraits', String.raw`-thumb\.webp`).path : null,
      coverPath: cover.path,
      coverUpdatedAt: cover.v,
      coverViewPath: cover.path ? ownPath(id, ch.coverViewUrl, 'covers', String.raw`-view\.webp`).path : null,
      tagline: ch.tagline || null,
      region: ch.region || null,
      coverColor: COLOR_RE.test(ch.coverColor || '') ? ch.coverColor : null,
    };
  };

  const keptCharIds = new Set();

  (tree.owners || []).forEach((owner, oi) => {
    const ownerId = insertOwner.run(owner.name, owner.code || null, oi).lastInsertRowid;
    (owner.subgroups || []).forEach((sub, si) => {
      const subId = insertSub.run(ownerId, sub.label, sub.code || null, si).lastInsertRowid;
      (sub.characters || []).forEach((ch, ci) => {
        const info = ch.info || {};
        const fields = {
          publicCode: ch.publicCode || null,
          subgroupId: subId,
          name: ch.name,
          gender: ch.gender ? 1 : 0,
          isCouple: ch.isCouple ? 1 : 0,
          sortOrder: ci,
          note: ch.note || null,
          look: info.look || null,
          vibe: info.vibe || null,
          speech: info.speech || null,
          speechEx: info.speechEx || null,
          personality: info.personality || null,
          habits: info.habits || null,
        };

        let charId;
        if (ch.id != null && existingCharIds.has(ch.id)) {
          if (oldNames.get(ch.id) !== fields.name) renames.push([oldNames.get(ch.id), fields.name]);
          updateChar.run({ ...fields, id: ch.id });
          charId = ch.id;
        } else if (Number.isInteger(ch.id) && ch.id > 0 && ch.id <= maxIssuedId && !keptCharIds.has(ch.id)) {
          restoreChar.run({ ...fields, id: ch.id, ...restorableImages(ch.id, ch) });
          charId = ch.id;
        } else {
          charId = insertChar.run(fields).lastInsertRowid;
        }
        keptCharIds.add(charId);

        deleteSections.run(charId);
        (ch.customSections || []).forEach((sec, secIdx) => {
          insertSection.run(charId, sec.title || '', sec.content || '', secIdx);
        });
      });
    });
  });

  renameRefs(renames);

  // Characters that existed before but weren't in the new tree were removed via the
  // admin UI — drop them now (their sections cascade-delete with them).
  for (const oldId of existingCharIds) {
    if (!keptCharIds.has(oldId)) {
      db.prepare('DELETE FROM oc_characters WHERE id = ?').run(oldId);
    }
  }

  // Every kept character has already been repointed to a freshly inserted subgroup
  // above, so the old subgroups (and owners) are now safe to drop with no cascade
  // touching anything we meant to keep.
  if (oldSubgroupIds.length) {
    db.prepare(`DELETE FROM oc_subgroups WHERE id IN (${oldSubgroupIds.map(() => '?').join(',')})`).run(...oldSubgroupIds);
  }
  if (oldOwnerIds.length) {
    db.prepare(`DELETE FROM oc_owners WHERE id IN (${oldOwnerIds.map(() => '?').join(',')})`).run(...oldOwnerIds);
  }
});

router.get('/', (req, res) => {
  res.json(loadTree());
});

router.put('/', requireApiKey, (req, res) => {
  const dup = duplicateInTree(req.body || {});
  if (dup) return res.status(409).json({ error: 'name_taken', name: dup.name, owner: dup.first.owner, group: dup.first.grp });
  replaceTree(req.body || {});
  res.json(loadTree());
});

router.put('/:id', requireApiKey, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM oc_characters WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not_found' });

  const body = req.body || {};
  const info = body.info || {};
  const newName = body.name != null ? String(body.name).trim() : existing.name;
  if (!newName) return res.status(400).json({ error: 'bad_request' });
  const taken = nameOwner(newName, id);
  if (taken) return res.status(409).json({ error: 'name_taken', name: newName, owner: taken.owner, group: taken.grp });
  // 사는 구역: 지도 정의(public/assets/map/*.js)의 구역 키. 짧은 영문 키 또는 빈 값만 받는다.
  if (body.region != null && body.region !== '' && !/^[A-Za-z]{1,8}$/.test(body.region)) {
    return res.status(400).json({ error: 'bad_region' });
  }
  // 배경 색: '#RRGGBB' 또는 빈 값(= 기본 연보라). 그 밖의 값은 거절한다.
  if (body.coverColor != null && body.coverColor !== '' && !COLOR_RE.test(body.coverColor)) {
    return res.status(400).json({ error: 'bad_color' });
  }
  // 글 내용 저장과 이름 따라 바꾸기(조합 · 글 · 그림 태그)를 한 번에 — 중간에 실패하면 둘 다 안 바뀐다.
  db.transaction(() => {
    db.prepare(`UPDATE oc_characters SET
      name = @name, gender = @gender, is_couple = @isCouple, note = @note,
      tagline = @tagline, cover_color = @coverColor, region = @region,
      info_look = @look, info_vibe = @vibe, info_speech = @speech, info_speech_ex = @speechEx,
      info_personality = @personality, info_habits = @habits
      WHERE id = @id`).run({
      id,
      name: newName,
      gender: body.gender != null ? (body.gender ? 1 : 0) : existing.gender,
      isCouple: body.isCouple != null ? (body.isCouple ? 1 : 0) : existing.is_couple,
      note: body.note ?? existing.note,
      tagline: body.tagline != null ? (String(body.tagline).trim() || null) : existing.tagline,
      coverColor: body.coverColor != null ? (body.coverColor || null) : existing.cover_color,
      region: body.region != null ? (body.region || null) : existing.region,
      look: info.look ?? existing.info_look,
      vibe: info.vibe ?? existing.info_vibe,
      speech: info.speech ?? existing.info_speech,
      speechEx: info.speechEx ?? existing.info_speech_ex,
      personality: info.personality ?? existing.info_personality,
      habits: info.habits ?? existing.info_habits,
    });

    if (Array.isArray(body.customSections)) {
      db.prepare('DELETE FROM oc_character_sections WHERE character_id = ?').run(id);
      const insertSection = db.prepare('INSERT INTO oc_character_sections (character_id, title, content, sort_order) VALUES (?, ?, ?, ?)');
      body.customSections.forEach((sec, i) => insertSection.run(id, sec.title || '', sec.content || '', i));
    }

    renameRefs([[existing.name, newName]]);
  })();

  res.json(loadTree());
});

// A컷(portrait)과 배경 그림(cover) 올리기·지우기. 원본은 그대로 두고 줄인 판을 같이 만든다
// (lib/characterImages.js). 줄인 판 만들기가 실패해도 원본은 올라가고, 화면은 원본으로 대신 보여 준다.
const IMAGE_KINDS = {
  portrait: {
    folder: 'portraits',
    cols: { path: 'portrait_path', at: 'portrait_updated_at', sized: { viewPath: 'portrait_view_path', thumbPath: 'portrait_thumb_path' } },
    makeSizes: portraitSizes,
    urls: (row) => ({
      portraitUrl: r2.toPublicUrl(row.portrait_path, row.portrait_updated_at),
      portraitViewUrl: r2.toPublicUrl(row.portrait_view_path, row.portrait_updated_at),
      portraitThumbUrl: r2.toPublicUrl(row.portrait_thumb_path, row.portrait_updated_at),
    }),
  },
  cover: {
    folder: 'covers',
    cols: { path: 'cover_path', at: 'cover_updated_at', sized: { viewPath: 'cover_view_path' } },
    makeSizes: coverSizes,
    urls: (row) => ({
      coverUrl: r2.toPublicUrl(row.cover_path, row.cover_updated_at),
      coverViewUrl: r2.toPublicUrl(row.cover_view_path, row.cover_updated_at),
    }),
  },
};

function imageRoutes(kind) {
  const { folder, cols, makeSizes, urls } = IMAGE_KINDS[kind];
  const sized = Object.entries(cols.sized); // [[결과 키, DB 칸], ...]

  router.post(`/:id/${kind}`, requireApiKey, uploadPortraitFile, async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM oc_characters WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'not_found' });
    if (!req.file) return res.status(400).json({ error: 'bad_request' });
    const ext = PORTRAIT_EXTS[req.file.mimetype];
    if (!ext) return res.status(400).json({ error: 'unsupported_type' });

    const path = `images/${folder}/${id}.${ext}`;
    await r2.uploadObject(path, req.file.buffer, req.file.mimetype);
    let sizes = {};
    try {
      sizes = await makeSizes(id, req.file.buffer, req.file.mimetype);
    } catch (err) {
      console.error(`${kind} resize failed for character ${id}:`, err);
    }
    if (existing[cols.path] && existing[cols.path] !== path) await r2.deleteObject(existing[cols.path]);
    // 줄인 판이 이번에 안 생겼으면(gif · 실패) 예전 줄인 판을 지운다 — 남겨 두면 옛 그림이 보인다.
    for (const [key, col] of sized) {
      if (!sizes[key] && existing[col]) await r2.deleteObject(existing[col]);
    }

    const params = { id, path, at: Date.now() };
    sized.forEach(([key], i) => { params[`s${i}`] = sizes[key] || null; });
    db.prepare(`UPDATE oc_characters SET ${cols.path} = @path, ${cols.at} = @at${
      sized.map(([, col], i) => `, ${col} = @s${i}`).join('')} WHERE id = @id`).run(params);
    res.status(201).json(urls(db.prepare('SELECT * FROM oc_characters WHERE id = ?').get(id)));
  });

  router.delete(`/:id/${kind}`, requireApiKey, async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM oc_characters WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'not_found' });
    const all = [cols.path, ...sized.map(([, col]) => col)];
    for (const col of all) {
      if (existing[col]) await r2.deleteObject(existing[col]);
    }
    db.prepare(`UPDATE oc_characters SET ${[...all, cols.at].map((c) => `${c} = NULL`).join(', ')} WHERE id = ?`).run(id);
    res.status(204).end();
  });

  // 원본 내려받기: R2의 원본을 "{캐릭터 이름}.{ext}" 파일로 내려준다.
  // 누구 그림까지 받게 할지는 아직 안 정해져서 지금은 모두 허용(읽기라 API 키도 안 받음 — HANDOVER 4.4).
  router.get(`/:id/${kind}/download`, async (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM oc_characters WHERE id = ?').get(id);
    if (!row || !row[cols.path]) return res.status(404).json({ error: 'not_found' });
    let buf;
    try {
      buf = await r2.getObjectBuffer(row[cols.path]);
    } catch (err) {
      if (err && (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404)) return res.status(404).json({ error: 'not_found' });
      throw err;
    }
    if (!buf) return res.status(404).json({ error: 'not_found' });
    const ext = row[cols.path].split('.').pop();
    const type = Object.keys(PORTRAIT_EXTS).find((t) => PORTRAIT_EXTS[t] === ext) || 'application/octet-stream';
    const suffix = kind === 'cover' ? ' 배경' : '';
    // 한글 이름은 filename*(UTF-8)로, 옛 브라우저용 filename은 영문으로.
    const fallback = `character-${id}${kind === 'cover' ? '-cover' : ''}.${ext}`;
    const utf8 = encodeURIComponent(`${row.name}${suffix}.${ext}`);
    res.set({
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${fallback}"; filename*=UTF-8''${utf8}`,
      'Cache-Control': 'no-store',
    });
    res.send(buf);
  });
}

imageRoutes('portrait');
imageRoutes('cover');

module.exports = router;
