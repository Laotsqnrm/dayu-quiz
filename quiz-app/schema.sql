-- D1 建表脚本：在 Cloudflare D1 里执行一次即可。
CREATE TABLE IF NOT EXISTS quiz_records (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id  TEXT,
  "group"      TEXT,
  priority     TEXT,
  question     TEXT,
  user_answer  TEXT,
  verdict      TEXT,        -- correct / partial / wrong
  score        REAL,
  missed       TEXT,        -- JSON 数组字符串
  comment      TEXT,
  reference    TEXT,
  extra        TEXT,
  mode         TEXT,        -- self 自测 / ai 模型评判
  created_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_quiz_records_created ON quiz_records (created_at DESC);
