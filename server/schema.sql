-- Схема применяется автоматически при старте, если задан DATABASE_URL.

CREATE TABLE IF NOT EXISTS players (
  id          BIGSERIAL PRIMARY KEY,
  google_sub  TEXT UNIQUE NOT NULL,   -- стабильный идентификатор Google, не почта
  email       TEXT,
  name        TEXT NOT NULL,
  picture     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS farm_saves (
  player_id   BIGINT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  state       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
