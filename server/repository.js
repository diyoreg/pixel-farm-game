'use strict';

/**
 * Единый интерфейс хранилища состояния игрока:
 *
 *   load(playerId)         -> Promise<object|null>
 *   save(playerId, state)  -> Promise<void>
 *   clear(playerId)        -> Promise<void>
 *
 * Фронтенд (public/js/storage.js) использует ровно такой же контракт,
 * поэтому переключение localStorage -> HTTP -> PostgreSQL не задевает игровую логику.
 */

class MemoryRepository {
  constructor() {
    this.name = 'memory';
    this.rows = new Map();
  }
  async load(playerId) {
    return this.rows.get(playerId) || null;
  }
  async save(playerId, state) {
    this.rows.set(playerId, { ...state, updatedAt: Date.now() });
  }
  async clear(playerId) {
    this.rows.delete(playerId);
  }
}

/**
 * Шаблон PostgreSQL-репозитория. Чтобы включить:
 *   1) npm i pg
 *   2) раскомментировать класс ниже и ветку в createRepository()
 *   3) создать таблицу:
 *
 *      CREATE TABLE IF NOT EXISTS farm_saves (
 *        player_id  TEXT PRIMARY KEY,
 *        state      JSONB NOT NULL,
 *        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
 *      );
 *
 *   4) STORAGE=postgres DATABASE_URL=postgres://... node server.js
 */
// const { Pool } = require('pg');
// class PostgresRepository {
//   constructor(connectionString) {
//     this.name = 'postgres';
//     this.pool = new Pool({ connectionString });
//   }
//   async load(playerId) {
//     const { rows } = await this.pool.query(
//       'SELECT state FROM farm_saves WHERE player_id = $1', [playerId]);
//     return rows.length ? rows[0].state : null;
//   }
//   async save(playerId, state) {
//     await this.pool.query(
//       `INSERT INTO farm_saves (player_id, state, updated_at)
//            VALUES ($1, $2, now())
//       ON CONFLICT (player_id)
//        DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
//       [playerId, state]);
//   }
//   async clear(playerId) {
//     await this.pool.query('DELETE FROM farm_saves WHERE player_id = $1', [playerId]);
//   }
// }

function createRepository(kind) {
  switch (kind) {
    // case 'postgres':
    //   return new PostgresRepository(process.env.DATABASE_URL);
    case 'memory':
    default:
      return new MemoryRepository();
  }
}

module.exports = { createRepository, MemoryRepository };
