#!/usr/bin/env node
/**
 * 이미 올라가 있는 A컷(대표 그림)의 줄인 판(-view, -thumb)을 채운다. 서버에서 한 번 돌리는 용도.
 *
 *   node scripts/fill-portrait-sizes.js            ← 무엇을 할지 목록만 보여 준다(아무것도 안 바꿈)
 *   node scripts/fill-portrait-sizes.js --apply    ← 실제로 만든다
 *   node scripts/fill-portrait-sizes.js --apply --id 16   ← 한 캐릭터만
 *
 * - server/.env의 DB_PATH · R2_* 값을 쓴다(서버의 .env 그대로). 실행 위치는 server/.
 * - 원본을 R2에서 받아 lib/characterImages.js로 줄여 올리고, DB의 portrait_view_path /
 *   portrait_thumb_path만 채운다. 원본 파일과 portrait_updated_at(?v=)은 건드리지 않는다.
 * - gif는 건너뛴다(줄인 판을 안 만드는 규칙). 이미 둘 다 있는 캐릭터도 건너뛰므로 다시 돌려도 안전하다.
 * - 원본이 R2에 없는 캐릭터(8/17 캐릭터 48 같은 경우)는 오류로 적고 다음으로 넘어간다.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const db = require('../src/db');
const r2 = require('../src/lib/r2');
const { portraitSizes, isGif } = require('../src/lib/characterImages');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const onlyId = args.includes('--id') ? Number(args[args.indexOf('--id') + 1]) : null;

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

(async () => {
  const rows = db.prepare(`SELECT id, name, portrait_path, portrait_view_path, portrait_thumb_path
    FROM oc_characters WHERE portrait_path IS NOT NULL ORDER BY id`).all()
    .filter((r) => onlyId == null || r.id === onlyId);

  const todo = [];
  let skippedGif = 0;
  let skippedDone = 0;
  for (const r of rows) {
    if (isGif(r.portrait_path)) { skippedGif++; continue; }
    if (r.portrait_view_path && r.portrait_thumb_path) { skippedDone++; continue; }
    todo.push(r);
  }

  console.log(`A컷 있는 캐릭터 ${rows.length}명 — 만들 것 ${todo.length}, gif 건너뜀 ${skippedGif}, 이미 있음 ${skippedDone}`);
  for (const r of todo) console.log(`  ${r.id}\t${r.name}\t${r.portrait_path}`);
  if (!apply) {
    console.log('\n목록만 보여 줬어요. 실제로 만들려면 --apply를 붙여 다시 실행하세요.');
    return;
  }

  const setSizes = db.prepare('UPDATE oc_characters SET portrait_view_path = ?, portrait_thumb_path = ? WHERE id = ?');
  let ok = 0;
  const failed = [];
  for (const r of todo) {
    try {
      const ext = path.extname(r.portrait_path).slice(1).toLowerCase();
      const original = await r2.getObjectBuffer(r.portrait_path);
      const { viewPath, thumbPath } = await portraitSizes(r.id, original, MIME[ext]);
      setSizes.run(viewPath, thumbPath, r.id);
      ok++;
      console.log(`  ✓ ${r.id} ${r.name}`);
    } catch (err) {
      failed.push(r);
      console.log(`  ✗ ${r.id} ${r.name}: ${err.name || ''} ${err.message}`);
    }
  }
  console.log(`\n끝: 성공 ${ok}, 실패 ${failed.length}`);
  if (failed.length) process.exitCode = 1;
})().catch((err) => { console.error(err); process.exit(1); });
