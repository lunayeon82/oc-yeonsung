#!/usr/bin/env node
/**
 * 하지 캐릭터 16명에게 사는 구역 · 한 줄 소개 · 관계를 채운다(docs/character-map/haji-seed.json). 서버에서 한 번 돌리는 용도.
 *
 *   node scripts/fill-haji-seed.js            ← 무엇이 바뀌는지 목록만 보여 준다(아무것도 안 바꿈)
 *   node scripts/fill-haji-seed.js --apply    ← 실제로 채운다
 *   node scripts/fill-haji-seed.js --file <다른 seed 경로>
 *
 * - server/.env의 DB_PATH를 쓴다. 실행 위치는 server/.
 * - 하지(오너)의 캐릭터를 **이름**으로 찾는다. 못 찾은 이름은 목록에 적고 건너뛴다.
 * - **이미 값이 있으면 덮어쓰지 않는다**: region · tagline은 비어 있을 때만, 관계는 "관계"라는 이름의
 *   자유 설정 묶음이 없을 때만 맨 끝에 하나 더한다. 그래서 다시 돌려도 안전하다.
 * - seed의 look · meta · role · placeholder* 값은 넣지 않는다(HANDOVER 6장).
 * - 구역의 세계(오윈/니모)가 캐릭터의 실제 그룹과 안 맞으면 경고만 적는다(게임즈 = 니모, 나머지 = 오윈).
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const file = args.includes('--file')
  ? path.resolve(args[args.indexOf('--file') + 1])
  : path.resolve(__dirname, '..', '..', 'docs', 'character-map', 'haji-seed.json');

const OWNER = '하지';
const NIMO_GROUPS = ['게임즈'];
const REGION_WORLD = { c: 'owin', n: 'owin', e: 'owin', s: 'owin', w: 'owin', L: 'nimo', W: 'nimo' };

const db = require('../src/db');
const seed = JSON.parse(fs.readFileSync(file, 'utf8'));

const findChar = db.prepare(`SELECT c.id, c.name, c.region, c.tagline, s.label AS grp
  FROM oc_characters c JOIN oc_subgroups s ON s.id = c.subgroup_id JOIN oc_owners o ON o.id = s.owner_id
  WHERE o.name = ? AND c.name = ?`);
const hasRelations = db.prepare("SELECT 1 FROM oc_character_sections WHERE character_id = ? AND TRIM(title) = '관계'");
const maxSort = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM oc_character_sections WHERE character_id = ?');

const plan = [];
const missing = [];
const warnings = [];
for (const s of seed) {
  const c = findChar.get(OWNER, s.name);
  if (!c) { missing.push(s.name); continue; }
  const change = { id: c.id, name: c.name, region: null, tagline: null, relations: null };
  if (!c.region && s.regionKey) change.region = s.regionKey;
  if (!c.tagline && s.tagline) change.tagline = s.tagline;
  if (Array.isArray(s.relations) && s.relations.length && !hasRelations.get(c.id)) {
    change.relations = s.relations.map((r) => `${r.who} — ${r.what}`).join('\n');
  }
  const region = change.region || c.region;
  const world = NIMO_GROUPS.includes(c.grp) ? 'nimo' : 'owin';
  if (region && REGION_WORLD[region] && REGION_WORLD[region] !== world) {
    warnings.push(`${c.name}: 구역 ${region}(${REGION_WORLD[region]})이 그룹 ${c.grp}(${world})과 안 맞음 — 지도에 안 보임`);
  }
  if (change.region || change.tagline || change.relations) plan.push(change);
}

console.log(`seed ${seed.length}명 · 바꿀 캐릭터 ${plan.length}명 · 못 찾음 ${missing.length}명`);
for (const p of plan) {
  const parts = [];
  if (p.region) parts.push(`구역=${p.region}`);
  if (p.tagline) parts.push(`한 줄 소개="${p.tagline.slice(0, 24)}${p.tagline.length > 24 ? '…' : ''}"`);
  if (p.relations) parts.push(`관계 묶음 추가(${p.relations.split('\n').length}줄)`);
  console.log(`  ${p.id}\t${p.name}\t${parts.join(' · ')}`);
}
if (missing.length) console.log(`못 찾은 이름(하지 캐릭터 중): ${missing.join(', ')}`);
for (const w of warnings) console.log(`경고: ${w}`);

if (!apply) {
  console.log('\n목록만 보여 줬어요. 실제로 채우려면 --apply를 붙여 다시 실행하세요.');
  process.exit(0);
}

const setRegion = db.prepare('UPDATE oc_characters SET region = ? WHERE id = ? AND (region IS NULL OR region = \'\')');
const setTagline = db.prepare('UPDATE oc_characters SET tagline = ? WHERE id = ? AND (tagline IS NULL OR tagline = \'\')');
const addSection = db.prepare('INSERT INTO oc_character_sections (character_id, title, content, sort_order) VALUES (?, ?, ?, ?)');
db.transaction(() => {
  for (const p of plan) {
    if (p.region) setRegion.run(p.region, p.id);
    if (p.tagline) setTagline.run(p.tagline, p.id);
    if (p.relations) addSection.run(p.id, '관계', p.relations, maxSort.get(p.id).m + 1);
  }
})();
console.log(`\n끝: ${plan.length}명 채움`);
