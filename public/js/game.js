// Игровой движок: только состояние и правила. Ничего не знает про DOM и Canvas.

import {
  CROPS, AUTOMATION, UPGRADES, CROP_BY_ID, AUTO_BY_ID, UPGRADE_BY_ID,
  COST_GROWTH, GOAL
} from './data.js';
import { SAVE_VERSION } from './storage.js';

const OFFLINE_CAP_SEC = 2 * 3600; // не больше 2 часов офлайн-дохода
const OFFLINE_RATE = 0.5;         // и только половина ставки

export function emptyState() {
  return {
    version: SAVE_VERSION,
    farmName: 'Ферма Чиназа',
    money: 0,
    totalEarned: 0,
    clicks: 0,
    playTime: 0,
    startedAt: Date.now(),
    wonAt: null,
    cheats: 0,
    crops: Object.fromEntries(CROPS.map((c) => [c.id, 0])),
    automation: [],
    upgrades: [],
    savedAt: Date.now()
  };
}

export class Game {
  constructor() {
    this.state = emptyState();
    this.listeners = new Map();
    this.offlineEarned = 0;
    this.recompute();
  }

  // ── события ──────────────────────────────────────────────────────────────
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }
  emit(event, payload) {
    const set = this.listeners.get(event);
    if (set) for (const fn of set) fn(payload);
  }

  // ── загрузка / выгрузка ──────────────────────────────────────────────────
  load(raw) {
    if (!raw || typeof raw !== 'object') return false;
    const s = emptyState();
    s.farmName = sanitizeName(raw.farmName) || s.farmName;
    s.money = num(raw.money);
    s.totalEarned = num(raw.totalEarned, s.money);
    s.clicks = num(raw.clicks) | 0;
    s.playTime = num(raw.playTime);
    s.startedAt = num(raw.startedAt, Date.now());
    s.wonAt = raw.wonAt ? num(raw.wonAt) : null;
    s.cheats = num(raw.cheats) | 0;
    s.savedAt = num(raw.savedAt, Date.now());
    for (const c of CROPS) s.crops[c.id] = Math.max(0, num(raw.crops?.[c.id]) | 0);
    s.automation = (raw.automation || []).filter((id) => AUTO_BY_ID[id]);
    s.upgrades = (raw.upgrades || []).filter((id) => UPGRADE_BY_ID[id]);
    this.state = s;
    this.recompute();

    // офлайн-доход
    const elapsed = Math.max(0, (Date.now() - s.savedAt) / 1000);
    const seconds = Math.min(elapsed, OFFLINE_CAP_SEC);
    const earned = seconds * this.incomePerSec * OFFLINE_RATE;
    if (earned > 1) {
      this.offlineEarned = earned;
      this.state.money += earned;
      this.state.totalEarned += earned;
    }
    return true;
  }

  toState() {
    this.state.savedAt = Date.now();
    return { ...this.state, crops: { ...this.state.crops } };
  }

  reset() {
    this.state = emptyState();
    this.offlineEarned = 0;
    this.recompute();
    this.emit('change');
  }

  // ── производные величины ─────────────────────────────────────────────────
  recompute() {
    const s = this.state;
    const owned = new Set(s.upgrades);

    let global = 1;
    let auto = 0;
    for (const id of s.automation) {
      const a = AUTO_BY_ID[id];
      if (!a) continue;
      global *= a.mult;
      auto += a.auto || 0;
    }

    const cropMult = {};
    let clickMult = 1;
    let clickShare = 0;
    for (const c of CROPS) cropMult[c.id] = 1;
    for (const id of owned) {
      const u = UPGRADE_BY_ID[id];
      if (!u) continue;
      if (u.cropMult) cropMult[u.crop] *= u.cropMult;
      if (u.clickMult) clickMult *= u.clickMult;
      if (u.clickShare) clickShare += u.clickShare;
    }

    let income = 0;
    for (const c of CROPS) income += s.crops[c.id] * c.income * cropMult[c.id];

    this.globalMult = global;
    this.autoPerSec = auto;
    this.cropMult = cropMult;
    this.clickMult = clickMult;
    this.clickShare = clickShare;
    this.incomePerSec = income * global;
    this.clickValue = clickMult + this.incomePerSec * clickShare;
  }

  cropIncome(id) {
    const c = CROP_BY_ID[id];
    return c.income * this.cropMult[id] * this.globalMult;
  }

  /** Цена qty штук с учётом уже купленных. */
  cropCost(id, qty = 1) {
    const c = CROP_BY_ID[id];
    const n = this.state.crops[id];
    const g = COST_GROWTH;
    const sum = c.baseCost * Math.pow(g, n) * (Math.pow(g, qty) - 1) / (g - 1);
    return Math.ceil(sum);
  }

  /** Сколько штук можно купить на текущие деньги (минимум 1 — для показа цены). */
  maxAffordable(id) {
    const c = CROP_BY_ID[id];
    const n = this.state.crops[id];
    const g = COST_GROWTH;
    const money = this.state.money;
    const ratio = (money * (g - 1)) / (c.baseCost * Math.pow(g, n)) + 1;
    if (ratio <= 1) return 0;
    return Math.max(0, Math.floor(Math.log(ratio) / Math.log(g)));
  }

  // ── действия ─────────────────────────────────────────────────────────────
  harvest(source = 'click') {
    const amount = this.clickValue;
    this.state.money += amount;
    this.state.totalEarned += amount;
    if (source === 'click') this.state.clicks++;
    this.checkWin();
    return amount;
  }

  /** Чит-код: разовое вливание денег. Считается в заработок, но помечается в стейте. */
  cheat(amount) {
    this.state.money += amount;
    this.state.totalEarned += amount;
    this.state.cheats++;
    this.checkWin();
    this.emit('change');
    return amount;
  }

  /** Чит-код: сброс текущего баланса. Поля, апгрейды и заработок не трогаем. */
  wipeMoney() {
    const lost = this.state.money;
    this.state.money = 0;
    this.state.cheats++;
    this.emit('change');
    return lost;
  }

  buyCrop(id, qty = 1) {
    if (qty <= 0) return null;
    const cost = this.cropCost(id, qty);
    if (cost > this.state.money) return null;
    this.state.money -= cost;
    this.state.crops[id] += qty;
    this.recompute();
    this.emit('change');
    return { kind: 'crop', id, qty, cost };
  }

  buyAutomation(id) {
    const a = AUTO_BY_ID[id];
    if (!a || this.state.automation.includes(id) || a.cost > this.state.money) return null;
    this.state.money -= a.cost;
    this.state.automation.push(id);
    this.recompute();
    this.emit('change');
    return { kind: 'automation', id, cost: a.cost };
  }

  buyUpgrade(id) {
    const u = UPGRADE_BY_ID[id];
    if (!u || this.state.upgrades.includes(id) || !this.isUnlocked(u) || u.cost > this.state.money) return null;
    this.state.money -= u.cost;
    this.state.upgrades.push(id);
    this.recompute();
    this.emit('change');
    return { kind: 'upgrade', id, cost: u.cost };
  }

  /** Название фермы редактируется прямо в шапке. */
  setFarmName(name) {
    const clean = sanitizeName(name);
    this.state.farmName = clean || 'Ферма Чиназа';
    this.emit('change');
    return this.state.farmName;
  }

  isUnlocked(u) {
    if (!u.requires) return true;
    return this.state.crops[u.requires.crop] >= u.requires.count;
  }

  availableUpgrades() {
    return UPGRADES.filter((u) => !this.state.upgrades.includes(u.id) && this.isUnlocked(u));
  }

  checkWin() {
    if (!this.state.wonAt && this.state.totalEarned >= GOAL) {
      this.state.wonAt = Date.now();
      this.emit('win', { seconds: this.state.playTime });
      return true;
    }
    return false;
  }

  /** Шаг симуляции. dt в секундах. Возвращает начисленное за шаг. */
  tick(dt) {
    const s = this.state;
    s.playTime += dt;

    const passive = this.incomePerSec * dt;
    let autoHarvest = 0;
    if (this.autoPerSec > 0) autoHarvest = this.autoPerSec * dt * this.clickValue;

    const gained = passive + autoHarvest;
    if (gained > 0) {
      s.money += gained;
      s.totalEarned += gained;
      this.checkWin();
    }
    return gained;
  }

  progress() {
    return Math.min(1, this.state.totalEarned / GOAL);
  }
}

function sanitizeName(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, 24);
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export { GOAL, CROPS, AUTOMATION, UPGRADES };
