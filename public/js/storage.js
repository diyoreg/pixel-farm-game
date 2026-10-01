// Слой хранения состояния: сейв лежит в localStorage этого браузера.
//
// Игровая логика знает только интерфейс:
//     load()        -> Promise<state|null>
//     save(state)   -> Promise<void>
//     clear()       -> Promise<void>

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
