// Форматирование чисел: в интерфейсе — по-русски, на холсте — компактно.

const NBSP = ' '; // тонкий пробел, как в вёрстке Apple

const BIG = [
  { v: 1e12, s: ' трлн' },
  { v: 1e9, s: ' млрд' },
  { v: 1e6, s: ' млн' }
];

function decimals(n) {
  if (n < 10) return 2;
  if (n < 100) return 1;
  return 0;
}

export function money(n) {
  if (!Number.isFinite(n)) return '$0';
  const abs = Math.abs(n);
  for (const b of BIG) {
    if (abs >= b.v) {
      const val = n / b.v;
      const text = val.toFixed(val < 10 ? 2 : val < 100 ? 1 : 0)
        .replace(/\.?0+$/, '')   // «$1 млн» вместо «$1,00 млн»
        .replace('.', ',');
      return '$' + text + b.s;
    }
  }
  if (abs === 0) return '$0';
  // целые суммы показываем без хвоста: цена «$10», а не «$10,0»
  if (abs < 1000) {
    const rounded = Number.isInteger(n) ? n : Number(n.toFixed(decimals(abs)));
    // округление могло перевалить за тысячу — тогда нужен разделитель разрядов
    if (Math.abs(rounded) < 1000) return '$' + String(rounded).replace('.', ',');
  }
  return '$' + Math.floor(n).toLocaleString('ru-RU').replace(/ /g, NBSP);
}

export function rate(n) {
  return money(n) + '/с';
}

/** Компактная запись для пиксельного шрифта: +$1.2K */
export function compact(n) {
  const abs = Math.abs(n);
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [v, s] of units) {
    if (abs >= v) {
      const x = n / v;
      return '$' + (x < 10 ? x.toFixed(1) : Math.round(x)) + s;
    }
  }
  return '$' + (abs < 10 ? n.toFixed(1) : Math.round(n));
}

export function duration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h} ч ${m % 60} мин`;
  if (m > 0) return `${m} мин ${String(s % 60).padStart(2, '0')} с`;
  return `${s} с`;
}

export function percent(x) {
  if (x <= 0) return '0%';
  return (x * 100).toFixed(x < 0.1 ? 1 : 0).replace('.', ',') + '%';
}
