// Слой хранения состояния.
//
// Игровая логика знает только интерфейс:
//     load()        -> Promise<state|null>
//     save(state)   -> Promise<void>
//     clear()       -> Promise<void>
//
// Гость пишет в localStorage, вошедший через Google — на сервер, а тот кладёт
// состояние в Postgres. Идентификатор игрока в запросах не передаётся: сервер
// берёт его из подписанной сессионной куки.

export const SAVE_VERSION = 1;
const KEY = 'chinaz-farm/save/v1';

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

export class RestStorage {
  constructor(base = '/api/state') {
    this.name = 'server';
    this.url = base;
  }

  async request(options) {
    const res = await fetch(this.url, { credentials: 'same-origin', ...options });
    if (res.status === 401) throw new SessionExpired();
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error((body && body.error) || `Ошибка ${res.status}`);
    return body;
  }

  async load() {
    const body = await this.request({});
    return body.state || null;
  }

  async save(state) {
    await this.request({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state })
    });
  }

  async clear() {
    await this.request({ method: 'DELETE' });
  }
}

/** Сессия протухла или её сбросили — игру надо вернуть в гостевой режим. */
export class SessionExpired extends Error {
  constructor() {
    super('Сессия истекла');
    this.name = 'SessionExpired';
  }
}

export function storageFor(profile) {
  return profile.isGuest ? new LocalStorage() : new RestStorage();
}

/**
 * Что делать, когда гость с прогрессом входит в аккаунт, где уже есть ферма.
 * Возвращает 'local' | 'cloud' | 'ask'.
 */
export function compareSaves(local, cloud) {
  const earned = (s) => (s && Number(s.totalEarned)) || 0;
  if (!cloud) return 'local';                       // в облаке пусто — переносим
  if (!local || earned(local) < 100) return 'cloud'; // локально ничего ценного
  if (earned(local) > earned(cloud) * 1.05) return 'ask';
  return 'cloud';
}
