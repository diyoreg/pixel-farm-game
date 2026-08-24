// Интерфейс. Все три списка на экране одновременно, страница не растёт:
// длинные списки прокручиваются внутри своих панелей.

import { CROPS, AUTOMATION, UPGRADES, CROP_BY_ID, GOAL } from './data.js';
import { spriteIcon } from './render.js';
import { enableMarquee } from './marquee.js';
import * as fmt from './format.js';

const GOAL_SEGMENTS = 32;

export class UI {
  /** actions — обратные вызовы уровня приложения: вход, выход, сброс. */
  constructor(game, sfx, renderer, profile, actions = {}) {
    this.game = game;
    this.sfx = sfx;
    this.renderer = renderer;
    this.profile = profile;
    this.actions = actions;
    this.bulk = 1;
    this.fieldRows = new Map();
    this.autoCards = new Map();
    this.upgradeRows = new Map();
    this.upgradeSig = '';
    this.toastTimer = null;

    this.el = {
      brand: document.getElementById('brand'),
      brandText: document.getElementById('brand-text'),
      money: document.getElementById('money'),
      rate: document.getElementById('rate'),
      goalTrack: document.getElementById('goal-track'),
      goalLabel: document.getElementById('goal-label'),
      fields: document.getElementById('fields'),
      autos: document.getElementById('autos'),
      autosNote: document.getElementById('autos-note'),
      upgrades: document.getElementById('upgrades'),
      upsNote: document.getElementById('ups-note'),
      bulk: document.getElementById('bulk'),
      statClick: document.getElementById('stat-click'),
      statTime: document.getElementById('stat-time'),
      statTotal: document.getElementById('stat-total'),
      statAuto: document.getElementById('stat-auto'),
      sound: document.getElementById('sound'),
      modal: document.getElementById('modal'),
      modalTitle: document.getElementById('modal-title'),
      modalText: document.getElementById('modal-text'),
      modalActions: document.getElementById('modal-actions'),
      toast: document.getElementById('toast'),
      hint: document.getElementById('hint'),

      account: document.getElementById('account'),
      accountName: document.getElementById('account-name'),
      settings: document.getElementById('settings'),
      setAccount: document.getElementById('set-account'),
      setPlayer: document.getElementById('set-player'),
      setPlayerSave: document.getElementById('set-player-save'),
      setFarm: document.getElementById('set-farm'),
      setFarmSave: document.getElementById('set-farm-save'),
      setStorage: document.getElementById('set-storage'),
      setReset: document.getElementById('set-reset'),
      setClose: document.getElementById('set-close')
    };

    this.buildGoal();
    this.buildFields();
    this.buildAutos();
    // длинные названия и описания дочитываются наведением
    enableMarquee(this.el.autos, '.auto', '.auto-name, .auto-hint');
    enableMarquee(this.el.fields, '.item', '.item-name, .item-sub');
    enableMarquee(this.el.upgrades, '.item', '.item-name, .item-sub');
    this.bindBulk();
    this.bindSettings();
    this.syncAccount();
    this.sync();
  }

  // ── постройка ────────────────────────────────────────────────────────────
  buildGoal() {
    this.goalSegs = [];
    for (let i = 0; i < GOAL_SEGMENTS; i++) {
      const s = document.createElement('div');
      s.className = 'goal-seg';
      this.el.goalTrack.appendChild(s);
      this.goalSegs.push(s);
    }
  }

  bindBulk() {
    this.el.bulk.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-bulk]');
      if (!btn) return;
      this.bulk = btn.dataset.bulk === 'max' ? 'max' : Number(btn.dataset.bulk);
      for (const b of this.el.bulk.querySelectorAll('button')) {
        b.classList.toggle('is-active', b === btn);
      }
      this.syncFields();
    });
  }

  /** Все поля видны сразу — недоступные просто гаснут. */
  buildFields() {
    this.el.fields.innerHTML = '';
    for (const crop of CROPS) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'item';
      row.title = `${crop.name} — ${crop.hint}`;

      row.appendChild(spriteIcon(crop.id));

      const main = document.createElement('span');
      main.className = 'item-main';
      const name = document.createElement('span');
      name.className = 'item-name';
      name.textContent = crop.name;
      const count = document.createElement('span');
      count.className = 'item-count';
      name.appendChild(count);
      const sub = document.createElement('span');
      sub.className = 'item-sub';
      main.append(name, sub);

      const price = document.createElement('span');
      price.className = 'item-price';

      row.append(main, price);
      row.addEventListener('click', () => this.buyCrop(crop));
      this.el.fields.appendChild(row);
      this.fieldRows.set(crop.id, { row, sub, price, count });
    }
  }

  buildAutos() {
    this.el.autos.innerHTML = '';
    for (const a of AUTOMATION) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'auto';
      card.title = `${a.name} — ${a.hint} ×${a.mult} к доходу, +${a.auto} автосбора в секунду.`;

      const top = document.createElement('span');
      top.className = 'auto-top';
      top.appendChild(spriteIcon(a.id));
      const name = document.createElement('span');
      name.className = 'auto-name';
      name.textContent = a.name;
      top.appendChild(name);

      const hint = document.createElement('span');
      hint.className = 'auto-hint';
      hint.textContent = a.hint;

      const foot = document.createElement('span');
      foot.className = 'auto-foot';
      const mult = document.createElement('span');
      mult.className = 'auto-mult';
      mult.textContent = `×${a.mult} · +${a.auto}/с`;
      const price = document.createElement('span');
      price.className = 'auto-price';
      foot.append(mult, price);

      card.append(top, hint, foot);
      card.addEventListener('click', () => this.buyAutomation(a));
      this.el.autos.appendChild(card);
      this.autoCards.set(a.id, { card, price });
    }
  }

  // ── покупки ──────────────────────────────────────────────────────────────
  buyCrop(crop) {
    const qty = this.bulk === 'max' ? this.game.maxAffordable(crop.id) : this.bulk;
    const result = qty > 0 ? this.game.buyCrop(crop.id, qty) : null;
    if (!result) return this.deny(this.fieldRows.get(crop.id)?.row);

    const a = this.renderer.anchorFor(crop.id);
    this.renderer.pop(a.x, a.y, '+' + result.qty, '#ffffff');
    this.renderer.burst(a.x, a.y, 12, '#f0d98a');
    this.sfx.buy();
    this.sync();
  }

  buyAutomation(a) {
    if (!this.game.buyAutomation(a.id)) return this.deny(this.autoCards.get(a.id)?.card);
    this.sfx.buy();
    this.sync();
  }

  buyUpgrade(u) {
    if (!this.game.buyUpgrade(u.id)) return this.deny(this.upgradeRows.get(u.id)?.row);
    this.sfx.upgrade();
    this.sync();
  }

  deny(el) {
    this.sfx.denied();
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  // ── синхронизация ────────────────────────────────────────────────────────
  sync() {
    this.syncHeader();
    this.syncFields();
    this.syncAutos();
    this.syncUpgrades();
  }

  syncHeader() {
    const g = this.game;
    if (!this.el.brandText.isContentEditable) this.el.brandText.textContent = g.state.farmName;
    this.el.money.textContent = fmt.money(g.state.money);
    this.el.rate.textContent = fmt.rate(g.incomePerSec + g.autoPerSec * g.clickValue);

    const p = g.progress();
    const lit = Math.round(p * GOAL_SEGMENTS);
    this.goalSegs.forEach((s, i) => {
      s.classList.toggle('is-on', i < lit);
      s.classList.toggle('is-tip', i === lit - 1 && lit < GOAL_SEGMENTS);
    });
    this.el.goalLabel.textContent = g.state.wonAt
      ? `Цель взята · ${fmt.money(g.state.totalEarned)} заработано`
      : `${fmt.percent(p)} до ${fmt.money(GOAL)}`;

    this.el.statClick.textContent = fmt.money(g.clickValue);
    this.el.statTime.textContent = fmt.duration(g.state.playTime);
    this.el.statTotal.textContent = fmt.money(g.state.totalEarned);
    this.el.statAuto.textContent = g.autoPerSec ? `${g.autoPerSec}/с` : '—';
  }

  syncFields() {
    const g = this.game;
    for (const crop of CROPS) {
      const { row, sub, price, count } = this.fieldRows.get(crop.id);
      const owned = g.state.crops[crop.id];
      const max = g.maxAffordable(crop.id);
      const qty = this.bulk === 'max' ? Math.max(1, max) : this.bulk;
      const cost = g.cropCost(crop.id, qty);
      const affordable = cost <= g.state.money && (this.bulk !== 'max' || max > 0);

      count.textContent = owned ? `×${owned}` : '×0';
      count.classList.toggle('is-zero', owned === 0);
      sub.textContent = owned
        ? `${fmt.rate(g.cropIncome(crop.id))} · ${owned} ${crop.unit}`
        : `${fmt.rate(crop.income * g.globalMult)} за штуку`;
      price.innerHTML = `${fmt.money(cost)}${qty > 1 ? `<em>${qty} шт.</em>` : ''}`;
      row.classList.toggle('is-off', !affordable);
    }
  }

  syncAutos() {
    const g = this.game;
    let owned = 0;
    for (const a of AUTOMATION) {
      const { card, price } = this.autoCards.get(a.id);
      const bought = g.state.automation.includes(a.id);
      if (bought) owned++;
      price.textContent = bought ? 'Работает' : fmt.money(a.cost);
      card.classList.toggle('is-owned', bought);
      card.classList.toggle('is-off', !bought && a.cost > g.state.money);
    }
    this.el.autosNote.textContent = `${owned} из ${AUTOMATION.length}`;
  }

  /** Доступные апгрейды сверху, заблокированные — ниже и приглушённо. */
  syncUpgrades() {
    const g = this.game;
    const pending = UPGRADES.filter((u) => !g.state.upgrades.includes(u.id));
    const ready = pending.filter((u) => g.isUnlocked(u)).sort((a, b) => a.cost - b.cost);
    const locked = pending
      .filter((u) => !g.isUnlocked(u))
      .sort((a, b) => a.requires.count - b.requires.count || a.cost - b.cost)
      .slice(0, 12);
    const list = [...ready, ...locked];
    const sig = list.map((u) => u.id + (g.isUnlocked(u) ? '1' : '0')).join(',');

    if (sig !== this.upgradeSig) {
      this.upgradeSig = sig;
      this.el.upgrades.innerHTML = '';
      this.upgradeRows.clear();

      if (!list.length) {
        const p = document.createElement('p');
        p.className = 'empty';
        p.textContent = 'Все апгрейды куплены.';
        this.el.upgrades.appendChild(p);
      }

      for (const u of list) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'item';
        row.title = `${u.name} — ${u.hint}`;
        row.appendChild(spriteIcon(u.crop || 'tool'));

        const main = document.createElement('span');
        main.className = 'item-main';
        const name = document.createElement('span');
        name.className = 'item-name';
        name.textContent = u.name;
        const sub = document.createElement('span');
        sub.className = 'item-sub';
        sub.textContent = u.hint;
        main.append(name, sub);

        const price = document.createElement('span');
        price.className = 'item-price';
        price.textContent = fmt.money(u.cost);

        row.append(main, price);
        row.addEventListener('click', () => this.buyUpgrade(u));
        this.el.upgrades.appendChild(row);
        this.upgradeRows.set(u.id, { row, price });
      }
    }

    for (const u of list) {
      const entry = this.upgradeRows.get(u.id);
      if (!entry) continue;
      const unlocked = g.isUnlocked(u);
      entry.row.classList.toggle('is-locked', !unlocked);
      entry.row.classList.toggle('is-off', unlocked && u.cost > g.state.money);
    }
    this.el.upsNote.textContent = `${ready.length} доступно · ${g.state.upgrades.length} куплено`;
  }

  // ── аккаунт и настройки ──────────────────────────────────────────────────
  bindSettings() {
    const open = () => this.openSettings();
    this.el.account.addEventListener('click', open);
    document.getElementById('settings-open').addEventListener('click', open);
    this.el.setClose.addEventListener('click', () => this.closeSettings());
    this.el.settings.addEventListener('click', (e) => {
      if (e.target === this.el.settings) this.closeSettings();
    });

    // ввод не должен улетать в игру: буквы там ловят читы, пробел собирает урожай
    for (const input of [this.el.setPlayer, this.el.setFarm]) {
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          (input === this.el.setPlayer ? this.el.setPlayerSave : this.el.setFarmSave).click();
        }
      });
    }

    this.el.setPlayerSave.addEventListener('click', async () => {
      const name = await this.actions.renamePlayer?.(this.el.setPlayer.value);
      if (name) this.el.setPlayer.value = name;
      this.syncAccount();
      this.sfx.buy();
    });

    this.el.setFarmSave.addEventListener('click', () => {
      const name = this.game.setFarmName(this.el.setFarm.value);
      this.el.setFarm.value = name;
      document.title = name;
      this.actions.save?.();
      this.sfx.buy();
    });

    this.el.setReset.addEventListener('click', () => {
      this.modal({
        title: 'Начать заново?',
        text: this.profile.isGuest
          ? 'Ферма, поля и апгрейды будут стёрты из этого браузера. Отменить это нельзя.'
          : 'Ферма будет стёрта и на сервере, и здесь. Отменить это нельзя.',
        actions: [
          { label: 'Отмена' },
          { label: 'Стереть', primary: true, onClick: () => this.actions.reset?.() }
        ]
      });
    });
  }

  openSettings() {
    this.el.setPlayer.value = this.profile.name;
    this.el.setFarm.value = this.game.state.farmName;
    this.renderAccount();
    this.el.settings.classList.add('is-on');
  }

  closeSettings() {
    this.el.settings.classList.remove('is-on');
  }

  /** Блок аккаунта: для гостя — честное предупреждение и кнопка Google. */
  renderAccount() {
    const box = this.el.setAccount;
    const p = this.profile;
    box.innerHTML = '';
    this.el.setStorage.textContent = p.storageNote();

    const label = document.createElement('p');
    label.className = 'set-label';
    label.textContent = 'Аккаунт';
    box.appendChild(label);

    if (p.player) {
      const head = document.createElement('div');
      head.className = 'set-account-head';
      if (p.player.picture) {
        const img = document.createElement('img');
        img.className = 'set-avatar';
        img.src = p.player.picture;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        head.appendChild(img);
      }
      const who = document.createElement('div');
      who.className = 'set-account-who';
      const name = document.createElement('span');
      name.className = 'set-account-name';
      name.textContent = p.player.name;
      const mail = document.createElement('span');
      mail.className = 'set-account-mail';
      mail.textContent = p.player.email || 'Google';
      who.append(name, mail);
      head.appendChild(who);
      box.appendChild(head);

      const out = document.createElement('button');
      out.type = 'button';
      out.className = 'btn';
      out.textContent = 'Выйти';
      out.addEventListener('click', () => this.actions.signOut?.());
      box.appendChild(out);
      return;
    }

    const warn = document.createElement('p');
    warn.className = 'set-note set-guest';
    warn.innerHTML = '<b>Вы играете как гость.</b> Прогресс лежит только в этом браузере. '
      + 'Очистка данных сайта, режим инкогнито или другой компьютер — и ферма начнётся заново. '
      + 'Вход через Google перенесёт текущую ферму на сервер.';
    box.appendChild(warn);

    if (!p.online) {
      const note = document.createElement('p');
      note.className = 'set-note';
      note.textContent = 'Сервер не отвечает — доступна только игра в этом браузере.';
      box.appendChild(note);
      return;
    }

    if (!p.config.authEnabled) {
      const note = document.createElement('p');
      note.className = 'set-note';
      note.textContent = 'Вход через Google не настроен на сервере: не задан GOOGLE_CLIENT_ID.';
      box.appendChild(note);
      return;
    }

    const slot = document.createElement('div');
    slot.className = 'google-slot';
    box.appendChild(slot);
    p.renderGoogleButton(slot, (credential) => this.actions.signIn?.(credential))
      .catch((err) => {
        slot.textContent = err.message;
        slot.style.color = 'var(--ink-3)';
        slot.style.fontSize = '9px';
      });
  }

  syncAccount() {
    const p = this.profile;
    this.el.accountName.textContent = p.isGuest ? `Гость · ${p.guestName()}` : p.name;
    this.el.account.classList.toggle('is-signed', !p.isGuest);
    this.el.account.title = p.isGuest
      ? 'Играете как гость — прогресс только в этом браузере. Открыть настройки'
      : `Вход выполнен: ${p.player.email || p.player.name}. Открыть настройки`;
  }

  // ── прочее ───────────────────────────────────────────────────────────────
  setHint(text) {
    this.el.hint.textContent = text;
  }

  toast(text, ms = 4200) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('is-on'), ms);
  }

  modal({ title, text, actions }) {
    this.el.modalTitle.textContent = title;
    this.el.modalText.textContent = text;
    this.el.modalActions.innerHTML = '';
    for (const a of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn' + (a.primary ? ' btn-primary' : '');
      btn.textContent = a.label;
      btn.addEventListener('click', () => {
        this.closeModal();
        a.onClick?.();
      });
      this.el.modalActions.appendChild(btn);
    }
    this.el.modal.classList.add('is-on');
  }

  closeModal() {
    this.el.modal.classList.remove('is-on');
  }
}

export { CROP_BY_ID };
