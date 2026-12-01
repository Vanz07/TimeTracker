// Hand-made SVG bar charts. No chart library, so there's nothing to download
// and it's a lot less code than a library.
//
// SVG basics used here:
//   <svg width height>   a drawing surface measured in pixels
//   <rect x y w h>       a rectangle; y grows DOWNWARD (0 is the top)
//   <path d="...">       any shape; used for bars with rounded tops
//   <line>, <text>       gridlines and labels
// To draw a value v on an axis that goes 0..top, a bar of height
// (v / top) * plotHeight is drawn upward from the baseline.

import { HOUR_MS, MINUTE_MS } from '../lib/time.js';

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}

// ---------------------------------------------------------------------------
// "Nice" axis maximums: like Apple, at most 3 gridlines with round values.

function niceScale(max, steps, emptyTop) {
  if (!(max > 0)) return { step: emptyTop, top: emptyTop };
  for (const step of steps) {
    const n = Math.ceil(max / step);
    if (n <= 3) return { step, top: n * step };
  }
  const step = steps[steps.length - 1];
  return { step, top: Math.ceil(max / step) * step };
}

const M = MINUTE_MS;
const H = HOUR_MS;
export const timeScale = (max) =>
  niceScale(max, [M, 2 * M, 5 * M, 10 * M, 15 * M, 20 * M, 30 * M, H, 2 * H, 3 * H, 4 * H, 6 * H, 8 * H, 12 * H], H);
export const countScale = (max) => niceScale(max, [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000], 5);

/** Rectangle with only the top two corners rounded (like Apple's bars). */
function topRoundedBar(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// Charts redraw themselves when their box changes width (window resize).
const resizer = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const c = target._chart;
    if (c && Math.floor(target.clientWidth) !== c.width) renderBars(target, c.opts);
  }
});
/** Stop watching charts inside `root` before it is thrown away. */
export function disposeCharts(root) {
  root.querySelectorAll('.chart').forEach((c) => resizer.unobserve(c));
}

/**
 * Draw a (stacked) bar chart into `container`.
 * opts = {
 *   bars:      [{ label, title, total, segments: [{ value, color }], current }]
 *   scale:     timeScale | countScale
 *   yFormat:   value -> axis label text
 *   tipFormat: value -> tooltip text
 *   avg:       optional number, drawn as a dashed green line
 *   height:    px (default 160)
 *   xAlign:    "middle" (labels under bars) | "start" (labels on hour lines)
 *   onSelect:  optional (index) => void, called when a bar is clicked
 * }
 */
export function renderBars(container, opts) {
  container.classList.add('chart');
  const width = Math.max(220, Math.floor(container.clientWidth || 320));
  const height = opts.height || 160;
  const padTop = 10, padBottom = 22, padRight = 38;
  const plotW = width - padRight;
  const plotH = height - padTop - padBottom;
  const baseline = padTop + plotH;

  const bars = opts.bars;
  const max = Math.max(0, ...bars.map((b) => b.total));
  const { step, top } = opts.scale(max);
  const yOf = (v) => baseline - (v / top) * plotH;

  const root = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img' });

  // Horizontal gridlines + labels on the right.
  for (let v = 0; v <= top; v += step) {
    const y = Math.round(yOf(v)) + 0.5;
    root.append(svg('line', { x1: 0, x2: plotW, y1: y, y2: y, class: v === 0 ? 'axis' : 'grid' }));
    root.append(svg('text', { x: plotW + 6, y: y + 4, class: 'ylab' }, opts.yFormat(v)));
  }

  const slot = plotW / bars.length;
  const barW = Math.max(2, Math.min(slot * (bars.length > 12 ? 0.62 : 0.5), 26));

  bars.forEach((bar, i) => {
    const x = i * slot + (slot - barW) / 2;

    // Dotted guide lines at labelled hours (day view).
    if (opts.xAlign === 'start' && bar.label) {
      const gx = Math.round(i * slot) + 0.5;
      root.append(svg('line', { x1: gx, x2: gx, y1: padTop, y2: baseline, class: 'vgrid' }));
    }

    // Stack the segments bottom-up; only the top one gets rounded corners.
    const segs = bar.segments.filter((s) => s.value > 0);
    let acc = 0;
    segs.forEach((s, j) => {
      const y1 = yOf(acc + s.value);
      const h = yOf(acc) - y1;
      const style = `fill:${s.color}`;
      root.append(j === segs.length - 1
        ? svg('path', { d: topRoundedBar(x, y1, barW, h, 3), style })
        : svg('rect', { x, y: y1, width: barW, height: h, style }));
      acc += s.value;
    });

    if (bar.label) {
      const lx = opts.xAlign === 'start' ? i * slot + 3 : i * slot + slot / 2;
      root.append(svg('text', {
        x: lx, y: height - 6,
        'text-anchor': opts.xAlign === 'start' ? 'start' : 'middle',
        class: `xlab${bar.current ? ' current' : ''}`,
      }, bar.label));
    }
  });

  // Average line ("avg" in green, like Apple).
  if (opts.avg > 0) {
    const y = Math.round(yOf(opts.avg)) + 0.5;
    root.append(svg('line', { x1: 0, x2: plotW, y1: y, y2: y, class: 'avg' }));
    root.append(svg('text', { x: plotW + 6, y: y + 4, class: 'avglab' }, 'avg'));
  }

  // Invisible hover/click areas, one per bar, drawn last so they sit on top.
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  bars.forEach((bar, i) => {
    const hit = svg('rect', { x: i * slot, y: padTop, width: slot, height: plotH, class: 'hit', rx: 4 });
    hit.addEventListener('mouseenter', () => {
      tip.replaceChildren();
      const b = document.createElement('b');
      b.textContent = opts.tipFormat(bar.total);
      tip.append(b, bar.title || bar.label || '');
      tip.style.left = `${Math.min(Math.max(i * slot + slot / 2, 50), plotW - 30)}px`;
      tip.style.top = `${Math.min(yOf(bar.total), baseline) - 6}px`;
      tip.hidden = false;
    });
    hit.addEventListener('mouseleave', () => { tip.hidden = true; });
    if (opts.onSelect) hit.addEventListener('click', () => opts.onSelect(i));
    root.append(hit);
  });

  container.replaceChildren(root, tip);
  container._chart = { opts, width };
  resizer.observe(container);
  return container;
}
