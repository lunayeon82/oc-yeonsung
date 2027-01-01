-- oc-yeonsung tables. Prefixed with oc_ because shared.db will be shared with the 포켓리스 app.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS oc_owners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS oc_subgroups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES oc_owners(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  code TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS oc_characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_code TEXT UNIQUE,
  subgroup_id INTEGER REFERENCES oc_subgroups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  gender INTEGER NOT NULL DEFAULT 0,
  is_couple INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  -- info_*: 예전 고정 설정 칸. 더는 읽거나 쓰지 않는다(oc_character_sections로 옮김 — scripts/merge-info-into-sections.js). 되돌릴 근거로 남겨 둠.
  info_look TEXT,
  info_vibe TEXT,
  info_speech TEXT,
  info_speech_ex TEXT,
  info_personality TEXT,
  info_habits TEXT,
  -- 아래 칸들은 이미 있는 DB에는 db.js의 ensureColumn으로 붙는다(여기는 새 DB용으로 같이 적어 둠).
  portrait_path TEXT,              -- A컷 원본 images/portraits/{id}.{ext}
  portrait_updated_at INTEGER,
  portrait_view_path TEXT,         -- A컷 화면용 줄인 판(없으면 원본으로 보여 줌)
  portrait_thumb_path TEXT,        -- 얼굴 칸·지도 핀용 256×256
  tagline TEXT,                    -- 한 줄 소개
  region TEXT,                     -- 사는 구역 키(지도용). 지도 없는 오너는 비움
  cover_path TEXT,                 -- 배경 그림 원본 images/covers/{id}.{ext}
  cover_updated_at INTEGER,
  cover_view_path TEXT,            -- 배경 화면용 줄인 판
  cover_color TEXT                 -- '#RRGGBB'. 비면 사이트 연보라
);
CREATE INDEX IF NOT EXISTS idx_oc_characters_subgroup ON oc_characters(subgroup_id);

CREATE TABLE IF NOT EXISTS oc_character_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL REFERENCES oc_characters(id) ON DELETE CASCADE,
  title TEXT,
  content TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_oc_character_sections_char ON oc_character_sections(character_id);

CREATE TABLE IF NOT EXISTS oc_role_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS oc_roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES oc_role_groups(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_oc_roles_group ON oc_roles(group_id);

CREATE TABLE IF NOT EXISTS oc_au_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS oc_aus (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES oc_au_groups(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_oc_aus_group ON oc_aus(group_id);

CREATE TABLE IF NOT EXISTS oc_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS oc_stories (
  pid TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  rating TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  chapter_count INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_stories_updated ON oc_stories(updated_at DESC);

CREATE TABLE IF NOT EXISTS oc_story_characters (
  story_pid TEXT NOT NULL REFERENCES oc_stories(pid) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  PRIMARY KEY (story_pid, character_name)
);
CREATE INDEX IF NOT EXISTS idx_oc_story_characters_name ON oc_story_characters(character_name);

CREATE TABLE IF NOT EXISTS oc_story_roles (
  story_pid TEXT NOT NULL REFERENCES oc_stories(pid) ON DELETE CASCADE,
  role TEXT NOT NULL,
  PRIMARY KEY (story_pid, role)
);

CREATE TABLE IF NOT EXISTS oc_story_aus (
  story_pid TEXT NOT NULL REFERENCES oc_stories(pid) ON DELETE CASCADE,
  au TEXT NOT NULL,
  PRIMARY KEY (story_pid, au)
);

CREATE TABLE IF NOT EXISTS oc_chapters (
  pid TEXT PRIMARY KEY,
  story_pid TEXT NOT NULL REFERENCES oc_stories(pid) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  title TEXT,
  body TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_chapters_story ON oc_chapters(story_pid);

CREATE TABLE IF NOT EXISTS oc_images (
  pid TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  thumb_chapter_pid TEXT,
  thumb_path TEXT,
  chapter_count INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_images_updated ON oc_images(updated_at DESC);

CREATE TABLE IF NOT EXISTS oc_image_characters (
  image_pid TEXT NOT NULL REFERENCES oc_images(pid) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  PRIMARY KEY (image_pid, character_name)
);
CREATE INDEX IF NOT EXISTS idx_oc_image_characters_name ON oc_image_characters(character_name);

CREATE TABLE IF NOT EXISTS oc_image_tags (
  image_pid TEXT NOT NULL REFERENCES oc_images(pid) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (image_pid, tag)
);
CREATE INDEX IF NOT EXISTS idx_oc_image_tags_tag ON oc_image_tags(tag);

CREATE TABLE IF NOT EXISTS oc_image_chapters (
  pid TEXT PRIMARY KEY,
  image_pid TEXT NOT NULL REFERENCES oc_images(pid) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  image_path TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_image_chapters_image ON oc_image_chapters(image_pid);

CREATE TABLE IF NOT EXISTS oc_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_type TEXT NOT NULL CHECK (parent_type IN ('story', 'image')),
  parent_pid TEXT NOT NULL,
  chapter_pid TEXT,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_comments_parent ON oc_comments(parent_type, parent_pid);

CREATE TABLE IF NOT EXISTS oc_draw_box (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES oc_users(id) ON DELETE CASCADE,
  names TEXT NOT NULL,
  roles TEXT NOT NULL,
  au TEXT,
  memo TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_draw_box_user ON oc_draw_box(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS oc_read_later (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES oc_users(id) ON DELETE CASCADE,
  parent_type TEXT NOT NULL CHECK (parent_type IN ('story', 'image')),
  parent_pid TEXT NOT NULL,
  title_snapshot TEXT,
  added_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_read_later_user ON oc_read_later(user_id, added_at DESC);

CREATE TABLE IF NOT EXISTS oc_story_box (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES oc_users(id) ON DELETE CASCADE,
  parent_type TEXT NOT NULL CHECK (parent_type IN ('story', 'image')),
  parent_pid TEXT NOT NULL,
  title_snapshot TEXT,
  added_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_story_box_user ON oc_story_box(user_id, added_at DESC);

CREATE TABLE IF NOT EXISTS oc_meta (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- 연성 글 본문에 <img="Do A-rang acting coy"> 형태로 삽입하는 감정 에셋.
-- lookup_key는 본문 토큰과 대조하기 위한 정규화 키(영숫자만 남기고 소문자화)로,
-- 이름/감정의 언더바·점·띄어쓰기 표기가 달라도 같은 이미지를 찾을 수 있게 한다.
CREATE TABLE IF NOT EXISTS oc_emotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  char_name TEXT NOT NULL,
  emotion TEXT NOT NULL,
  variant INTEGER NOT NULL DEFAULT 1,
  lookup_key TEXT NOT NULL,
  image_path TEXT NOT NULL,
  thumb_path TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  UNIQUE (char_name, emotion, variant)
);
CREATE INDEX IF NOT EXISTS idx_oc_emotes_lookup ON oc_emotes(lookup_key);
CREATE INDEX IF NOT EXISTS idx_oc_emotes_char ON oc_emotes(char_name, emotion, variant);

-- 캐릭터 묶음("조합"). 글에는 저장되지 않는다 — 글쓰기에서 멤버를 한 번에 태그하고,
-- 목록에서 "멤버가 전부 나오는 글" 필터를 거는 용도의 이름표일 뿐이다.
CREATE TABLE IF NOT EXISTS oc_combos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oc_combo_members (
  combo_id INTEGER NOT NULL REFERENCES oc_combos(id) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (combo_id, character_name)
);
CREATE INDEX IF NOT EXISTS idx_oc_combo_members_combo ON oc_combo_members(combo_id);

-- 오너별 세계관 페이지. 장(page) = 제목 + 본문(HTML, 저장할 때 lib/cleanHtml.js로 거름)이고 그 이상의 층은 없다.
-- ⚠ oc_owners.id에 외래 키를 걸지 말 것: 캐릭터 트리를 저장할 때마다 오너 행이 새로 만들어지고 옛 행이
--   지워져서(routes/characters.js replaceTree), CASCADE로 걸면 세계관이 통째로 지워진다. 오너 이름으로만 잇는다.
CREATE TABLE IF NOT EXISTS oc_world_pages (
  pid TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oc_world_pages_owner ON oc_world_pages(owner_name, sort_order);

-- 오너별 지도 설정. settings는 JSON(모양은 routes/maps.js 참고). 지도 모양(틀 · 좌표)은 public/assets/map/의 코드에 있고
-- 여기에는 화면에서 고친 값(리본 · 구역 이름 · 색 · 그림 · 흩날림)만 둔다. 세계관처럼 오너는 이름으로만 잇는다(위 ⚠ 참고).
CREATE TABLE IF NOT EXISTS oc_owner_maps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_name TEXT NOT NULL UNIQUE,
  ribbon TEXT,
  settings TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
