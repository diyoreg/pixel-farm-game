// Слой хранения состояния.
//
// Игровая логика знает только про интерфейс:
//     load()        -> Promise<state|null>
//     save(state)   -> Promise<void>
//     clear()       -> Promise<void>
//
// Поэтому переезд на PostgreSQL = замена одной строки в createStorage():
// RestStorage уже ходит на /api/state/:playerId, а на сервере (server/repository.js)
// достаточно включить PostgresRepository. Формат состояния — плоский JSON, он же
// ложится в колонку JSONB без преобразований.

export const SAVE_VERSION = 1;
const KEY = 'chinaz-farm/save/v1';
const PLAYER_KEY = 'chinaz-farm/player-id';

/** Стабильный id игрока — пригодится, когда сейвы уедут в базу. */
export function getPlayerId() {
  // ?player=<id> — открыть чужой/тестовый профиль, не трогая основной
  const forced = new URLSearchParams(location.search).get('player');
  if (forced) return forced.slice(0, 64);

  let id = null;
  try {
    id = localStorage.getItem(PLAYER_KEY);
  } catch {
    /* приватный режим — работаем без персистентного id */
  }
  if (!id) {
    id = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    try {
      localStorage.setItem(PLAYER_KEY, id);
    } catch { /* игнорируем */ }
  }
  return id;
}

export class LocalStorage {
  constructor(key = KEY) {
    this.name = 'localStorage';
    this.key = key;
  }
  async load() {
    try {
      const raw = localStorage.getItem(this.key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      console.warn('[storage] не удалось прочитать сейв:', err);
      return null;
    }
  }
  async save(state) {
    try {
      localStorage.setItem(this.key, JSON.stringify(state));
    } catch (err) {
      console.warn('[storage] не удалось записать сейв:', err);
    }
  }
  async clear() {
    try {
      localStorage.removeItem(this.key);
    } catch { /* игнорируем */ }
  }
}

/** Тот же контракт, но состояние живёт на сервере (в будущем — в PostgreSQL). */
export class RestStorage {
  constructor(playerId, base = '/api/state') {
    this.name = 'rest';
    this.url = `${base}/${encodeURIComponent(playerId)}`;
  }
  async load() {
    const res = await fetch(this.url);
    if (!res.ok) return null;
    const body = await res.json();
    return body.state || null;
  }
  async save(state) {
    await fetch(this.url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state })
    });
  }
  async clear() {
    await fetch(this.url, { method: 'DELETE' });
  }
}

/** Пишет в оба хранилища, читает из первого доступного. Задел на синхронизацию. */
export class MirrorStorage {
  constructor(primary, secondary) {
    this.name = `${primary.name}+${secondary.name}`;
    this.primary = primary;
    this.secondary = secondary;
  }
  async load() {
    return (await this.primary.load()) || (await this.secondary.load());
  }
  async save(state) {
    await Promise.allSettled([this.primary.save(state), this.secondary.save(state)]);
  }
  async clear() {
    await Promise.allSettled([this.primary.clear(), this.secondary.clear()]);
  }
}

/**
 * mode: 'local' (по умолчанию) | 'rest' | 'mirror'
 * Переключается через ?storage=rest в адресной строке — удобно проверять сервер.
 */
export function createStorage(mode) {
  const playerId = getPlayerId();
  const chosen = mode || new URLSearchParams(location.search).get('storage') || 'local';
  switch (chosen) {
    case 'rest':
      return new RestStorage(playerId);
    case 'mirror':
      return new MirrorStorage(new LocalStorage(), new RestStorage(playerId));
    case 'local':
    default:
      return new LocalStorage();
  }
}
