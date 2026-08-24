// Кто играет: гость или вошедший через Google.
//
// Гость живёт целиком в браузере — сервер о нём не знает. Вошедший игрок
// получает подписанную сессионную куку, и все запросы к состоянию идут от неё.

const GUEST_NAME_KEY = 'chinaz-farm/guest-name';
const GSI_SRC = 'https://accounts.google.com/gsi/client';

async function api(path, options) {
  const res = await fetch(path, { credentials: 'same-origin', ...options });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body && body.error) || `Ошибка ${res.status}`);
  return body;
}

export class Profile {
  constructor() {
    this.config = { authEnabled: false, googleClientId: null, storage: 'memory' };
    this.player = null;      // null — играем гостем
    this.online = false;     // отвечает ли сервер вообще
    this.listeners = new Set();
    this.gsiLoaded = null;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  get isGuest() {
    return !this.player;
  }

  get name() {
    return this.player ? this.player.name : this.guestName();
  }

  guestName() {
    try {
      return localStorage.getItem(GUEST_NAME_KEY) || 'Фермер';
    } catch {
      return 'Фермер';
    }
  }

  setGuestName(name) {
    const clean = String(name).replace(/\s+/g, ' ').trim().slice(0, 40) || 'Фермер';
    try {
      localStorage.setItem(GUEST_NAME_KEY, clean);
    } catch { /* приватный режим */ }
    this.emit();
    return clean;
  }

  /** Узнаём у сервера, настроен ли вход, и не открыта ли уже сессия. */
  async init() {
    try {
      const cfg = await api('/api/config');
      this.config = cfg;
      this.online = true;
    } catch {
      this.online = false;      // сервер не отвечает — играем гостем
      this.emit();
      return this;
    }

    // Сессию спрашиваем всегда: она могла остаться от времён, когда вход был
    // настроен, и молча игнорировать её — значит потерять сейв игрока.
    try {
      const me = await api('/api/me');
      this.player = me.player;
    } catch {
      this.player = null;
    }
    this.emit();
    return this;
  }

  /** Скрипт Google подгружаем только если вход вообще настроен. */
  loadGoogleScript() {
    if (!this.config.authEnabled) return Promise.reject(new Error('Вход не настроен'));
    if (this.gsiLoaded) return this.gsiLoaded;

    this.gsiLoaded = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = GSI_SRC;
      el.async = true;
      el.onload = () => resolve(window.google);
      el.onerror = () => reject(new Error('Не удалось загрузить скрипт Google'));
      document.head.appendChild(el);
    });
    return this.gsiLoaded;
  }

  /**
   * Рисует кнопку Google в указанный контейнер. onCredential получает JWT,
   * который дальше проверяется на сервере — браузеру мы не верим.
   */
  async renderGoogleButton(container, onCredential) {
    const google = await this.loadGoogleScript();
    google.accounts.id.initialize({
      client_id: this.config.googleClientId,
      callback: (response) => onCredential(response.credential),
      auto_select: false,
      cancel_on_tap_outside: true
    });
    container.innerHTML = '';
    google.accounts.id.renderButton(container, {
      theme: 'filled_black', size: 'large', shape: 'rectangular',
      text: 'signin_with', locale: 'ru', width: 260
    });
  }

  async signIn(credential) {
    const body = await api('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential })
    });
    this.player = body.player;
    this.emit();
    return this.player;
  }

  async signOut() {
    await api('/api/auth/logout', { method: 'POST' });
    this.player = null;
    if (window.google && window.google.accounts) {
      window.google.accounts.id.disableAutoSelect();
    }
    this.emit();
  }

  async rename(name) {
    if (this.isGuest) return this.setGuestName(name);
    const clean = String(name).replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean) return this.player.name;
    const body = await api('/api/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: clean })
    });
    this.player = body.player;
    this.emit();
    return this.player.name;
  }

  /** Человеческое описание того, где лежит прогресс. */
  storageNote() {
    if (this.player) {
      return this.config.storage === 'postgres'
        ? 'Прогресс уходит в базу на сервере каждые 5 секунд и привязан к аккаунту Google.'
        : 'Сервер запущен без базы: прогресс на сервере живёт только до перезапуска.';
    }
    // о рисках гостевого режима подробно сказано в блоке аккаунта выше
    return 'Гостевой прогресс лежит в localStorage этого браузера и сохраняется каждые 5 секунд.';
  }
}
