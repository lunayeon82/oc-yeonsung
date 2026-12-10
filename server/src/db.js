const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.resolve(__dirname, '..', process.env.DB_PATH || './data/shared.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// `CREATE TABLE IF NOT EXISTS` doesn't add columns to a table that already exists,
// so columns added after a DB has already been created need an explicit ALTER TABLE.
function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
ensureColumn('oc_stories', 'excerpt', "TEXT NOT NULL DEFAULT ''");
ensureColumn('oc_characters', 'portrait_path', 'TEXT');
ensureColumn('oc_characters', 'portrait_updated_at', 'INTEGER');
// 캐릭터 페이지 개편 4단계: A컷 줄인 판, 한 줄 소개, 지도 구역, 배경 그림·색
ensureColumn('oc_characters', 'portrait_view_path', 'TEXT');
ensureColumn('oc_characters', 'portrait_thumb_path', 'TEXT');
ensureColumn('oc_characters', 'tagline', 'TEXT');
ensureColumn('oc_characters', 'region', 'TEXT');
ensureColumn('oc_characters', 'cover_path', 'TEXT');
ensureColumn('oc_characters', 'cover_updated_at', 'INTEGER');
ensureColumn('oc_characters', 'cover_view_path', 'TEXT');
ensureColumn('oc_characters', 'cover_color', 'TEXT');
// 감정 에셋은 같은 파일명으로 덮어쓰며 교체하므로(URL이 안 바뀜) 캐시버스팅용 버전이 필요하다.
ensureColumn('oc_emotes', 'updated_at', 'INTEGER');

const SEED_USERS = ['김굥', '하지', '예밍'];
const insertUser = db.prepare('INSERT OR IGNORE INTO oc_users (name, sort_order) VALUES (?, ?)');
const seedUsers = db.transaction((names) => {
  names.forEach((name, i) => insertUser.run(name, i));
});
seedUsers(SEED_USERS);

module.exports = db;
