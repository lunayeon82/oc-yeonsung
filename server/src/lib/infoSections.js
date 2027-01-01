/**
 * 예전 고정 설정 칸 6개(oc_characters.info_*)를 자유 설정 묶음(oc_character_sections)으로 접어 넣는 규칙.
 *
 * 두 곳이 같이 쓴다.
 *  - scripts/merge-info-into-sections.js — DB에 남아 있는 info_* 값을 한 번 옮길 때
 *  - routes/characters.js — 배포 전에 열어 둔 옛 character.html이 info를 담아 저장할 때.
 *    옛 화면의 트리에는 옮겨진 묶음이 없어서, 접지 않으면 저장 한 번에 외형·인상 등이 사라진다.
 *
 * 옛 화면을 열어 둔 사람이 없다고 볼 수 있으면 라우트 쪽 호출은 지워도 된다(CLAUDE.md 작업 로그 참고).
 */
const INFO_FIELDS = [
  { key: 'look', column: 'info_look', title: '외형' },
  { key: 'vibe', column: 'info_vibe', title: '인상' },
  { key: 'speech', column: 'info_speech', title: '말투' },
  { key: 'speechEx', column: 'info_speech_ex', title: '말투 예시' },
  { key: 'personality', column: 'info_personality', title: '성격' },
  { key: 'habits', column: 'info_habits', title: '습관/취향' },
];

const hasText = (v) => typeof v === 'string' && v.trim() !== '';

/** oc_characters 행 → { look, vibe, ... } */
function infoFromRow(row) {
  return Object.fromEntries(INFO_FIELDS.map((f) => [f.key, row[f.column]]));
}

/**
 * 내용이 있는 info 값을 정해진 순서로 묶음 앞에 붙인다. 같은 제목의 묶음이 이미 있으면 건너뛴다.
 * 그래서 결과에 다시 적용해도 달라지지 않는다.
 * @returns {{ sections, added, skipped }} added·skipped는 [{ title, content }]
 */
function foldInfo(info, sections) {
  const existing = Array.isArray(sections) ? sections : [];
  const titles = new Set(existing.map((s) => String(s.title || '').trim()));
  const added = [];
  const skipped = [];
  for (const f of INFO_FIELDS) {
    const content = info?.[f.key];
    if (!hasText(content)) continue;
    (titles.has(f.title) ? skipped : added).push({ title: f.title, content });
  }
  return { sections: [...added, ...existing], added, skipped };
}

module.exports = { INFO_FIELDS, infoFromRow, foldInfo };
