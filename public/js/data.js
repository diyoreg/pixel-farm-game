// Игровые данные и баланс.
// Числа подобраны симуляцией: активный игрок доходит до $1 000 000 за ~10–14 минут.

export const GOAL = 1_000_000;    // цель — первый миллион
export const COST_GROWTH = 1.15;  // удорожание каждой следующей единицы

/**
 * Поля и рыбхозы — источники пассивного дохода.
 * income — доход одной единицы в секунду (до множителей).
 */
export const CROPS = [
  { id: 'cotton',     name: 'Хлопок',   unit: 'га',     baseCost: 10,     income: 0.12, hint: 'Белое золото. С него в Чиназе начинали все.' },
  { id: 'wheat',      name: 'Пшеница',  unit: 'га',     baseCost: 45,     income: 0.45, hint: 'Золотые поля вдоль Сырдарьи.' },
  { id: 'cucumber',   name: 'Огурцы',   unit: 'теплиц', baseCost: 180,    income: 1.5,  hint: 'Тепличный оборот круглый год.' },
  { id: 'tomato',     name: 'Помидоры', unit: 'теплиц', baseCost: 750,    income: 5,    hint: 'Мясистые — на пасту и на базар.' },
  { id: 'corn',       name: 'Кукуруза', unit: 'га',     baseCost: 3_200,  income: 17,   hint: 'На зерно и на корм рыбхозам.' },
  { id: 'melon',      name: 'Дыни',     unit: 'бахчей', baseCost: 9_000,  income: 38,   hint: 'Мирзачульская — сладость на экспорт.' },
  { id: 'watermelon', name: 'Арбузы',   unit: 'бахчей', baseCost: 30_000, income: 130,  hint: 'Фурами уходят в Ташкент.' },
  { id: 'fish',       name: 'Рыбхоз',   unit: 'прудов', baseCost: 70_000, income: 260,  hint: 'Чиназский сазан. Тот самый вкус.' }
];

/**
 * Автоматизация — покупается один раз, даёт глобальный множитель дохода.
 * auto — автоматических сборов в секунду (как будто кто-то кликает за вас).
 */
export const AUTOMATION = [
  { id: 'workers', name: 'Наёмные рабочие',        cost: 250,     mult: 1.5, auto: 1,  hint: 'Бригада выходит в поле на рассвете.' },
  { id: 'tractor', name: 'Тракторы',               cost: 2_500,   mult: 1.8, auto: 3,  hint: 'МТЗ на ходу: пахота, полив, вывоз.' },
  { id: 'sensors', name: 'Датчики почвы',          cost: 15_000,  mult: 2,   auto: 6,  hint: 'Влажность и NPK в реальном времени.' },
  { id: 'vision',  name: 'Машинное зрение',        cost: 60_000,  mult: 2,   auto: 12, hint: 'Дроны считают завязь и находят болезни.' },
  { id: 'agents',  name: 'Автономные ИИ-агенты',   cost: 220_000, mult: 2.5, auto: 25, hint: 'Ферма планирует сезон и торгует сама.' }
];

/** Апгрейды ручного сбора и потоковой логистики. */
const CLICK_UPGRADES = [
  { id: 'u_hoe',    name: 'Острый кетмень',       cost: 60,      clickMult: 3, hint: 'Ручной сбор ×3.' },
  { id: 'u_gloves', name: 'Рабочие перчатки',     cost: 800,     clickMult: 3, hint: 'Ручной сбор ×3.' },
  { id: 'u_crate',  name: 'Ящики и весы',         cost: 9_000,   clickMult: 3, hint: 'Ручной сбор ×3.' },
  { id: 'u_belt',   name: 'Сортировочная лента',  cost: 120_000, clickMult: 4, hint: 'Ручной сбор ×4.' },
  { id: 'u_piece',  name: 'Сдельная оплата',      cost: 4_000,   clickShare: 0.02, hint: 'Сбор забирает +2% секундного дохода фермы.' },
  { id: 'u_logi',   name: 'Своя логистика',       cost: 80_000,  clickShare: 0.03, hint: 'Сбор забирает +3% секундного дохода фермы.' },
  { id: 'u_disp',   name: 'ИИ-диспетчер',         cost: 600_000, clickShare: 0.05, hint: 'Сбор забирает +5% секундного дохода фермы.' }
];

/** Апгрейды культур: открываются, когда поле разрослось. */
const CROP_TIERS = [
  { need: 10,  costFactor: 20,     mult: 2, label: 'Отбор семян' },
  { need: 25,  costFactor: 200,    mult: 2, label: 'Капельный полив' },
  { need: 50,  costFactor: 2_000,  mult: 2, label: 'Своя переработка' },
  { need: 100, costFactor: 20_000, mult: 2, label: 'Экспортный контракт' }
];

export const UPGRADES = [
  ...CLICK_UPGRADES,
  ...CROPS.flatMap((crop) =>
    CROP_TIERS.map((tier, i) => ({
      id: `u_${crop.id}_${i}`,
      name: `${tier.label}: ${crop.name.toLowerCase()}`,
      cost: Math.round(crop.baseCost * tier.costFactor),
      crop: crop.id,
      cropMult: tier.mult,
      requires: { crop: crop.id, count: tier.need },
      hint: `${crop.name} ×${tier.mult}. Нужно ${tier.need} ${crop.unit}.`
    }))
  )
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const AUTO_BY_ID = Object.fromEntries(AUTOMATION.map((a) => [a.id, a]));
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
