// Точка входа: связывает движок, рендер, звук, интерфейс и сохранения.

import { Game, GOAL } from './js/game.js';
import { Renderer, BASE_W, BASE_H } from './js/render.js';
import { Sfx } from './js/audio.js';
import { UI } from './js/ui.js';
import { Profile } from './js/profile.js';
import { LocalStorage, RestStorage, SessionExpired, storageFor, compareSaves } from './js/storage.js';
import * as fmt from './js/format.js';
import { CROPS } from './js/data.js';

const SAVE_EVERY = 5; // секунд — как просили
const MUTE_KEY = 'chinaz-farm/muted';

// Чит-коды в духе San Andreas. Ловим по e.code, чтобы работало
// в любой раскладке: физическая клавиша важнее того, что на ней нарисовано.
// Порядок важен: коды проверяются от самого длинного, иначе SOQQA
// перехватил бы концовку YOQSOQQA.
const CHEATS = [
  { name: 'SOQQA', keys: ['KeyS', 'KeyO', 'KeyQ', 'KeyQ', 'KeyA'], kind: 'money', amount: 50_000 },
  { name: 'YOQSOQQA', keys: ['KeyY', 'KeyO', 'KeyQ', 'KeyS', 'KeyO', 'KeyQ', 'KeyQ', 'KeyA'], kind: 'wipe' }
].sort((a, b) => b.keys.length - a.keys.length);
const CHEAT_LEN = Math.max(...CHEATS.map((c) => c.keys.length));
const keyBuffer = [];

const canvas = document.getElementById('farm');
const game = new Game();
const sfx = new Sfx();
const renderer = new Renderer(canvas, game);
const profile = new Profile();
let storage = new LocalStorage();
let ui;

boot();

async function boot() {
  await profile.init();
  storage = storageFor(profile);

  let saved = null;
  try {
    saved = await storage.load();
  } catch (err) {
    // сессия могла протухнуть, пока вкладка была закрыта
    if (err instanceof SessionExpired) {
      profile.player = null;
      storage = new LocalStorage();
      saved = await storage.load();
    } else {
      console.warn('[boot] не удалось прочитать сейв:', err);
    }
  }
  if (saved) game.load(saved);

  ui = new UI(game, sfx, renderer, profile, {
    signIn, signOut, reset: resetProgress, renamePlayer, save
  });
  document.title = game.state.farmName;
  fitCanvas();

  try {
    sfx.setMuted(localStorage.getItem(MUTE_KEY) === '1');
  } catch { /* приватный режим */ }
  syncSoundButton();

  bindInput();
  bindBrand();
  new ResizeObserver(fitCanvas).observe(document.getElementById('stage-box'));
  game.on('win', onWin);

  if (game.offlineEarned > 1) {
    ui.toast(`Пока вас не было, ферма заработала ${fmt.money(game.offlineEarned)}.`);
  } else if (!saved) {
    ui.toast('Кликайте по полю, чтобы собирать урожай.');
  }
  // О рисках гостевого режима говорим прямо, но один раз за сессию вкладки
  if (profile.isGuest && saved) {
    setTimeout(() => ui.toast('Играете как гость: прогресс хранится только в этом браузере.', 6000), 5000);
  }

  requestAnimationFrame(loop);
  setInterval(save, SAVE_EVERY * 1000);
  window.addEventListener('beforeunload', save);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });
}

// ── основной цикл ──────────────────────────────────────────────────────────
let last = performance.now();
let uiAccum = 0;
let autoPopAccum = 0;

function loop(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;

  game.tick(dt);
  renderer.frame(dt);

  // всплывашки от автоматики — редко и не мельтеша
  if (game.autoPerSec > 0) {
    autoPopAccum += dt;
    const every = Math.max(0.35, 1.6 / Math.log2(4 + game.autoPerSec));
    if (autoPopAccum >= every) {
      autoPopAccum = 0;
      const owned = CROPS.filter((c) => game.state.crops[c.id] > 0);
      if (owned.length) {
        const c = owned[(Math.random() * owned.length) | 0];
        const a = renderer.anchorFor(c.id);
        renderer.pop(a.x + (Math.random() * 20 - 10), a.y, fmt.compact(game.clickValue), '#eaf7d8');
      }
    }
  }

  uiAccum += dt;
  if (uiAccum >= 0.1) {
    uiAccum = 0;
    ui.sync();
  }

  requestAnimationFrame(loop);
}

// ── размер сцены ───────────────────────────────────────────────────────────
// Холст занимает всё свободное место, но только с целым множителем пикселя.
function fitCanvas() {
  const box = document.getElementById('stage-box');
  const cs = getComputedStyle(box);
  const availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const availH = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (availW <= 0 || availH <= 0) return;

  // Крупность пикселя берём от высоты: базовая композиция рассчитана на 216 точек.
  // Ширина и высота сцены затем подгоняются под бокс, поэтому масштаб всегда
  // целый (пиксели ровные), а чёрных полей по краям не остаётся.
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const scale = Math.max(2, Math.min(12, Math.round((availH * dpr) / BASE_H)));
  renderer.setViewport(Math.floor((availW * dpr) / scale), Math.floor((availH * dpr) / scale), scale);
  canvas.style.width = `${(renderer.w * scale) / dpr}px`;
  canvas.style.height = `${(renderer.h * scale) / dpr}px`;
}

// ── название фермы ─────────────────────────────────────────────────────────
function bindBrand() {
  const brand = document.getElementById('brand');
  const text = document.getElementById('brand-text');

  const stop = () => {
    text.contentEditable = 'false';
    text.classList.remove('is-editing');
  };

  brand.addEventListener('click', () => {
    if (text.isContentEditable) return;
    text.contentEditable = 'plaintext-only';
    if (text.contentEditable !== 'plaintext-only') text.contentEditable = 'true';
    text.classList.add('is-editing');
    text.focus();
    const range = document.createRange();
    range.selectNodeContents(text);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });

  // пока правим название, клавиши не должны улетать в игру
  text.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      text.blur();
    } else if (e.key === 'Escape') {
      text.textContent = game.state.farmName;
      text.blur();
    }
  });

  text.addEventListener('blur', () => {
    stop();
    const name = game.setFarmName(text.textContent);
    text.textContent = name;
    document.title = name;
    ui.toast(`Ферма теперь называется «${name}».`, 2600);
    save();
  });
}

// ── ввод ───────────────────────────────────────────────────────────────────
function bindInput() {
  const harvestAt = (clientX, clientY) => {
    const amount = game.harvest('click');
    const p = renderer.toView(clientX, clientY);
    renderer.pop(p.x, p.y - 4, '+' + fmt.compact(amount));
    renderer.burst(p.x, p.y, 9, '#f5e2a0');
    sfx.harvest();
  };

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    harvestAt(e.clientX, e.clientY);
  });

  window.addEventListener('keydown', (e) => {
    if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      keyBuffer.push(e.code);
      if (keyBuffer.length > CHEAT_LEN) keyBuffer.shift();
      const tail = keyBuffer.join(' ');
      const hit = CHEATS.find((c) => tail.endsWith(c.keys.join(' ')));
      if (hit) {
        keyBuffer.length = 0;
        applyCheat(hit);
        return;
      }
    }

    if (e.code !== 'Space' || e.repeat) return;
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    harvestAt(r.left + r.width * (0.3 + Math.random() * 0.4), r.top + r.height * (0.45 + Math.random() * 0.3));
  });

  document.getElementById('sound').addEventListener('click', () => {
    sfx.setMuted(!sfx.muted);
    try {
      localStorage.setItem(MUTE_KEY, sfx.muted ? '1' : '0');
    } catch { /* игнорируем */ }
    syncSoundButton();
    if (!sfx.muted) sfx.unlock();
  });

  document.getElementById('modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') ui.closeModal();
  });
}

function applyCheat(cheat) {
  if (cheat.kind === 'money') {
    game.cheat(cheat.amount);
    sfx.cheat();

    // денежный дождь по всей сцене
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        const x = 40 + Math.random() * (renderer.w - 80);
        const y = renderer.groundY + Math.random() * 60;
        renderer.pop(x, y, '+' + fmt.compact(cheat.amount / 5), '#ffe9a8');
        renderer.burst(x, y, 18, '#ffd45e');
      }, i * 110);
    }
    ui.toast(`Чит «${cheat.name}» принят: ${fmt.money(cheat.amount)}`);
  } else {
    const lost = game.wipeMoney();
    sfx.wipe();

    // деньги осыпаются пылью
    renderer.pop(renderer.w / 2, renderer.h / 2 - 20, '-' + fmt.compact(lost), '#e8dcc8');
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        const x = 60 + Math.random() * (renderer.w - 120);
        renderer.burst(x, renderer.groundY + Math.random() * 60, 14, '#9d9486');
      }, i * 120);
    }
    ui.toast(lost > 0
      ? `Чит «${cheat.name}»: баланс обнулён, списано ${fmt.money(lost)}`
      : `Чит «${cheat.name}»: обнулять нечего, касса и так пуста`);
  }

  ui.sync();
  save();
}

// ── аккаунт ────────────────────────────────────────────────────────────────
/** Вход: сверяем гостевую ферму с той, что уже лежит в аккаунте. */
async function signIn(credential) {
  try {
    await profile.signIn(credential);
  } catch (err) {
    ui.toast(`Не удалось войти: ${err.message}`);
    return;
  }

  ui.closeSettings();
  const guestFarm = game.toState();
  const server = new RestStorage();
  let cloud = null;
  try {
    cloud = await server.load();
  } catch (err) {
    console.warn('[auth] сейв из аккаунта не прочитался:', err);
  }

  const keepLocal = async () => {
    storage = server;
    await storage.save(guestFarm);
    ui.toast('Ферма перенесена в аккаунт.');
    finishAuthSwitch();
  };
  const takeCloud = async () => {
    storage = server;
    game.load(cloud);
    ui.toast(`С возвращением! Ферма из аккаунта: ${fmt.money(game.state.money)}.`);
    finishAuthSwitch();
  };

  switch (compareSaves(guestFarm, cloud)) {
    case 'local':
      await keepLocal();
      break;
    case 'cloud':
      await takeCloud();
      break;
    default:
      ui.modal({
        title: 'Какую ферму оставить?',
        text: `Здесь заработано ${fmt.money(guestFarm.totalEarned)}, `
            + `в аккаунте — ${fmt.money(cloud.totalEarned)}. Вторая будет стёрта.`,
        actions: [
          { label: 'Из аккаунта', onClick: takeCloud },
          { label: 'Здешнюю', primary: true, onClick: keepLocal }
        ]
      });
  }
}

function finishAuthSwitch() {
  ui.syncAccount();
  ui.upgradeSig = '';
  ui.sync();
  document.title = game.state.farmName;
  save();
}

/** Выход: ферму оставляем в браузере, чтобы игра не прерывалась. */
async function signOut() {
  try {
    await profile.signOut();
  } catch (err) {
    ui.toast(`Не удалось выйти: ${err.message}`);
    return;
  }
  storage = new LocalStorage();
  await storage.save(game.toState());
  ui.closeSettings();
  ui.syncAccount();
  ui.sync();
  ui.toast('Вы вышли. Ферма осталась в этом браузере — прогресс снова гостевой.');
}

async function renamePlayer(name) {
  try {
    const applied = await profile.rename(name);
    ui.toast(`Теперь вы ${applied}.`);
    return applied;
  } catch (err) {
    ui.toast(`Не удалось сменить имя: ${err.message}`);
    return null;
  }
}

async function resetProgress() {
  try {
    await storage.clear();
  } catch (err) {
    console.warn('[reset] сервер не ответил:', err);
  }
  if (!profile.isGuest) await new LocalStorage().clear();

  game.reset();
  ui.upgradeSig = '';
  ui.sync();
  ui.syncAccount();
  document.title = game.state.farmName;
  ui.toast('Ферма заложена заново.');
}

function syncSoundButton() {
  const btn = document.getElementById('sound');
  btn.textContent = sfx.muted ? 'Звук выкл.' : 'Звук вкл.';
  btn.setAttribute('aria-pressed', String(!sfx.muted));
}

// ── события игры ───────────────────────────────────────────────────────────
function onWin({ seconds }) {
  sfx.win();
  for (let i = 0; i < 6; i++) {
    setTimeout(() => renderer.burst(40 + Math.random() * (renderer.w - 80), 40 + Math.random() * 120, 26, ['#ffd45e', '#ff7a5e', '#7ad0ff', '#8fe07a'][i % 4]), i * 180);
  }
  ui.modal({
    title: 'Миллион',
    text: `Ферма в Чиназе заработала ${fmt.money(GOAL)} за ${fmt.duration(seconds)}. `
        + 'Поля, пруды и ИИ-агенты остаются с вами — можно идти дальше.',
    actions: [{ label: 'Продолжить', primary: true }]
  });
  save();
}

async function save() {
  try {
    await storage.save(game.toState());
  } catch (err) {
    if (!(err instanceof SessionExpired)) {
      console.warn('[save] не удалось сохранить:', err);
      return;
    }
    // кука протухла — не теряем ферму, продолжаем как гость
    profile.player = null;
    storage = new LocalStorage();
    await storage.save(game.toState());
    ui.syncAccount();
    ui.toast('Сессия истекла. Ферма сохранена в браузере, войдите снова.');
  }
}
