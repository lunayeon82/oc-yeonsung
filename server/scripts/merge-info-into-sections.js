#!/usr/bin/env node
/**
 * 고정 설정 칸(oc_characters.info_*)의 내용을 자유 설정 묶음(oc_character_sections)으로 옮긴다. 한 번 돌리는 용도.
 *
 *   node scripts/merge-info-into-sections.js            ← 캐릭터별로 무엇이 바뀌는지만 보여 준다(아무것도 안 바꿈)
 *   node scripts/merge-info-into-sections.js --apply    ← 실제로 옮긴다
 *
 * - server/.env의 DB_PATH를 쓴다. 실행 위치는 server/.
 * - 외형 → 인상 → 말투 → 말투 예시 → 성격 → 습관/취향 순서로 기존 묶음 **앞에** 넣는다(화면에 보이던 순서 그대로).
 * - 같은 제목의 묶음이 이미 있으면 건너뛴다. 이어서 두 번 돌려도 결과가 같다.
 * - info_* 값은 지우지 않는다(되돌릴 근거). 그래서 옮긴 뒤 화면에서 묶음을 지우거나 제목을 바꾼 다음
 *   다시 --apply하면 그 묶음이 되살아난다 — 한 번 적용했으면 다시 돌리지 말 것.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const apply = process.argv.slice(2).includes('--apply');
const db = require('../src/db');
const { infoFromRow, foldInfo } = require('../src/lib/infoSections');

console.log(`DB: ${db.name}`);
console.log('실행 전에 DB 파일을 먼저 복사해 두세요(WAL에 남은 내용까지 담기도록 .backup을 쓴다):');
console.log(`  sqlite3 "${db.name}" ".backup '${db.name}.bak-$(date +%Y%m%d%H%M%S)'"`);
console.log('');

const short = (s) => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > 36 ? `${one.slice(0, 36)}…` : one;
};

const sectionsOf = db.prepare('SELECT id, title, content FROM oc_character_sections WHERE character_id = ? ORDER BY sort_order, id');

function makePlan() {
  const chars = db.prepare(`SELECT c.*, o.name AS owner, s.label AS grp
    FROM oc_characters c JOIN oc_subgroups s ON s.id = c.subgroup_id JOIN oc_owners o ON o.id = s.owner_id
    ORDER BY o.sort_order, s.sort_order, c.sort_order`).all();
  return {
    total: chars.length,
    items: chars
      .map((c) => ({ c, ...foldInfo(infoFromRow(c), sectionsOf.all(c.id)) }))
      .filter((p) => p.added.length || p.skipped.length),
  };
}

function report({ total, items }) {
  const moving = items.filter((p) => p.added.length);
  for (const { c, sections, added, skipped } of items) {
    console.log(`${c.id}\t${c.name} (${c.owner} · ${c.grp})`);
    for (const a of added) console.log(`\t+ ${a.title}: ${short(a.content)}`);
    for (const s of skipped) {
      const now = sections.find((x) => (x.title || '').trim() === s.title);
      console.log(`\t= ${s.title}: 이미 있어서 건너뜀${now.content.trim() === s.content.trim() ? '' : ` — 내용이 다름! 고정 칸 값: ${short(s.content)}`}`);
    }
    if (added.length) console.log(`\t  순서: ${sections.map((s) => s.title || '(제목 없음)').join(' → ')}`);
  }
  const count = (key) => items.reduce((n, p) => n + p[key].length, 0);
  console.log(`\n전체 ${total}명 · 옮길 캐릭터 ${moving.length}명 · 새 묶음 ${count('added')}개 · 건너뜀 ${count('skipped')}개`);
}

if (!apply) {
  report(makePlan());
  console.log('\n미리 보기만 했어요. 실제로 옮기려면 --apply를 붙여 다시 실행하세요.');
  process.exit(0);
}

const setSort = db.prepare('UPDATE oc_character_sections SET sort_order = ? WHERE id = ?');
const insert = db.prepare('INSERT INTO oc_character_sections (character_id, title, content, sort_order) VALUES (?, ?, ?, ?)');
// 사이트가 켜져 있어도 되도록 읽기와 쓰기를 한 트랜잭션(쓰기 잠금 먼저)으로 묶는다.
const plan = db.transaction(() => {
  const p = makePlan();
  for (const { c, sections, added } of p.items) {
    if (!added.length) continue;
    sections.forEach((s, i) => {
      if (s.id != null) setSort.run(i, s.id);
      else insert.run(c.id, s.title, s.content, i);
    });
  }
  return p;
}).immediate();
report(plan);
console.log('\n적용 끝.');
