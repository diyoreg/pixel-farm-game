// Процедурная пиксельная графика. Всё рисуется прямоугольниками 1×1 в виртуальном
// разрешении и масштабируется целым числом — отсюда чёткие пиксели.
// Ширина и высота сцены подстраиваются под окно: ферма остаётся по центру,
// а свободное место заполняется ландшафтом, а не пустотой.

import { CROPS } from './data.js';
import { drawText, textWidth } from './pixelfont.js';

export const BASE_W = 384;
export const BASE_H = 216;
export const MAX_W = 960;
export const MAX_H = 420;

// ── палитра ────────────────────────────────────────────────────────────────
const C = {
  skyTop: '#8fc9e8', skyMid: '#b8dced', skyLow: '#dceff5',
  sun: '#fff3c4', sunCore: '#ffe27a',
  cloud: '#ffffff', cloudShade: '#dfeaf2',
  mtnFar: '#9aa7bd', mtnNear: '#7f8ea8', mtnSnow: '#e8eef7',
  river: '#5fa8cf', riverLight: '#82c2e0',
  bank: '#b9a77e',
  road: '#a98d63', roadDark: '#8f7550', roadLight: '#c2a67c',
  steppe: '#b3a077', steppeDark: '#9c8a63', steppeLight: '#c6b489',
  dry: '#c2ac86', drySpeck: '#a8926c', weed: '#a3a274', weedDark: '#82815a', stone: '#9d9486',
  soil: '#6d4a2f', soilDark: '#5b3c26', soilLight: '#7f5936',
  grass: '#6a9c3f', grassDark: '#4e7a2c',
  leaf: '#5f9a34', leafDark: '#3f6f22', leafLight: '#84bd4f',
  wheat: '#e0b83f', wheatDark: '#b8902a',
  cotton: '#fdfdf6', cottonShade: '#dcd9c8',
  cuke: '#3f7a2e', cukeLight: '#5c9c40',
  tomato: '#d4402f', tomatoDark: '#a32b1e',
  corn: '#f0c33c', cornDark: '#c99a24',
  melon: '#dfc873', melonStripe: '#b8a052',
  wmelon: '#2f6b32', wmelonStripe: '#4f8f45',
  water: '#3f88b8', waterLight: '#5fa6d2', waterDeep: '#2d6a94',
  fish: '#d98b3f', fishLight: '#f0b46a', fishSilver: '#c9d3da',
  wood: '#8a6236', woodDark: '#6a4a28',
  hay: '#d9b757', hayDark: '#b2913c', hayLight: '#efd489',
  wall: '#e3d9c4', wallShade: '#c9bda3', roof: '#9c5f3c',
  metal: '#9aa4ad', metalDark: '#6f7982',
  skin: '#e0a878', shirt: '#4a72b8', shirt2: '#c9553f', straw: '#e8cf87',
  tractor: '#c8452f', tractorDark: '#96301f', tyre: '#2b2b2f', glass: '#bfe0ef',
  led: '#5ce07a', ai: '#7ad0ff', aiSoft: 'rgba(122,208,255,0.35)',
  bird: '#3d4a5c',
  ink: '#33261a', white: '#ffffff'
};

// ── неизменные размеры участков ────────────────────────────────────────────
const RIVER_H = 8;
const ROAD_H = 12;
const CELL_W = 91, CELL_H = 41, CELL_GAP = 4;
const FARM_W = CELL_W * 4 + CELL_GAP * 3;
const POND_W = 112, POND_H = 28, POND_GAP = 14;
const PONDS_W = POND_W * 3 + POND_GAP * 2;

// культура -> клетка поля (рыба живёт в прудах)
const CELL_OF = {
  cotton: [0, 0], wheat: [1, 0], cucumber: [2, 0], tomato: [3, 0],
  corn: [0, 1], melon: [1, 1], watermelon: [2, 1]
};
const BARN_CELL = [3, 1];

const rnd = (seed) => {
  const x = Math.sin(seed * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.ctx = canvas.getContext('2d');
    this.w = BASE_W;
    this.h = BASE_H;
    this.scale = 4;
    this.t = 0;
    this.pops = [];
    this.parts = [];
    this.applySize();
    this.layout();
  }

  /**
   * Размер сцены задаётся снаружи. Ферма всегда стоит по центру, а лишняя
   * ширина и высота уходят под пейзаж — пустых полей по краям не остаётся.
   */
  setViewport(w, h, scale) {
    const nw = clamp(Math.round(w), BASE_W, MAX_W);
    const nh = clamp(Math.round(h), BASE_H, MAX_H);
    const ns = Math.max(1, Math.round(scale));
    if (nw === this.w && nh === this.h && ns === this.scale) return;
    this.w = nw;
    this.h = nh;
    this.scale = ns;
    this.applySize();
    this.layout();
  }

  applySize() {
    this.canvas.width = this.w * this.scale;
    this.canvas.height = this.h * this.scale;
    this.ctx.imageSmoothingEnabled = false; // сбрасывается при смене размера
  }

  /** Пересчёт раскладки сцены и расстановка декора. */
  layout() {
    const skyExtra = Math.round(Math.max(0, this.h - BASE_H) * 0.4);
    this.riverY = 66 + skyExtra;
    this.roadY = this.riverY + RIVER_H;
    this.groundY = this.roadY + ROAD_H;

    this.fx = Math.round((this.w - FARM_W) / 2);
    this.colX = [0, 1, 2, 3].map((i) => this.fx + i * (CELL_W + CELL_GAP));
    this.rowY = [this.groundY + 3, this.groundY + 3 + CELL_H + CELL_GAP];

    const pondsX = Math.round((this.w - PONDS_W) / 2);
    const pondY = this.rowY[1] + CELL_H + 7;
    this.ponds = [0, 1, 2].map((i) => ({
      x: pondsX + i * (POND_W + POND_GAP), y: pondY, w: POND_W, h: POND_H
    }));

    this.margin = this.fx;
    this.sunX = Math.round(this.w * 0.86);
    this.houseX = Math.round(this.w / 2) - 34;

    this.clouds = [];
    for (let i = 0; i < Math.max(3, Math.round(this.w / 110)); i++) {
      this.clouds.push({
        x: rnd(i * 3 + 1) * this.w,
        y: 6 + rnd(i * 7) * Math.max(8, this.riverY - 36),
        s: 0.7 + rnd(i * 11) * 0.6
      });
    }

    this.birds = [];
    for (let i = 0; i < 5; i++) {
      this.birds.push({ x: rnd(i * 13) * this.w, y: 12 + rnd(i * 5) * 24, v: 7 + rnd(i * 9) * 7 });
    }

    // тополя вдоль берега — визитная карточка узбекского пейзажа
    this.trees = [];
    for (let x = 8; x < this.w - 8; x += 9 + Math.round(rnd(x) * 24)) {
      if (x > this.houseX - 14 && x < this.houseX + 82) continue; // не заслоняем усадьбу
      this.trees.push(x);
    }

    // арыки по краям поля
    this.canals = this.margin >= 28 ? [this.fx - 15, this.fx + FARM_W + 7] : [];

    // хозяйство на свободной земле по бокам
    // Раскладываем по трём ярусам, чтобы предметы не наезжали друг на друга.
    this.props = [];
    // полосы земли левее и правее фермы, за вычетом арыков
    const sides = [
      { from: 3, to: this.fx - 19 },
      { from: this.fx + FARM_W + 15, to: this.w - 3 }
    ];
    sides.forEach((side, k) => {
      const span = side.to - side.from;
      if (span < 8) return;
      const at = (frac, width) => Math.round(side.from + frac * span - width / 2);
      const jitter = (seed) => Math.round((rnd(seed) - 0.5) * Math.min(10, span * 0.15));

      if (span >= 26) {
        this.props.push({ kind: 'hay', x: at(0.34, 20) + jitter(k * 3 + 1), y: this.rowY[0] + 12 });
        this.props.push({ kind: 'crates', x: at(span >= 44 ? 0.72 : 0.5, 18), y: this.rowY[1] + 12 });
        if (span >= 44) {
          this.props.push({ kind: 'hay', x: at(0.7, 20) + jitter(k * 5 + 2), y: this.rowY[0] + 30 });
          this.props.push({ kind: 'scarecrow', x: at(0.28, 0), y: this.rowY[1] + 6 });
        }
      } else {
        // узкая полоса: кусты и камни, чтобы земля не выглядела голой
        const bushes = Math.max(3, Math.round((this.ponds[0].y - this.rowY[0]) / 22));
        for (let i = 0; i < bushes; i++) {
          this.props.push({
            kind: i % 3 === 2 ? 'stones' : 'bush',
            x: at(0.5, 0) + jitter(k * 11 + i),
            y: this.rowY[0] + 6 + i * 20
          });
        }
      }
      if (span >= 20) this.props.push({ kind: 'fence', x: side.from, y: this.ponds[0].y - 4, w: span });
    });
  }

  /** Экранные координаты -> координаты сцены. */
  toView(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * this.w,
      y: ((clientY - r.top) / r.height) * this.h
    };
  }

  /** Центр клетки культуры — чтобы всплывашки летели «с поля». */
  anchorFor(cropId) {
    if (cropId === 'fish') {
      const p = this.ponds[1];
      return { x: p.x + p.w / 2, y: p.y + 6 };
    }
    const cell = CELL_OF[cropId];
    if (!cell) return { x: this.w / 2, y: this.rowY[0] };
    return { x: this.colX[cell[0]] + CELL_W / 2, y: this.rowY[cell[1]] + 8 };
  }

  pop(x, y, text, color = C.white) {
    this.pops.push({ x, y, text, color, life: 1.1, vy: -16 });
    if (this.pops.length > 40) this.pops.shift();
  }

  burst(x, y, n = 10, color = C.wheat) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 18 + Math.random() * 34;
      this.parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
        life: 0.5 + Math.random() * 0.4, color
      });
    }
    if (this.parts.length > 300) this.parts.splice(0, this.parts.length - 300);
  }

  // ── примитивы ────────────────────────────────────────────────────────────

  px(x, y, w, h, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  blob(cx, cy, w, h, color) {
    const rx = w / 2, ry = h / 2;
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      const k = 1 - (y * y) / (ry * ry);
      if (k <= 0) continue;
      const halfW = Math.round(rx * Math.sqrt(k));
      if (halfW <= 0) continue;
      this.px(cx - halfW, cy + y, halfW * 2, 1, color);
    }
  }

  // ── кадр ─────────────────────────────────────────────────────────────────

  // ── кадр ─────────────────────────────────────────────────────────────────
  frame(dt) {
    this.t += dt;
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);

    this.drawSky();
    this.drawMountains();
    this.drawRiver();
    this.drawFarmstead();
    this.drawRoad();
    this.drawGround();
    this.drawCanals();
    this.drawProps();
    this.drawFields();
    this.drawPonds();
    this.drawAutomation(dt);
    this.drawEffects(dt);
  }

  drawSky() {
    const hz = this.riverY;
    const b1 = Math.round(hz * 0.3);
    const b2 = Math.round(hz * 0.72);
    this.px(0, 0, this.w, b1, C.skyTop);
    this.px(0, b1, this.w, b2 - b1, C.skyMid);
    this.px(0, b2, this.w, hz - b2, C.skyLow);

    const sx = this.sunX, sy = Math.round(hz * 0.3);
    this.blob(sx, sy, 20, 20, 'rgba(255,243,196,0.35)');
    this.blob(sx, sy, 14, 14, C.sun);
    this.blob(sx, sy, 9, 9, C.sunCore);

    for (const c of this.clouds) {
      c.x += 2.2 * c.s * (1 / 60);
      if (c.x > this.w + 30) c.x = -30;
      this.cloud(c.x, c.y, c.s);
    }

    // птицы над Сырдарьёй
    for (const b of this.birds) {
      b.x += b.v * (1 / 60);
      if (b.x > this.w + 8) b.x = -8;
      const flap = Math.sin(this.t * 6 + b.x * 0.3) > 0 ? 0 : 1;
      this.px(b.x, b.y + flap, 1, 1, C.bird);
      this.px(b.x + 1, b.y, 1, 1, C.bird);
      this.px(b.x + 2, b.y + flap, 1, 1, C.bird);
    }
  }

  drawMountains() {
    const hz = this.riverY;
    for (let x = 0; x < this.w; x++) {
      const h = 10 + Math.sin(x * 0.035) * 5 + Math.sin(x * 0.011 + 2) * 6;
      this.px(x, hz - h, 1, h, C.mtnFar);
      if (h > 16) this.px(x, hz - h, 1, 2, C.mtnSnow);
    }
    for (let x = 0; x < this.w; x++) {
      const h = 6 + Math.sin(x * 0.05 + 1.3) * 3 + Math.sin(x * 0.017) * 3;
      this.px(x, hz - h, 1, h, C.mtnNear);
    }
  }

  drawRiver() {
    const y = this.riverY;
    this.px(0, y, this.w, RIVER_H, C.river);
    for (let i = 0; i < Math.round(this.w / 14); i++) {
      const ry = y + 1 + ((i * 3) % (RIVER_H - 2));
      const rx = (i * 41 + this.t * 9) % (this.w + 30) - 15;
      this.px(rx, ry, 5 + (i % 3), 1, C.riverLight);
    }
    this.px(0, y + RIVER_H, this.w, 2, C.bank);
  }

  drawFarmstead() {
    const hz = this.riverY;
    for (const x of this.trees) {
      const h = 14 + Math.round(rnd(x) * 6);
      const sway = Math.sin(this.t * 1.1 + x) * 0.6;
      this.px(x, hz - h, 1, h, C.woodDark);
      this.blob(x + sway, hz - h - 2, 5, h * 0.9, C.grassDark);
      this.blob(x + sway, hz - h - 3, 3, h * 0.7, C.grass);
    }

    // усадьба: дом с плоской крышей, навес и водонапорная башня
    const hx = this.houseX, hy = hz - 18;
    this.px(hx, hy + 6, 34, 12, C.wall);
    this.px(hx, hy + 6, 34, 2, C.roof);
    this.px(hx, hy + 16, 34, 2, C.wallShade);
    this.px(hx + 5, hy + 10, 5, 5, C.glass);
    this.px(hx + 14, hy + 10, 5, 5, C.glass);
    this.px(hx + 24, hy + 11, 6, 7, C.wood);
    this.px(hx + 36, hy + 10, 16, 2, C.roof);
    this.px(hx + 36, hy + 12, 1, 6, C.woodDark);
    this.px(hx + 51, hy + 12, 1, 6, C.woodDark);
    this.px(hx + 60, hy + 2, 8, 6, C.metal);
    this.px(hx + 62, hy + 8, 1, 10, C.metalDark);
    this.px(hx + 65, hy + 8, 1, 10, C.metalDark);
  }

  drawRoad() {
    const y = this.roadY;
    this.px(0, y, this.w, ROAD_H, C.road);
    this.px(0, y, this.w, 1, C.roadLight);
    this.px(0, y + ROAD_H - 1, this.w, 1, C.roadDark);
    for (let i = 0; i < Math.round(this.w / 9); i++) {
      const x = (i * 37) % this.w;
      const ry = y + 2 + ((i * 5) % (ROAD_H - 4));
      this.px(x, ry, 2, 1, i % 3 ? C.roadDark : C.roadLight);
    }
  }

  // ── земля вокруг фермы ───────────────────────────────────────────────────
  /** Степь под дорогой: раньше на этом месте зияла пустота холста. */
  drawGround() {
    const y0 = this.groundY;
    const h = this.h - y0;
    this.px(0, y0, this.w, h, C.steppe);
    this.px(0, y0, this.w, 1, C.steppeLight);

    const spots = Math.round(this.w * 1.1);
    for (let i = 0; i < spots; i++) {
      const x = Math.floor(rnd(i * 1.7 + 0.3) * this.w);
      const y = y0 + 2 + Math.floor(rnd(i * 2.3 + 0.7) * (h - 3));
      this.px(x, y, 1 + (i % 5 === 0 ? 1 : 0), 1, i % 4 ? C.steppeDark : C.steppeLight);
    }

    // пучки сухой травы и камни
    for (let i = 0; i < Math.round(this.w / 10); i++) {
      const x = 3 + Math.floor(rnd(i * 5.1) * (this.w - 6));
      const y = y0 + 4 + Math.floor(rnd(i * 3.3) * (h - 6));
      const sway = Math.sin(this.t * 1.2 + i) * 0.5;
      this.px(x + sway, y - 3, 1, 3, C.weed);
      this.px(x - 2 + sway, y - 2, 1, 2, C.weedDark);
      this.px(x + 2 + sway, y - 2, 1, 2, C.weed);
    }
    for (let i = 0; i < Math.round(this.w / 26); i++) {
      const x = 4 + Math.floor(rnd(i * 9.7) * (this.w - 8));
      const y = y0 + 5 + Math.floor(rnd(i * 4.9) * (h - 8));
      this.px(x, y, 3, 2, C.stone);
      this.px(x, y + 1, 3, 1, C.steppeDark);
    }

    // колея от трактора вдоль прудов
    const trackY = this.ponds[0].y + POND_H + 6;
    if (trackY < this.h - 6) {
      for (let x = 0; x < this.w; x += 4) {
        this.px(x, trackY, 3, 1, C.steppeDark);
        this.px(x + 1, trackY + 5, 3, 1, C.steppeDark);
      }
    }
  }

  /** Арыки: вода идёт с Сырдарьи к полям и прудам, дорогу пересекает по мостику. */
  drawCanals() {
    const y0 = this.riverY + RIVER_H;
    const y1 = Math.min(this.h, this.ponds[0].y + POND_H + 2);
    for (const cx of this.canals) {
      if (cx < 2 || cx + 4 > this.w - 2) continue;
      this.px(cx - 1, y0, 6, y1 - y0, C.bank);
      this.px(cx, y0, 4, y1 - y0, C.water);
      this.px(cx, y0, 4, 1, C.waterDeep);
      const span = y1 - y0 - 4;
      for (let i = 0; i < Math.round(span / 7); i++) {
        const wy = y0 + 3 + ((i * 7 + Math.floor(this.t * 8)) % span);
        this.px(cx + (i % 2), wy, 2, 1, C.waterLight);
      }
      // камыш по берегам
      for (let i = 0; i < Math.round((y1 - y0) / 9); i++) {
        const ry = y0 + 6 + i * 9;
        if (ry > y1 - 3) break;
        const side = i % 2 ? cx + 4 : cx - 2;
        const sway = Math.sin(this.t * 1.7 + i) * 0.5;
        this.px(side + sway, ry - 5, 1, 5, C.grassDark);
        this.px(side + (i % 2 ? 1 : -1) + sway, ry - 3, 1, 3, C.grass);
        this.px(side + sway, ry - 6, 1, 1, C.wheatDark);
      }

      // мостик через арык на дороге
      this.px(cx - 4, this.roadY + 1, 14, ROAD_H - 2, C.wood);
      this.px(cx - 4, this.roadY + 1, 14, 1, C.hay);
      this.px(cx - 4, this.roadY + ROAD_H - 2, 14, 1, C.woodDark);
      for (let i = 1; i < 5; i++) this.px(cx - 4 + i * 3, this.roadY + 2, 1, ROAD_H - 4, C.woodDark);
    }
  }

  /** Хозяйство по краям: стога, ящики, пугало, жерди. */
  drawProps() {
    for (const p of this.props) {
      switch (p.kind) {
        case 'hay': this.haystack(p.x, p.y); break;
        case 'crates': this.crates(p.x, p.y); break;
        case 'scarecrow': this.scarecrow(p.x, p.y); break;
        case 'bush': this.bush(p.x, p.y); break;
        case 'stones': this.stones(p.x, p.y); break;
        case 'fence': this.fence(p.x, p.y, p.w); break;
        default: break;
      }
    }
  }

  haystack(x, y) {
    this.px(x - 1, y + 1, 20, 2, 'rgba(0,0,0,0.12)');
    this.blob(x + 9, y - 4, 18, 11, C.hay);
    this.blob(x + 9, y - 5, 15, 7, C.hayLight);
    for (let i = 0; i < 3; i++) this.px(x + 3 + i * 5, y - 9, 1, 10, C.hayDark);
    this.px(x, y - 4, 19, 1, C.hayDark);
  }

  crates(x, y) {
    for (let i = 0; i < 3; i++) {
      const cx = x + (i % 2) * 9;
      const cy = y - Math.floor(i / 2) * 7;
      this.px(cx, cy, 8, 6, C.wood);
      this.px(cx, cy + 2, 8, 1, C.woodDark);
      this.px(cx + 1, cy - 1, 6, 1, C.tomato);
    }
  }

  scarecrow(x, y) {
    const sway = Math.sin(this.t * 1.4 + x) * 0.6;
    this.px(x, y - 14, 1, 14, C.woodDark);         // шест
    this.px(x - 5, y - 11, 11, 1, C.woodDark);     // перекладина
    this.px(x - 4 + sway, y - 11, 9, 6, C.shirt2); // рубаха
    this.px(x - 4 + sway, y - 6, 9, 2, C.hayDark);
    this.px(x - 2 + sway, y - 16, 5, 4, C.straw);  // голова
    this.px(x - 3 + sway, y - 17, 7, 1, C.straw);
    this.px(x - 1 + sway, y - 15, 1, 1, C.ink);
    this.px(x + 1 + sway, y - 15, 1, 1, C.ink);
  }

  bush(x, y) {
    const sway = Math.sin(this.t * 1.5 + x) * 0.5;
    this.px(x - 2, y + 1, 5, 1, C.steppeDark);
    this.blob(x + sway, y - 2, 6, 5, C.grassDark);
    this.blob(x + sway, y - 3, 4, 3, C.grass);
    this.px(x + sway, y - 5, 1, 2, C.grassDark);
  }

  stones(x, y) {
    this.px(x - 3, y, 4, 3, C.stone);
    this.px(x - 3, y + 2, 4, 1, C.steppeDark);
    this.px(x + 1, y + 1, 3, 2, C.stone);
    this.px(x + 1, y + 2, 3, 1, C.steppeDark);
  }

  fence(x, y, w) {
    for (let i = 0; i < w; i += 9) this.px(x + i, y - 6, 1, 7, C.woodDark);
    this.px(x, y - 5, w, 1, C.wood);
    this.px(x, y - 2, w, 1, C.wood);
  }

  cloud(x, y, s) {
    const w = Math.round(18 * s), h = Math.round(5 * s);
    this.px(x, y, w, h, C.cloud);
    this.px(x + w * 0.2, y - h * 0.7, w * 0.5, h, C.cloud);
    this.px(x + w * 0.55, y - h * 0.4, w * 0.35, h * 0.8, C.cloud);
    this.px(x, y + h, w * 0.9, 1, C.cloudShade);
  }

  drawFields() {
    for (let i = 0; i < CROPS.length; i++) {
      const crop = CROPS[i];
      const cell = CELL_OF[crop.id];
      if (!cell) continue;
      const x = this.colX[cell[0]], y = this.rowY[cell[1]];
      this.px(x - 1, y - 1, CELL_W + 2, CELL_H + 2, C.steppeDark); // межа вокруг участка
      this.drawCell(x, y, crop, this.game.state.crops[crop.id], i);
    }
    const bx = this.colX[BARN_CELL[0]], by = this.rowY[BARN_CELL[1]];
    this.px(bx - 1, by - 1, CELL_W + 2, CELL_H + 2, C.steppeDark);
    this.drawBarn(bx, by);
  }

  drawCell(x, y, crop, count, seed) {
    if (count <= 0) {
      // невспаханный участок: сухая земля, бурьян и камни
      this.px(x, y, CELL_W, CELL_H, C.dry);
      this.px(x, y, CELL_W, 1, C.drySpeck);
      for (let r = 0; r < 4; r++) {
        for (let seg = 0; seg < 3; seg++) {
          const sx = x + 4 + seg * 30 + Math.floor(rnd(seed + r * 7 + seg) * 5);
          this.px(sx, y + 7 + r * 9, 16 + Math.floor(rnd(seed + seg) * 8), 1, C.drySpeck);
        }
      }
      for (let i = 0; i < 7; i++) {
        const wx = x + 5 + Math.floor(rnd(seed * 31 + i) * (CELL_W - 12));
        const wy = y + 10 + Math.floor(rnd(seed * 17 + i * 3) * (CELL_H - 16));
        const sway = Math.sin(this.t * 1.2 + i + seed) * 0.5;
        this.px(wx + sway, wy - 4, 1, 4, C.weed);
        this.px(wx - 2 + sway, wy - 3, 1, 3, C.weedDark);
        this.px(wx + 2 + sway, wy - 2, 1, 2, C.weed);
        this.px(wx - 2, wy, 5, 1, C.weedDark);
      }
      for (let i = 0; i < 3; i++) {
        const sx = x + 8 + Math.floor(rnd(seed * 53 + i * 11) * (CELL_W - 20));
        const sy = y + 12 + Math.floor(rnd(seed * 23 + i * 5) * (CELL_H - 20));
        this.px(sx, sy, 3, 2, C.stone);
        this.px(sx, sy + 1, 3, 1, C.drySpeck);
      }
      return;
    }

    this.px(x, y, CELL_W, CELL_H, C.soil);
    this.px(x, y, CELL_W, 1, C.soilLight);
    this.px(x, y + CELL_H - 1, CELL_W, 1, C.soilDark);
    for (let r = 0; r < 4; r++) this.px(x + 1, y + 5 + r * 9, CELL_W - 2, 1, C.soilDark);

    const slots = Math.min(8, count);
    const stage = Math.min(3, Math.floor((count - 1) / 8));
    for (let s = 0; s < slots; s++) {
      const col = s % 4, row = Math.floor(s / 4);
      const cx = x + 13 + col * 22;
      const by = y + 20 + row * 18;
      const sway = Math.sin(this.t * 1.6 + s * 1.3 + seed) * 0.9;
      this.plant(crop.id, cx + sway * 0.4, by, stage, s + seed * 7);
    }

    // счётчик в углу — тихо и по делу
    drawText(this.ctx, 'x' + count, x + 2, y + 2, 'rgba(255,255,255,0.55)', 1);
  }

  plant(id, cx, by, stage, seed) {
    switch (id) {
      case 'cotton': return this.pCotton(cx, by, stage, seed);
      case 'wheat': return this.pWheat(cx, by, stage, seed);
      case 'cucumber': return this.pCucumber(cx, by, stage, seed);
      case 'tomato': return this.pTomato(cx, by, stage, seed);
      case 'corn': return this.pCorn(cx, by, stage, seed);
      case 'melon': return this.pMelon(cx, by, stage, seed);
      case 'watermelon': return this.pWatermelon(cx, by, stage, seed);
      default: return null;
    }
  }

  pCotton(cx, by, stage) {
    const h = 8 + stage;
    this.px(cx, by - h, 1, h, C.leafDark);
    this.px(cx - 3, by - 4, 3, 1, C.leaf);
    this.px(cx + 1, by - 6, 3, 1, C.leaf);
    const bolls = [[-3, -h - 1], [2, -h + 2], [-1, -h + 5], [3, -h + 7]].slice(0, 2 + stage);
    for (const [dx, dy] of bolls) {
      this.px(cx + dx, by + dy, 3, 3, C.cotton);
      this.px(cx + dx, by + dy + 2, 3, 1, C.cottonShade);
    }
  }

  pWheat(cx, by, stage) {
    const h = 7 + stage;
    for (const dx of [-4, 0, 4]) {
      this.px(cx + dx, by - h, 1, h, C.wheatDark);
      this.px(cx + dx - 1, by - h - 4, 3, 4, C.wheat);
      this.px(cx + dx, by - h - 5, 1, 1, C.wheat);
      this.px(cx + dx - 1, by - h - 3, 1, 1, C.wheatDark);
      this.px(cx + dx + 1, by - h - 1, 1, 1, C.wheatDark);
    }
  }

  pCucumber(cx, by, stage) {
    this.px(cx - 5, by - 12, 1, 12, C.wood);
    this.px(cx + 5, by - 12, 1, 12, C.wood);
    this.px(cx - 5, by - 12, 11, 1, C.wood);
    this.blob(cx, by - 7, 11, 10, C.cuke);
    this.blob(cx, by - 8, 8, 6, C.cukeLight);
    const cukes = [[-4, -5], [1, -7], [4, -3]].slice(0, 1 + stage);
    for (const [dx, dy] of cukes) {
      this.px(cx + dx - 1, by + dy - 1, 4, 6, C.leafDark);
      this.px(cx + dx, by + dy, 2, 5, '#8ecb4a');
      this.px(cx + dx, by + dy + 1, 1, 3, '#b6e07a');
    }
  }

  pTomato(cx, by, stage) {
    this.px(cx, by - 9, 1, 9, C.leafDark);
    this.blob(cx, by - 8, 12, 9, C.leaf);
    this.blob(cx - 1, by - 9, 8, 5, C.leafDark);
    const fr = [[-3, -5], [3, -8], [0, -3], [4, -4]].slice(0, 2 + stage);
    for (const [dx, dy] of fr) {
      this.px(cx + dx, by + dy, 3, 3, C.tomato);
      this.px(cx + dx, by + dy + 2, 3, 1, C.tomatoDark);
    }
  }

  pCorn(cx, by, stage) {
    const h = 13 + stage * 2;
    this.px(cx, by - h, 1, h, C.grassDark);
    for (let i = 0; i < 3; i++) {
      const y = by - 4 - i * 4;
      this.px(cx - 4, y, 4, 1, C.grass);
      this.px(cx + 1, y - 2, 4, 1, C.grass);
    }
    this.px(cx - 1, by - h, 3, 3, C.wheat);
    if (stage > 0) {
      this.px(cx + 1, by - 9, 2, 6, C.corn);
      this.px(cx + 1, by - 9, 1, 6, C.cornDark);
    }
  }

  pMelon(cx, by, stage) {
    this.px(cx - 6, by - 1, 12, 1, C.leafDark);
    this.blob(cx - 5, by - 3, 7, 4, C.leaf);
    this.blob(cx + 4, by - 3, 6, 4, C.leaf);
    const sizes = stage > 0 ? [[-4, 9], [6, 7]] : [[0, 9]];
    for (const [dx, w] of sizes) {
      const h = w - 2;
      this.blob(cx + dx, by - h / 2 - 1, w, h, C.melon);
      this.px(cx + dx - 2, by - h + 1, 1, h - 2, C.melonStripe);
      this.px(cx + dx + 1, by - h + 1, 1, h - 2, C.melonStripe);
      this.px(cx + dx - 1, by - h, 2, 1, '#f2e3a6');
    }
  }

  pWatermelon(cx, by, stage) {
    this.px(cx - 7, by - 1, 14, 1, C.leafDark);
    this.blob(cx - 6, by - 3, 7, 4, C.leaf);
    this.blob(cx + 5, by - 3, 6, 4, C.leaf);
    const n = stage > 0 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const dx = n === 1 ? 0 : -5 + i * 10;
      this.blob(cx + dx, by - 4, 9, 8, C.wmelon);
      this.px(cx + dx - 2, by - 7, 1, 6, C.wmelonStripe);
      this.px(cx + dx + 1, by - 7, 1, 6, C.wmelonStripe);
      this.px(cx + dx - 1, by - 8, 2, 1, '#7fb56a');
    }
  }

  drawBarn(x, y) {
    this.px(x, y, CELL_W, CELL_H, C.dry);
    for (let i = 0; i < 14; i++) {
      this.px(x + 2 + Math.floor(rnd(i * 5) * (CELL_W - 4)), y + 2 + Math.floor(rnd(i * 9) * (CELL_H - 4)), 2, 1, C.drySpeck);
    }
    // склад
    const bx = x + 12, by = y + 8;
    this.px(bx, by + 6, 30, 18, C.wall);
    this.px(bx - 2, by, 34, 7, C.roof);
    this.px(bx + 10, by + 12, 10, 12, C.wood);
    this.px(bx + 3, by + 10, 5, 5, C.glass);
    this.px(bx + 24, by + 10, 5, 5, C.glass);
    // ящики с урожаем
    const boxes = Math.min(4, Math.floor(Math.log10(Math.max(1, this.game.state.totalEarned))));
    for (let i = 0; i < boxes; i++) {
      const px0 = x + 48 + (i % 2) * 9;
      const py0 = y + 26 - Math.floor(i / 2) * 7;
      this.px(px0, py0, 8, 6, C.wood);
      this.px(px0, py0 + 2, 8, 1, C.woodDark);
      this.px(px0 + 1, py0 - 1, 6, 1, C.tomato);
    }
  }

  // ── пруды ────────────────────────────────────────────────────────────────

  drawPonds() {
    const count = this.game.state.crops.fish;
    const active = Math.min(this.ponds.length, Math.max(0, Math.ceil(count / 4)));

    this.ponds.forEach((p, i) => {
      if (i >= active) {
        // спущенный пруд: растрескавшееся дно и остатки воды
        this.px(p.x - 2, p.y - 2, p.w + 4, p.h + 4, C.bank);
        this.px(p.x, p.y, p.w, p.h, C.dry);
        this.px(p.x, p.y, p.w, 1, C.drySpeck);
        for (let k = 0; k < 14; k++) {
          const cx = p.x + 4 + ((k * 17) % (p.w - 12));
          const cy = p.y + 5 + ((k * 7) % (p.h - 9));
          this.px(cx, cy, 5 + (k % 4), 1, C.drySpeck);
          this.px(cx + 2, cy + 1, 1, 2 + (k % 2), C.drySpeck);
        }
        for (let k = 0; k < 2; k++) {
          const px0 = p.x + 18 + k * 52;
          this.blob(px0, p.y + p.h / 2, 16, 5, 'rgba(63,136,184,0.5)');
        }
        return;
      }
      this.px(p.x - 2, p.y - 2, p.w + 4, p.h + 4, C.bank);
      this.px(p.x, p.y, p.w, p.h, C.water);
      this.px(p.x, p.y, p.w, 2, C.waterDeep);
      this.px(p.x, p.y + p.h - 2, p.w, 2, C.waterDeep);

      for (let k = 0; k < 12; k++) {
        const wy = p.y + 4 + ((k * 5) % (p.h - 8));
        const wx = p.x + ((k * 29 + this.t * 11) % (p.w - 8));
        this.px(wx, wy, 4 + (k % 3), 1, C.waterLight);
      }

      const perPond = Math.min(5, Math.max(1, Math.round(count / active)));
      for (let f = 0; f < perPond; f++) {
        const seed = i * 10 + f;
        const speed = 10 + rnd(seed) * 14;
        const dir = rnd(seed * 3) > 0.5 ? 1 : -1;
        const span = p.w - 14;
        let fx = (this.t * speed + rnd(seed * 7) * span) % span;
        if (dir < 0) fx = span - fx;
        const fy = p.y + 6 + rnd(seed * 11) * (p.h - 14) + Math.sin(this.t * 2 + seed) * 1.2;
        this.fish(p.x + 6 + fx, fy, dir, f % 3 === 0 ? C.fishSilver : C.fish);
      }
    });
  }

  fish(x, y, dir, color) {
    this.blob(x, y, 7, 3, color);
    this.px(x + (dir > 0 ? -5 : 3), y - 1, 2, 3, color === C.fishSilver ? '#a8b6c0' : C.fishLight);
    this.px(x + (dir > 0 ? 1 : -1), y - 1, 1, 1, C.ink);
  }

  // ── автоматизация ────────────────────────────────────────────────────────

  drawAutomation(dt) {
    const owned = new Set(this.game.state.automation);

    if (owned.has('sensors')) {
      for (const cell of Object.values(CELL_OF)) {
        const x = this.colX[cell[0]] + CELL_W - 6;
        const y = this.rowY[cell[1]] + 4;
        this.px(x, y, 1, 8, C.metalDark);
        this.px(x - 1, y - 2, 3, 2, C.metal);
        const on = Math.sin(this.t * 3 + x) > 0;
        this.px(x, y - 3, 1, 1, on ? C.led : C.metalDark);
      }
    }

    if (owned.has('workers')) {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const speed = 12 + i * 3;
        const x = ((this.t * speed + i * 130) % (this.w + 40)) - 20;
        const y = this.roadY + 3 + (i % 2) * 4;
        this.worker(x, y, i);
      }
    }

    if (owned.has('tractor')) {
      const x = ((this.t * 26) % (this.w + 60)) - 40;
      this.tractor(x, this.roadY - 3);
      const x2 = this.w - (((this.t * 18 + 200) % (this.w + 60)) - 40);
      this.tractor(x2, this.roadY + 4, -1);
    }

    if (owned.has('vision')) {
      const cx = this.w / 2 + Math.sin(this.t * 0.5) * (this.w * 0.38);
      const cy = this.rowY[0] + 12 + Math.sin(this.t * 0.9) * 8;
      this.drone(cx, cy);
    }

    if (owned.has('agents')) this.aiAgents(dt);
  }

  worker(x, y, i) {
    const step = Math.floor(this.t * 6 + i) % 2;
    const shirt = i % 2 ? C.shirt : C.shirt2;
    this.px(x, y - 8, 3, 3, C.skin);          // голова
    this.px(x - 1, y - 9, 5, 1, C.straw);     // соломенная шляпа
    this.px(x, y - 10, 3, 1, C.straw);
    this.px(x, y - 5, 3, 4, shirt);           // корпус
    this.px(x - 1, y - 4, 1, 3, C.skin);      // руки
    this.px(x + 3, y - 4, 1, 3, C.skin);
    this.px(x, y - 1, 1, 2, step ? C.ink : C.woodDark);
    this.px(x + 2, y - 1, 1, 2, step ? C.woodDark : C.ink);
    this.px(x + 4, y - 4, 3, 3, C.straw);     // корзина
  }

  tractor(x, y, dir = 1) {
    // Базовый спрайт нарисован «носом влево»: кабина и большое ведущее колесо
    // справа, малое переднее и выхлоп слева. Значит зеркалить надо при dir > 0,
    // иначе трактор едет задом наперёд.
    const W = 15; // габарит спрайта — по нему зеркалим
    const r = (dx, dy, w, h, color) =>
      this.px(x + (dir > 0 ? W - dx - w : dx), y + dy, w, h, color);
    r(0, -6, 13, 6, C.tractor);
    r(0, -6, 13, 1, '#e06a4f');
    r(7, -12, 6, 6, C.tractorDark);
    r(8, -11, 4, 3, C.glass);
    r(2, -10, 1, 4, C.metalDark);   // выхлопная труба
    r(9, 0, 6, 6, C.tyre);          // заднее колесо
    r(11, 2, 2, 2, C.metal);
    r(1, 0, 4, 4, C.tyre);          // переднее колесо
    r(2, 1, 2, 2, C.metal);
    if (Math.sin(this.t * 8 + x) > 0.4) r(2, -13, 2, 2, 'rgba(210,210,210,0.55)');
  }

  drone(x, y) {
    this.px(x - 4, y, 9, 3, C.metalDark);
    this.px(x - 2, y + 1, 5, 1, C.ai);
    const flap = Math.sin(this.t * 40) > 0 ? 1 : 0;
    this.px(x - 8, y - 2 + flap, 5, 1, C.metal);
    this.px(x + 4, y - 2 + (1 - flap), 5, 1, C.metal);
    this.px(x - 7, y - 1, 1, 2, C.metalDark);
    this.px(x + 7, y - 1, 1, 2, C.metalDark);
    // конус машинного зрения
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(122,208,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x - 10, y + 26);
    ctx.lineTo(x + 10, y + 26);
    ctx.closePath();
    ctx.fill();
    const scanY = y + 6 + ((this.t * 20) % 18);
    this.px(x - 6, scanY, 12, 1, 'rgba(122,208,255,0.5)');
  }

  aiAgents(dt) {
    if (!this.agents) {
      this.agents = [0, 1, 2].map((i) => ({
        x: this.fx + i * 120, y: this.rowY[0] + i * 12, tx: 0, ty: 0, phase: i * 2.1
      }));
    }
    const cells = Object.values(CELL_OF);
    for (const a of this.agents) {
      const cell = cells[Math.floor((this.t * 0.35 + a.phase) % cells.length)];
      const tx = this.colX[cell[0]] + CELL_W / 2;
      const ty = this.rowY[cell[1]] + CELL_H / 2;
      a.x += (tx - a.x) * Math.min(1, dt * 1.4);
      a.y += (ty - a.y) * Math.min(1, dt * 1.4);

      // рамка «внимания» вокруг обрабатываемой клетки
      const bx = this.colX[cell[0]] + 1, by = this.rowY[cell[1]] + 1;
      const bw = CELL_W - 2, bh = CELL_H - 2;
      for (const [px0, py0, w, h] of [
        [bx, by, 6, 1], [bx, by, 1, 6],
        [bx + bw - 6, by, 6, 1], [bx + bw - 1, by, 1, 6],
        [bx, by + bh - 1, 6, 1], [bx, by + bh - 6, 1, 6],
        [bx + bw - 6, by + bh - 1, 6, 1], [bx + bw - 1, by + bh - 6, 1, 6]
      ]) this.px(px0, py0, w, h, C.aiSoft);

      const pulse = 2 + Math.sin(this.t * 4 + a.phase) * 0.6;
      this.blob(a.x, a.y, 9, 9, 'rgba(122,208,255,0.14)');
      this.blob(a.x, a.y, pulse * 2, pulse * 2, C.ai);
      this.px(a.x - 1, a.y - 1, 2, 2, C.white);
    }
  }

  // ── эффекты ──────────────────────────────────────────────────────────────

  drawEffects(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 90 * dt;
      this.px(p.x, p.y, 1 + (p.life > 0.4 ? 1 : 0), 1 + (p.life > 0.4 ? 1 : 0), p.color);
    }

    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.life -= dt;
      if (p.life <= 0) { this.pops.splice(i, 1); continue; }
      p.y += p.vy * dt;
      p.vy *= 0.94;
      const alpha = Math.min(1, p.life * 1.6);
      const w = textWidth(p.text, 1);
      drawText(this.ctx, p.text, p.x - w / 2 + 1, p.y + 1, `rgba(20,15,10,${alpha * 0.45})`, 1);
      drawText(this.ctx, p.text, p.x - w / 2, p.y, `rgba(255,255,255,${alpha})`, 1);
    }
  }
}

/**
 * Мини-иконка для интерфейса: тот же спрайт, что и на сцене, но в маленьком боксе.
 * Заглушка наследует прототип Renderer целиком — методы рисования зовут друг друга
 * (plant -> pCotton и так далее), поэтому одного ctx было бы мало.
 */
export function spriteIcon(id, { box = 18, scale = 2 } = {}) {
  const cv = document.createElement('canvas');
  cv.width = box * scale;
  cv.height = box * scale;
  cv.className = 'icon';
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const r = Object.create(Renderer.prototype);
  r.ctx = ctx;
  r.canvas = cv;
  r.t = 0;

  const cx = Math.floor(box / 2);
  const by = box - 2;

  switch (id) {
    case 'fish':
      r.px(0, by - 6, box, 8, C.water);
      r.px(0, by - 6, box, 1, C.waterDeep);
      r.px(0, by + 1, box, 1, C.waterDeep);
      r.fish(cx, by - 2, 1, C.fish);
      break;

    case 'workers':
      r.px(0, by, box, 2, C.road);
      r.worker(cx - 3, by, 1);
      break;

    case 'tractor':
      r.px(0, by + 1, box, 2, C.road);
      r.tractor(1, by - 1, 1);
      break;

    case 'sensors':
      r.px(0, by, box, 2, C.soil);
      r.px(cx, by - 9, 1, 9, C.metalDark);
      r.px(cx - 2, by - 12, 5, 3, C.metal);
      r.px(cx - 1, by - 11, 3, 1, C.glass);
      r.px(cx, by - 14, 1, 2, C.metalDark);
      r.px(cx, by - 15, 1, 1, C.led);
      r.px(cx - 5, by - 4, 3, 4, C.grassDark);
      break;

    case 'vision': {
      const y = 4;
      r.px(cx - 4, y, 9, 3, C.metalDark);
      r.px(cx - 2, y + 1, 5, 1, C.ai);
      r.px(cx - 8, y - 2, 5, 1, C.metal);
      r.px(cx + 4, y - 2, 5, 1, C.metal);
      r.px(cx - 7, y - 1, 1, 2, C.metalDark);
      r.px(cx + 7, y - 1, 1, 2, C.metalDark);
      for (let i = 0; i < 4; i++) r.px(cx - 2 - i, y + 4 + i * 2, 5 + i * 2, 1, 'rgba(122,208,255,0.45)');
      break;
    }

    case 'agents':
      r.blob(cx, cx, 13, 13, 'rgba(122,208,255,0.18)');
      r.blob(cx, cx, 7, 7, C.ai);
      r.px(cx - 1, cx - 1, 2, 2, C.white);
      for (const [x, y, w, h] of [[1, 1, 4, 1], [1, 1, 1, 4], [box - 5, 1, 4, 1], [box - 2, 1, 1, 4],
        [1, box - 2, 4, 1], [1, box - 5, 1, 4], [box - 5, box - 2, 4, 1], [box - 2, box - 5, 1, 4]]) {
        r.px(x, y, w, h, 'rgba(122,208,255,0.55)');
      }
      break;

    case 'tool': // апгрейды ручного сбора
      r.px(0, by, box, 2, C.soil);
      r.px(0, by + 1, box, 1, C.soilDark);
      r.px(cx + 2, 2, 2, box - 6, C.wood);       // черенок
      r.px(cx + 1, 3, 1, box - 7, C.woodDark);
      r.px(cx - 4, 3, 7, 2, C.metal);            // полотно кетменя
      r.px(cx - 4, 5, 6, 2, C.metalDark);
      r.px(cx - 3, 3, 3, 1, C.white);
      break;

    default:
      r.px(0, by, box, 2, C.soil);
      r.px(0, by + 1, box, 1, C.soilDark);
      r.plant(id, cx, by, 1, 3);
  }
  return cv;
}
