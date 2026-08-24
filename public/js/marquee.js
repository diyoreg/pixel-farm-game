// Текст, который не поместился, прокручивается лентой при наведении.
//
// Скроллим сам элемент через scrollLeft: обёртки не нужны, поэтому приём
// переживает любые обновления textContent — а списки обновляются постоянно.

const SPEED = 34;        // пикселей в секунду
const PAUSE_START = 380; // подождать перед стартом, мс
const PAUSE_END = 900;   // подержать конец строки, мс
const RETURN_RATIO = 0.5; // назад едем быстрее

function overflowing(el) {
  return el.scrollWidth - el.clientWidth > 2;
}

function play(el) {
  const max = el.scrollWidth - el.clientWidth;
  const forward = (max / SPEED) * 1000;
  el.classList.add('is-marquee');

  let phase = 'start';
  let since = performance.now();

  const tick = (now) => {
    const dt = now - since;
    switch (phase) {
      case 'start':
        if (dt >= PAUSE_START) { phase = 'forward'; since = now; }
        break;
      case 'forward': {
        const k = Math.min(1, dt / forward);
        el.scrollLeft = max * k;
        if (k === 1) { phase = 'end'; since = now; }
        break;
      }
      case 'end':
        if (dt >= PAUSE_END) { phase = 'back'; since = now; }
        break;
      default: {
        const k = Math.min(1, dt / (forward * RETURN_RATIO));
        el.scrollLeft = max * (1 - k);
        if (k === 1) { phase = 'start'; since = now; }
      }
    }
    el._marquee = requestAnimationFrame(tick);
  };
  el._marquee = requestAnimationFrame(tick);
}

function stop(el) {
  if (el._marquee) cancelAnimationFrame(el._marquee);
  el._marquee = null;
  el.scrollLeft = 0;
  el.classList.remove('is-marquee');
}

/**
 * Вешается один раз на контейнер: строки внутри могут перерисовываться сколько
 * угодно, обработчики от этого не теряются.
 */
export function enableMarquee(root, rowSelector, textSelector) {
  if (!root) return;

  const rowOf = (node) => (node instanceof Element ? node.closest(rowSelector) : null);
  const texts = (row) => row.querySelectorAll(textSelector);

  root.addEventListener('mouseover', (e) => {
    const row = rowOf(e.target);
    if (!row || row.contains(e.relatedTarget)) return; // возня внутри той же строки
    for (const el of texts(row)) if (!el._marquee && overflowing(el)) play(el);
  });

  root.addEventListener('mouseout', (e) => {
    const row = rowOf(e.target);
    if (!row || row.contains(e.relatedTarget)) return;
    for (const el of texts(row)) stop(el);
  });
}
