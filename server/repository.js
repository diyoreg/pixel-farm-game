'use strict';

/**
 * Хранилище игроков и сейвов. Два взаимозаменяемых воплощения одного интерфейса:
 *
 *   findOrCreateByGoogle(profile) -> player
 *   getPlayer(id)                 -> player | null
 *   renamePlayer(id, name)        -> player | null
 *   loadState(playerId)           -> state | null
 *   saveState(playerId, state)    -> void
 *   clearState(playerId)          -> void
 *
 * PostgresRepository включается при заданном DATABASE_URL, иначе работает
 * MemoryRepository — чтобы игру можно было поднять без базы.
 */

const fs = require('node:fs');
const path = require('node:path');

const publicPlayer = (row) => row && ({
  id: String(row.id),
  name: row.name,
  email: row.email || null,
  picture: row.picture || null
});

class MemoryRepository {
  constructor() {
    this.name = 'memory';
    this.players = new Map();
    this.byGoogle = new Map();
    this.states = new Map();
    this.seq = 0;
  }

  async init() {}

  async findOrCreateByGoogle(profile) {
    let id = this.byGoogle.get(profile.sub);
    if (!id) {
      id = String(++this.seq);
      this.byGoogle.set(profile.sub, id);
      this.players.set(id, { id, name: profile.name, email: profile.email, picture: profile.picture });
    } else {
      const p = this.players.get(id);
      p.email = profile.email;
      p.picture = profile.picture;
    }
    return publicPlayer(this.players.get(id));
  }

  async getPlayer(id) {
    return publicPlayer(this.players.get(id));
  }

  async renamePlayer(id, name) {
    const p = this.players.get(id);
    if (!p) return null;
    p.name = name;
    return publicPlayer(p);
  }

  async loadState(playerId) {
    return this.states.get(playerId) || null;
  }

  async saveState(playerId, state) {
    this.states.set(playerId, state);
  }

  async clearState(playerId) {
    this.states.delete(playerId);
  }

  async close() {}
}

class PostgresRepository {
  constructor(connectionString) {
    const { Pool } = require('pg');
    this.name = 'postgres';
    this.pool = new Pool({ connectionString, max: 8, idleTimeoutMillis: 30_000 });
  }

  /** Схема создаётся при старте: CREATE TABLE IF NOT EXISTS, повтор безопасен. */
  async init() {
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await this.pool.query(sql);
  }

  async findOrCreateByGoogle(profile) {
    const { rows } = await this.pool.query(
      `INSERT INTO players (google_sub, email, name, picture)
            VALUES ($1, $2, $3, $4)
       ON CONFLICT (google_sub) DO UPDATE
               SET email     = EXCLUDED.email,
                   picture   = EXCLUDED.picture,
                   last_seen = now()
         RETURNING id, name, email, picture`,
      [profile.sub, profile.email, profile.name, profile.picture]
    );
    return publicPlayer(rows[0]);
  }

  async getPlayer(id) {
    const { rows } = await this.pool.query(
      'SELECT id, name, email, picture FROM players WHERE id = $1', [id]);
    return publicPlayer(rows[0]);
  }

  async renamePlayer(id, name) {
    const { rows } = await this.pool.query(
      'UPDATE players SET name = $2 WHERE id = $1 RETURNING id, name, email, picture', [id, name]);
    return publicPlayer(rows[0]);
  }

  async loadState(playerId) {
    const { rows } = await this.pool.query(
      'SELECT state FROM farm_saves WHERE player_id = $1', [playerId]);
    return rows.length ? rows[0].state : null;
  }

  async saveState(playerId, state) {
    await this.pool.query(
      `INSERT INTO farm_saves (player_id, state, updated_at)
            VALUES ($1, $2, now())
       ON CONFLICT (player_id)
     DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [playerId, state]
    );
  }

  async clearState(playerId) {
    await this.pool.query('DELETE FROM farm_saves WHERE player_id = $1', [playerId]);
  }

  async close() {
    await this.pool.end();
  }
}

function createRepository(connectionString) {
  return connectionString ? new PostgresRepository(connectionString) : new MemoryRepository();
}

module.exports = { createRepository, MemoryRepository, PostgresRepository };
