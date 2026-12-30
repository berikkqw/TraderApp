/** Turns a drawing into simple shapes in chart pixels. Pure, so it can be tested without a chart. */
import type { Drawing, Pt, Style } from './model';

export interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface Px { x: number; y: number }
export interface Env {
  w: number; h: number; bars: Bar[]; interval: number; precision: number;
  x(time: number): number; y(price: number): number; price(y: number): number; time(x: number): number;
  /** Bar position (fractional) of a time, also outside the loaded range. */
  index(time: number): number; timeAt(index: number): number;
  clock(time: number): string; bg: string; ink: string; up: string; down: string;
  words: { bars: string; target: string; stop: string; rr: string; qty: string };
}
export type Prim =
  | { k: 'path'; d: string; c?: string; w?: number; dash?: string; o?: number; f?: string; fo?: number; ghost?: boolean }
  | { k: 'text'; x: number; y: number; t: string; c: string; size: number; anchor?: 'start' | 'middle' | 'end'; bold?: boolean; halo?: boolean }
  | { k: 'image'; x: number; y: number; w: number; h: number; href: string };

const r1 = (v: number) => Math.round(v * 10) / 10;
export const clampPx = (v: number) => Math.max(-20000, Math.min(20000, Number.isFinite(v) ? v : 0));
const M = (a: Px) => `M${r1(clampPx(a.x))} ${r1(clampPx(a.y))}`;
const L = (a: Px) => `L${r1(clampPx(a.x))} ${r1(clampPx(a.y))}`;
const poly = (list: Px[], close = false) => (list.length ? M(list[0]!) + list.slice(1).map(L).join('') + (close ? 'Z' : '') : '');
const mid = (a: Px, b: Px): Px => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const dist = (a: Px, b: Px) => Math.hypot(b.x - a.x, b.y - a.y);
const dashOf = (s: Style) => (s.dash === 'dashed' ? '6 4' : s.dash === 'dotted' ? '1.5 4' : undefined);
/** A segment pushed far beyond the chart on the chosen sides (left/right follow the screen, not the click order). */
export function extendSegment(a: Px, b: Px, left: boolean, right: boolean, reach: number): [Px, Px] {
  const len = dist(a, b) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  const far = reach / 1;
  const backwards = a.x > b.x;
  const start = backwards ? right : left, end = backwards ? left : right;
  return [start ? { x: a.x - ux * far, y: a.y - uy * far } : a, end ? { x: b.x + ux * far, y: b.y + uy * far } : b];
}
const circlePath = (c: Px, r: number) => `M${r1(c.x - r)} ${r1(c.y)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0Z`;
const ellipsePath = (c: Px, rx: number, ry: number) => `M${r1(c.x - rx)} ${r1(c.y)}a${r1(rx)} ${r1(ry)} 0 1 0 ${r1(2 * rx)} 0a${r1(rx)} ${r1(ry)} 0 1 0 ${r1(-2 * rx)} 0Z`;
function smooth(list: Px[]) {
  if (list.length < 3) return poly(list);
  let d = M(list[0]!);
  for (let i = 1; i < list.length - 1; i++) { const m = mid(list[i]!, list[i + 1]!); d += `Q${r1(list[i]!.x)} ${r1(list[i]!.y)} ${r1(m.x)} ${r1(m.y)}`; }
  return d + L(list[list.length - 1]!);
}
function arrowHead(from: Px, to: Px, size: number) {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const p = (da: number) => ({ x: to.x - size * Math.cos(a + da), y: to.y - size * Math.sin(a + da) });
  return M(p(0.45)) + L(to) + L(p(-0.45));
}
export function textWidth(t: string, size: number, bold = false) { let w = 0; for (const ch of t) w += /[ilI.,:;|!'()]/.test(ch) ? 0.32 : /[A-ZА-ЯӘҒҚҢӨҰҮҺМШЩЮЖФ@%мшщюжф]/.test(ch) ? 0.72 : 0.57; return w * size * (bold ? 1.06 : 1); }
/** 1 candle-range percent numbers, price formatting. */
export const fmtPrice = (v: number, precision: number) => v.toFixed(precision);
const pct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}%`;
function span(seconds: number) {
  const s = Math.abs(Math.round(seconds)), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return [d ? `${d}d` : '', h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0m';
}

/** Least-squares line through closes between two times. */
export function regression(bars: Bar[], from: number, to: number) {
  const list = bars.filter(b => b.time >= from && b.time <= to);
  if (list.length < 2) return null;
  const n = list.length, mx = (n - 1) / 2, my = list.reduce((a, b) => a + b.close, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  list.forEach((b, i) => { sxy += (i - mx) * (b.close - my); sxx += (i - mx) ** 2; syy += (b.close - my) ** 2; });
  const slope = sxy / sxx, start = my - slope * mx;
  const sd = Math.sqrt(list.reduce((a, b, i) => a + (b.close - (start + slope * i)) ** 2, 0) / n);
  return { from: list[0]!.time, to: list[n - 1]!.time, start, end: start + slope * (n - 1), sd, r: syy ? sxy / Math.sqrt(sxx * syy) : 0 };
}
/** Tick volume by price; each bar spreads its volume evenly over its range. */
export function volumeProfile(bars: Bar[], rows: number) {
  if (!bars.length) return null;
  const hi = Math.max(...bars.map(b => b.high)), lo = Math.min(...bars.map(b => b.low));
  if (!(hi > lo)) return null;
  const step = (hi - lo) / rows, up = new Array<number>(rows).fill(0), down = new Array<number>(rows).fill(0);
  for (const b of bars) {
    const from = Math.max(0, Math.min(rows - 1, Math.floor((b.low - lo) / step))), to = Math.max(from, Math.min(rows - 1, Math.floor((b.high - lo) / step)));
    const part = b.volume / (to - from + 1), side = b.close >= b.open ? up : down;
    for (let i = from; i <= to; i++) side[i]! += part;
  }
  const total = up.map((v, i) => v + down[i]!), sum = total.reduce((a, b) => a + b, 0), poc = total.indexOf(Math.max(...total));
  let a = poc, b = poc, acc = total[poc]!;
  while (acc < sum * 0.7 && (a > 0 || b < rows - 1)) {
    const below = a > 0 ? total[a - 1]! : -1, above = b < rows - 1 ? total[b + 1]! : -1;
    if (above >= below) acc += total[++b]!; else acc += total[--a]!;
  }
  return { lo, step, up, down, total, poc, val: a, vah: b, max: total[poc]! };
}

const letters: Record<string, string[]> = {
  xabcd: ['X', 'A', 'B', 'C', 'D'], cypher: ['X', 'A', 'B', 'C', 'D'], abcd: ['A', 'B', 'C', 'D'], triPattern: ['A', 'B', 'C', 'D'],
  headShoulders: ['', 'LS', '', 'H', '', 'RS', ''], threeDrives: ['', '1', 'A', '2', 'B', '3', ''],
  ew12345: ['0', '1', '2', '3', '4', '5'], ewAbc: ['0', 'A', 'B', 'C'], ewAbcde: ['0', 'A', 'B', 'C', 'D', 'E'], ewWxy: ['0', 'W', 'X', 'Y'], ewWxyxz: ['0', 'W', 'X', 'Y', 'X', 'Z'],
};

/** Quantity that loses `risk`% of the account at the stop, in instrument units. */
export const positionSize = (s: Pick<Style, 'account' | 'risk'>, entry: number, stop: number) => (Math.abs(entry - stop) > 0 ? (s.account * s.risk) / 100 / Math.abs(entry - stop) : 0);

export function build(d: Pick<Drawing, 'tool' | 'points' | 'style'>, env: Env): Prim[] {
  const { style: s, tool, points: D } = d;
  const P: Px[] = D.map(p => ({ x: env.x(p.time), y: env.y(p.price) }));
  if (!P.length || P.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return [];
  const out: Prim[] = [];
  const reach = (env.w + env.h) * 2 + 2000, dash = dashOf(s);
  const price = (v: number) => fmtPrice(v, env.precision);
  const stroke = (path: string, c = s.color, w = s.width, extra: Partial<Extract<Prim, { k: 'path' }>> = {}) => out.push({ k: 'path', d: path, c, w, ...(dash ? { dash } : {}), ...extra });
  const area = (path: string, f = s.fillColor, fo = s.fillOpacity, ghost = false) => { if (s.fill) out.push({ k: 'path', d: path, f, fo, ...(ghost ? { ghost } : {}) }); };
  const seg = (a: Px, b: Px, c?: string, w?: number, extra?: Partial<Extract<Prim, { k: 'path' }>>) => stroke(poly([a, b]), c, w, extra);
  const text = (x: number, y: number, t: string, c = s.color, size = 11, anchor: 'start' | 'middle' | 'end' = 'start', bold = false, halo = true) => { if (t) out.push({ k: 'text', x: r1(x), y: r1(y), t, c, size, anchor, bold, halo }); };
  /** Text on a filled plate; returns its size. `at` is the plate's anchor point. */
  const plate = (x: number, y: number, lines: string[], o: { bg?: string; c?: string; size?: number; anchor?: 'start' | 'middle' | 'end'; v?: 'top' | 'middle' | 'bottom'; op?: number; bold?: boolean; r?: number } = {}) => {
    const size = o.size ?? 11, pad = Math.round(size * 0.55), lh = size * 1.35;
    const w = Math.max(...lines.map(t => textWidth(t, size, o.bold))) + pad * 2, h = lines.length * lh + pad * 1.2, r = o.r ?? 5;
    const left = o.anchor === 'middle' ? x - w / 2 : o.anchor === 'end' ? x - w : x, top = o.v === 'middle' ? y - h / 2 : o.v === 'bottom' ? y - h : y;
    out.push({ k: 'path', d: roundRect(left, top, w, h, r), f: o.bg ?? env.bg, fo: o.op ?? 0.92 });
    lines.forEach((t, i) => text(left + pad, top + pad * 0.6 + lh * (i + 0.76), t, o.c ?? env.ink, size, 'start', o.bold, false));
    return { left, top, w, h };
  };
  const label = (a: Px, b: Px) => { if (s.text) { const m = mid(a, b); s.text.split('\n').slice(0, 6).forEach((t, i, all) => text(m.x, m.y - 6 - (all.length - 1 - i) * s.fontSize * 1.25, t, s.color, s.fontSize, 'middle', s.bold)); } };
  const [A, B = A, Cc = B, E = Cc] = P as [Px, Px?, Px?, Px?];
  const [a, b = a] = D as [Pt, Pt?];
  const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x), y1 = Math.min(A.y, B.y), y2 = Math.max(A.y, B.y);
  const on = s.levels.filter(l => l.on).sort((p, q) => p.v - q.v);
  /** Horizontal level lines between two x positions with fills between neighbours. */
  const levelLines = (from: number, to: number, priceOf: (v: number) => number, slopeY = 0) => {
    const left = s.extendL ? -10 : Math.min(from, to), right = s.extendR ? env.w + 10 : Math.max(from, to), k = to === from ? 0 : slopeY / (to - from);
    on.forEach((l, i) => {
      const y = env.y(priceOf(l.v)), at = (x: number) => ({ x, y: y + (x - from) * k });
      const next = on[i + 1];
      if (next) { const yn = env.y(priceOf(next.v)); area(poly([at(left), at(right), { x: right, y: yn + (right - from) * k }, { x: left, y: yn + (left - from) * k }], true), next.color, s.fillOpacity, true); }
      seg(at(left), at(right), l.color, s.width);
      if (s.labels) text(left + 4, at(left).y - 4, `${l.v} (${price(priceOf(l.v))})`, l.color, 11);
    });
  };
  const priceTag = (p: Pt, y: number) => { if (s.labels) plate(env.w - 4, y, [price(p.price)], { bg: s.color, c: contrast(s.color), anchor: 'end', v: 'middle', op: 1, bold: true, r: 4 }); };

  switch (tool) {
    case 'trend': case 'ray': case 'extended': case 'arrow': {
      const l = tool === 'extended' || (s.extendL && tool !== 'ray'), r = tool === 'extended' || s.extendR;
      let [p, q] = extendSegment(A, B, l, r, reach);
      if (tool === 'ray') { const len = dist(A, B) || 1; p = A; q = { x: A.x + ((B.x - A.x) / len) * reach, y: A.y + ((B.y - A.y) / len) * reach }; }
      seg(p, q);
      if (tool === 'arrow') stroke(arrowHead(A, B, 8 + s.width * 2.5), s.color, s.width, { dash: undefined });
      label(A, B);
      if (s.labels) plate(B.x + 8, B.y, [`${price(b.price - a.price)} (${pct(((b.price - a.price) / a.price) * 100)})`], { v: 'middle' });
      break;
    }
    case 'infoLine': {
      const [p, q] = extendSegment(A, B, s.extendL, s.extendR, reach); seg(p, q);
      const bars = Math.round(env.index(b.time) - env.index(a.time)), angle = (Math.atan2(A.y - B.y, B.x - A.x) * 180) / Math.PI, m = mid(A, B);
      plate(m.x + 12, m.y + 10, [`${price(b.price - a.price)} (${pct(((b.price - a.price) / a.price) * 100)})`, `${bars} ${env.words.bars}, ${span(b.time - a.time)}`, `${angle.toFixed(1)}°`]);
      break;
    }
    case 'trendAngle': {
      const [p, q] = extendSegment(A, B, s.extendL, s.extendR, reach); seg(p, q);
      const angle = Math.atan2(A.y - B.y, B.x - A.x), r = 36;
      out.push({ k: 'path', d: poly([A, { x: A.x + 70, y: A.y }]), c: s.color, w: 1, dash: '2 4' });
      out.push({ k: 'path', d: `M${r1(A.x + r)} ${r1(A.y)}A${r} ${r} 0 0 ${angle >= 0 ? 0 : 1} ${r1(A.x + r * Math.cos(angle))} ${r1(A.y - r * Math.sin(angle))}`, c: s.color, w: 1 });
      text(A.x + 74, A.y + 4, `${((angle * 180) / Math.PI).toFixed(1)}°`, s.color, 12);
      break;
    }
    case 'horizontal': case 'hray': case 'cross': case 'vertical': {
      if (tool !== 'vertical') { seg({ x: tool === 'hray' ? A.x : -10, y: A.y }, { x: env.w + 10, y: A.y }); priceTag(a, A.y); }
      if (tool === 'vertical' || tool === 'cross') { seg({ x: A.x, y: -10 }, { x: A.x, y: env.h + 10 }); if (s.labels) plate(A.x, env.h - 4, [env.clock(a.time)], { bg: s.color, c: contrast(s.color), anchor: 'middle', v: 'bottom', op: 1, r: 4 }); }
      if (tool === 'vertical') text(A.x + 6, 18, s.text, s.color, s.fontSize, 'start', s.bold);
      else if (s.text) text(tool === 'hray' ? A.x + 6 : 10, A.y - 6, s.text, s.color, s.fontSize, 'start', s.bold);
      break;
    }
    case 'parallel': {
      const t = B.x === A.x ? 0 : (Cc.x - A.x) / (B.x - A.x), off = Cc.y - lerp(A.y, B.y, t);
      const edge = (k: number) => extendSegment({ x: A.x, y: A.y + off * k }, { x: B.x, y: B.y + off * k }, s.extendL, s.extendR, reach);
      const top = edge(0), bottom = edge(1), middle = edge(0.5);
      area(poly([...top, bottom[1], bottom[0]], true)); seg(...top); seg(...bottom); seg(...middle, s.color, 1, { dash: '5 5', o: 0.7 });
      break;
    }
    case 'regression': {
      const g = regression(env.bars, Math.min(a.time, b.time), Math.max(a.time, b.time));
      if (!g) { seg(A, B); break; }
      const at = (k: number) => extendSegment({ x: env.x(g.from), y: env.y(g.start + g.sd * k) }, { x: env.x(g.to), y: env.y(g.end + g.sd * k) }, s.extendL, s.extendR, reach);
      const up = at(s.deviation), base = at(0), low = at(-s.deviation);
      area(poly([...up, base[1], base[0]], true), s.fillColor); area(poly([...base, low[1], low[0]], true), s.color);
      seg(...up, s.fillColor); seg(...low, s.fillColor); seg(...base, s.color, s.width, { dash: '5 5' });
      if (s.labels) text(env.x(g.from), env.y(g.start - g.sd * s.deviation) + 14, `R ${g.r.toFixed(3)}`, s.color, 11);
      break;
    }
    case 'flat': case 'disjoint': {
      const q0 = tool === 'flat' ? { x: A.x, y: Cc.y } : { x: A.x, y: Cc.y + (B.y - A.y) }, q1 = { x: B.x, y: Cc.y };
      const top = extendSegment(A, B, s.extendL, s.extendR, reach), low = extendSegment(q0, q1, s.extendL, s.extendR, reach);
      area(poly([top[0], top[1], low[1], low[0]], true)); seg(...top); seg(...low);
      break;
    }
    case 'pitchfork': case 'schiff': case 'schiffMod': case 'pitchfan': {
      const m = mid(B, Cc), o = tool === 'schiff' ? { x: A.x, y: (A.y + B.y) / 2 } : tool === 'schiffMod' ? mid(A, B) : A;
      const len = dist(o, m) || 1, u = { x: (m.x - o.x) / len, y: (m.y - o.y) / len }, half = { x: B.x - m.x, y: B.y - m.y };
      const from = (k: number) => (tool === 'pitchfan' ? o : { x: m.x + half.x * k, y: m.y + half.y * k });
      const to = (k: number) => { const p = { x: m.x + half.x * k, y: m.y + half.y * k }; if (tool !== 'pitchfan') return { x: p.x + u.x * reach, y: p.y + u.y * reach }; const l = dist(o, p) || 1; return { x: o.x + ((p.x - o.x) / l) * reach, y: o.y + ((p.y - o.y) / l) * reach }; };
      let prev = 0;
      for (const l of on) for (const side of [1, -1]) {
        area(poly([from(prev * side), to(prev * side), to(l.v * side), from(l.v * side)], true), l.color, s.fillOpacity, true);
        seg(from(l.v * side), to(l.v * side), l.color); if (side === -1) prev = l.v;
      }
      seg(o, to(0)); if (tool !== 'pitchfan') { const far = Math.max(1, ...on.map(l => l.v)); seg(from(far), from(-far)); }
      if (tool === 'schiff' || tool === 'schiffMod') seg(A, B, s.color, 1, { dash: '4 4' });
      break;
    }
    case 'brush': stroke(smooth(P)); break;
    case 'marker': out.push({ k: 'path', d: smooth(P), c: s.color, w: 6 + s.width * 4, o: 0.35 }); break;
    case 'path': case 'polyline': {
      const closed = tool === 'polyline' && P.length > 2 && dist(P[0]!, P[P.length - 1]!) < 14;
      if (closed) area(poly(P, true));
      stroke(poly(P, closed)); if (tool === 'path' && P.length > 1) stroke(arrowHead(P[P.length - 2]!, P[P.length - 1]!, 8 + s.width * 2.5), s.color, s.width, { dash: undefined });
      break;
    }
    case 'arrowMarker': {
      const len = Math.max(1, dist(A, B)), u = { x: (B.x - A.x) / len, y: (B.y - A.y) / len }, n = { x: -u.y, y: u.x }, w = Math.min(14, len / 6) + s.width, head = Math.min(len * 0.55, w * 2.4);
      const p = (t: number, k: number) => ({ x: A.x + u.x * t + n.x * k, y: A.y + u.y * t + n.y * k });
      const shape = poly([A, p(len - head, w * 0.45), p(len - head, w), B, p(len - head, -w), p(len - head, -w * 0.45)], true);
      area(shape); stroke(shape, s.color, 1); if (s.text) text(A.x, A.y + 18, s.text, s.color, s.fontSize, 'middle', s.bold);
      break;
    }
    case 'arrowUp': case 'arrowDown': {
      const k = tool === 'arrowUp' ? 1 : -1, z = 5 + s.width * 2, p = (x: number, y: number) => ({ x: A.x + x * z, y: A.y + y * z * k });
      const shape = poly([p(0, 0.3), p(1.2, 1.7), p(0.5, 1.7), p(0.5, 3), p(-0.5, 3), p(-0.5, 1.7), p(-1.2, 1.7)], true);
      area(shape); stroke(shape, s.color, 1); if (s.text) text(A.x, A.y + (k > 0 ? 3 * z + s.fontSize + 3 : -3 * z - 6), s.text, s.color, s.fontSize, 'middle', s.bold);
      break;
    }
    case 'rect': {
      const l = s.extendL ? -10 : x1, r = s.extendR ? env.w + 10 : x2, shape = poly([{ x: l, y: y1 }, { x: r, y: y1 }, { x: r, y: y2 }, { x: l, y: y2 }], true);
      area(shape); stroke(shape);
      if (s.text) s.text.split('\n').slice(0, 6).forEach((t, i) => text(Math.max(l, 0) + 6, y1 + s.fontSize + 4 + i * s.fontSize * 1.25, t, s.color, s.fontSize, 'start', s.bold));
      break;
    }
    case 'rotRect': {
      const len = dist(A, B) || 1, n = { x: -(B.y - A.y) / len, y: (B.x - A.x) / len }, k = Math.abs((Cc.x - A.x) * n.x + (Cc.y - A.y) * n.y);
      const shape = poly([{ x: A.x + n.x * k, y: A.y + n.y * k }, { x: B.x + n.x * k, y: B.y + n.y * k }, { x: B.x - n.x * k, y: B.y - n.y * k }, { x: A.x - n.x * k, y: A.y - n.y * k }], true);
      area(shape); stroke(shape); break;
    }
    case 'circle': { const shape = circlePath(A, Math.max(1, dist(A, B))); area(shape); stroke(shape); if (s.text) text(A.x, A.y + s.fontSize / 3, s.text, s.color, s.fontSize, 'middle', s.bold); break; }
    case 'ellipse': { const c = mid(A, B), shape = ellipsePath(c, Math.max(1, (x2 - x1) / 2), Math.max(1, (y2 - y1) / 2)); area(shape); stroke(shape); if (s.text) text(c.x, c.y + s.fontSize / 3, s.text, s.color, s.fontSize, 'middle', s.bold); break; }
    case 'triangle': { const shape = poly([A, B, Cc], true); area(shape); stroke(shape); break; }
    // The third click is on the curve itself, so the control point is pushed twice as far.
    case 'arc': case 'curve': {
      const m = mid(A, B), c = { x: 2 * Cc.x - m.x, y: 2 * Cc.y - m.y }, shape = `${M(A)}Q${r1(c.x)} ${r1(c.y)} ${r1(B.x)} ${r1(B.y)}`;
      if (tool === 'arc') area(`${shape}Z`); else area(shape);
      stroke(shape);
      if (s.extendR) { const [, q] = extendSegment(c, B, false, true, reach); if (B.x >= c.x) seg(B, q); }
      if (s.extendL) { const [q] = extendSegment(A, c, true, false, reach); if (A.x <= c.x) seg(q, A); }
      break;
    }
    case 'doubleCurve': { const shape = `${M(A)}C${r1(Cc.x)} ${r1(Cc.y)} ${r1(E.x)} ${r1(E.y)} ${r1(B.x)} ${r1(B.y)}`; area(shape); stroke(shape); break; }
    case 'fib': {
      const zero = s.reverse ? a.price : b.price, one = s.reverse ? b.price : a.price;
      levelLines(A.x, B.x, v => zero + (one - zero) * v); seg(A, B, env.ink, 1, { dash: '4 4', o: 0.6 }); break;
    }
    case 'fibExt': {
      const c = D[2] ?? b, move = (b.price - a.price) * (s.reverse ? -1 : 1);
      if (D.length > 2) levelLines(Math.min(B.x, Cc.x), Math.max(B.x, Cc.x, Math.min(B.x, Cc.x) + 60), v => c.price + move * v);
      stroke(poly([A, B, Cc]), env.ink, 1, { dash: '4 4', o: 0.6 }); break;
    }
    case 'fibChannel': {
      const t = B.x === A.x ? 0 : (Cc.x - A.x) / (B.x - A.x), off = Cc.y - lerp(A.y, B.y, t);
      on.forEach((l, i) => {
        const at = (v: number) => extendSegment({ x: A.x, y: A.y + off * v }, { x: B.x, y: B.y + off * v }, s.extendL, s.extendR, reach), line = at(l.v), next = on[i + 1];
        if (next) { const q = at(next.v); area(poly([line[0], line[1], q[1], q[0]], true), next.color, s.fillOpacity, true); }
        seg(...line, l.color); if (s.labels) text(A.x + 4, A.y + off * l.v - 4, String(l.v), l.color, 11);
      });
      break;
    }
    case 'fibTime': case 'fibTrendTime': {
      const i0 = env.index(a.time), step = env.index(b.time) - i0, start = tool === 'fibTime' ? i0 : env.index((D[2] ?? b).time);
      for (const l of on) { const x = env.x(env.timeAt(start + step * l.v)); if (x < -50 || x > env.w + 50) continue; seg({ x, y: -10 }, { x, y: env.h + 10 }, l.color); if (s.labels) text(x + 4, env.h - 8, String(l.v), l.color, 11); }
      stroke(poly(tool === 'fibTime' ? [A, B] : [A, B, Cc]), env.ink, 1, { dash: '4 4', o: 0.6 }); break;
    }
    case 'fibFan': {
      const ray = (q: Px): Px => { const len = dist(A, q) || 1; return { x: A.x + ((q.x - A.x) / len) * reach, y: A.y + ((q.y - A.y) / len) * reach }; };
      let prev: Px = { x: B.x, y: A.y }, prevT: Px = { x: A.x, y: B.y };
      for (const l of on) {
        const p = { x: B.x, y: lerp(A.y, B.y, l.v) }, q = { x: lerp(A.x, B.x, l.v), y: B.y };
        area(poly([A, ray(prev), ray(p)], true), l.color, s.fillOpacity, true); area(poly([A, ray(prevT), ray(q)], true), l.color, s.fillOpacity, true);
        seg(A, ray(p), l.color); seg(A, ray(q), l.color); prev = p; prevT = q;
        if (s.labels) { text(p.x + 4, p.y, String(l.v), l.color, 10); text(q.x, q.y + (B.y > A.y ? 14 : -5), String(l.v), l.color, 10, 'middle'); }
      }
      seg(A, ray(B)); out.push({ k: 'path', d: poly([{ x: A.x, y: A.y }, { x: B.x, y: A.y }, B, { x: A.x, y: B.y }], true), c: s.color, w: 1, dash: '3 4', o: 0.5 }); break;
    }
    case 'fibCircles': {
      const r = dist(A, B);
      for (const l of [...on].reverse()) { const shape = circlePath(A, Math.max(1, r * l.v)); area(shape, l.color, s.fillOpacity, true); stroke(shape, l.color); if (s.labels) text(A.x, A.y + r * l.v - 4, String(l.v), l.color, 10, 'middle'); }
      seg(A, B, env.ink, 1, { dash: '4 4', o: 0.6 }); break;
    }
    case 'fibArcs': {
      const r = dist(A, B), up = A.y <= B.y;
      for (const l of [...on].reverse()) { const q = r * l.v, shape = `M${r1(B.x - q)} ${r1(B.y)}A${r1(q)} ${r1(q)} 0 0 ${up ? 1 : 0} ${r1(B.x + q)} ${r1(B.y)}`; area(shape, l.color, s.fillOpacity, true); stroke(shape, l.color); if (s.labels) text(B.x, B.y + (up ? -q - 4 : q + 12), String(l.v), l.color, 10, 'middle'); }
      seg(A, B, env.ink, 1, { dash: '4 4', o: 0.6 }); break;
    }
    case 'fibWedge': {
      const r = dist(A, B), a1 = Math.atan2(B.y - A.y, B.x - A.x), a2 = Math.atan2(Cc.y - A.y, Cc.x - A.x), delta = ((a2 - a1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const at = (ang: number, q: number) => ({ x: A.x + Math.cos(ang) * q, y: A.y + Math.sin(ang) * q });
      for (const l of [...on].reverse()) { const q = r * l.v, p = at(a1, q), e = at(a1 + delta, q), arc = `${M(p)}A${r1(q)} ${r1(q)} 0 0 ${delta > 0 ? 1 : 0} ${r1(e.x)} ${r1(e.y)}`; area(`${arc}L${r1(A.x)} ${r1(A.y)}Z`, l.color, s.fillOpacity, true); stroke(arc, l.color); if (s.labels) { const t = at(a1 + delta / 2, q); text(t.x, t.y - 3, String(l.v), l.color, 10, 'middle'); } }
      seg(A, at(a1, r)); seg(A, at(a1 + delta, r)); break;
    }
    case 'fibSpiral': {
      const r0 = Math.max(2, dist(A, B)), a0 = Math.atan2(B.y - A.y, B.x - A.x), g = Math.log((1 + Math.sqrt(5)) / 2) / (Math.PI / 2), list: Px[] = [];
      for (let t = -Math.PI * 5; t <= Math.PI * 4; t += 0.12) { const r = r0 * Math.exp(g * t); if (r > reach) break; const dir = s.reverse ? -1 : 1; list.push({ x: A.x + r * Math.cos(a0 + t * dir), y: A.y + r * Math.sin(a0 + t * dir) }); }
      stroke(smooth(list)); seg(A, B, s.color, 1, { dash: '4 4', o: 0.6 }); break;
    }
    case 'gannBox': {
      for (const l of on) {
        const y = lerp(A.y, B.y, l.v), x = lerp(A.x, B.x, l.v);
        area(poly([A, { x, y: A.y }, { x, y }, { x: A.x, y }], true), l.color, s.fillOpacity, true);
        seg({ x: A.x, y }, { x: B.x, y }, l.color); seg({ x, y: A.y }, { x, y: B.y }, l.color);
        if (s.labels) { text(x1 - 4, y + 4, String(l.v), l.color, 10, 'end'); text(x, y1 - 5, String(l.v), l.color, 10, 'middle'); }
      }
      break;
    }
    case 'gannSquare': case 'gannFixed': {
      const w = tool === 'gannFixed' ? (Math.max(Math.abs(B.x - A.x), Math.abs(B.y - A.y)) || 1) * (Math.sign(B.x - A.x) || 1) : B.x - A.x;
      const h = tool === 'gannFixed' ? Math.abs(w) * (Math.sign(B.y - A.y) || 1) : B.y - A.y, at = (u: number, v: number) => ({ x: A.x + w * u, y: A.y + h * v });
      const shape = poly([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], true); area(shape); stroke(shape);
      for (let i = 1; i < 5; i++) { seg(at(i / 5, 0), at(i / 5, 1), s.color, 1, { o: 0.35 }); seg(at(0, i / 5), at(1, i / 5), s.color, 1, { o: 0.35 }); }
      for (const [u, v] of [[1, 1], [1, 0.5], [0.5, 1], [1, 0.25], [0.25, 1], [1, 0.125], [0.125, 1]] as const) seg(at(0, 0), at(u, v), s.color, 1, { o: 0.8 });
      for (let i = 1; i <= 5; i++) out.push({ k: 'path', d: `${M(at(i / 5, 0))}A${r1(Math.abs(w * i) / 5)} ${r1(Math.abs(h * i) / 5)} 0 0 ${(w > 0) === (h > 0) ? 1 : 0} ${r1(at(0, i / 5).x)} ${r1(at(0, i / 5).y)}`, c: s.color, w: 1, o: 0.5 });
      break;
    }
    case 'gannFan': {
      const names: [string, number, number][] = [['1/8', 8, 1], ['1/4', 4, 1], ['1/3', 3, 1], ['1/2', 2, 1], ['1/1', 1, 1], ['2/1', 1, 2], ['3/1', 1, 3], ['4/1', 1, 4], ['8/1', 1, 8]];
      let prev: Px | null = null;
      for (const [name, kx, ky] of names) {
        const v = { x: (B.x - A.x) * kx, y: (B.y - A.y) * ky }, len = Math.hypot(v.x, v.y) || 1, q = { x: A.x + (v.x / len) * reach, y: A.y + (v.y / len) * reach };
        if (prev) area(poly([A, prev, q], true), s.fillColor, s.fillOpacity, true);
        seg(A, q, s.color, name === '1/1' ? s.width + 1 : s.width); prev = q;
        if (s.labels) { const t = kx >= ky ? { x: B.x, y: A.y + ((B.y - A.y) * ky) / kx } : { x: A.x + ((B.x - A.x) * kx) / ky, y: B.y }; text(t.x + 4, t.y - 4, name, s.color, 10); }
      }
      break;
    }
    case 'xabcd': case 'cypher': case 'abcd': case 'triPattern': case 'headShoulders': case 'threeDrives': case 'ew12345': case 'ewAbc': case 'ewAbcde': case 'ewWxy': case 'ewWxyxz': {
      const n = P.length, dotted = (i: number, j: number, ratio?: number) => {
        if (i >= n || j >= n) return; seg(P[i]!, P[j]!, s.color, 1, { dash: '3 4', o: 0.8 });
        if (s.labels && ratio !== undefined && Number.isFinite(ratio)) { const m = mid(P[i]!, P[j]!); plate(m.x, m.y, [ratio.toFixed(3)], { anchor: 'middle', v: 'middle', size: 10, bg: s.color, c: contrast(s.color), op: 0.9, r: 3 }); }
      };
      const leg = (i: number, j: number) => Math.abs((D[j]?.price ?? 0) - (D[i]?.price ?? 0)), q = (x: number, y: number) => (y ? x / y : NaN);
      if (tool === 'xabcd' || tool === 'cypher') { if (n >= 3) area(poly([P[0]!, P[1]!, P[2]!], true)); if (n >= 5) area(poly([P[2]!, P[3]!, P[4]!], true)); }
      if (tool === 'headShoulders' && n >= 7) {
        const [n1, n2] = [P[2]!, P[4]!], line = extendSegment(n1, n2, true, true, 60 + Math.abs(n2.x - n1.x) * 0.6); seg(...line, s.color, 1, { dash: '5 4' });
        area(poly([P[0]!, P[1]!, P[2]!], true)); area(poly([P[2]!, P[3]!, P[4]!], true)); area(poly([P[4]!, P[5]!, P[6]!], true));
      }
      stroke(poly(P));
      if (tool === 'xabcd') { dotted(0, 2, q(leg(1, 2), leg(0, 1))); dotted(1, 3, q(leg(2, 3), leg(1, 2))); dotted(2, 4, q(leg(3, 4), leg(2, 3))); dotted(0, 4, q(leg(1, 4), leg(0, 1))); }
      if (tool === 'cypher') { dotted(0, 2, q(leg(1, 2), leg(0, 1))); dotted(1, 3, q(leg(0, 3), leg(0, 1))); dotted(2, 4); dotted(0, 4, q(leg(3, 4), leg(0, 3))); }
      if (tool === 'abcd') { dotted(0, 2, q(leg(1, 2), leg(0, 1))); dotted(1, 3, q(leg(2, 3), leg(1, 2))); }
      if (tool === 'threeDrives') { dotted(1, 3, q(leg(2, 3), leg(1, 2))); dotted(3, 5, q(leg(4, 5), leg(3, 4))); }
      if (tool === 'triPattern' && n >= 4) {
        const [p0, p1, p2, p3] = P as [Px, Px, Px, Px], k1 = (p2.y - p0.y) / (p2.x - p0.x || 1), k2 = (p3.y - p1.y) / (p3.x - p1.x || 1);
        const ix = k1 === k2 ? NaN : (p1.y - p0.y + k1 * p0.x - k2 * p1.x) / (k1 - k2), end = Number.isFinite(ix) && ix > p3.x && ix < p3.x + env.w ? ix : p3.x + (p3.x - p0.x) * 0.4;
        const e1 = { x: end, y: p0.y + k1 * (end - p0.x) }, e2 = { x: end, y: p1.y + k2 * (end - p1.x) };
        area(poly([p0, p2, e1, e2, p3, p1], true)); seg(p0, e1); seg(p1, e2);
      }
      if (s.labels) (letters[tool] ?? []).forEach((t, i) => {
        const p = P[i]; if (!p || !t) return; const near = P[i - 1] ?? P[i + 1]!, above = !near || p.y <= near.y;
        text(p.x, p.y + (above ? -9 : 18), t, s.color, 13, 'middle', true);
      });
      break;
    }
    case 'cycleLines': {
      const i0 = env.index(a.time), step = Math.abs(env.index(b.time) - i0) || 1, dir = b.time >= a.time ? 1 : -1;
      for (let i = 0; i < 200; i++) { const x = env.x(env.timeAt(i0 + step * i * dir)); if (dir > 0 ? x > env.w + 5 : x < -5) break; if (x > -5 && x < env.w + 5) seg({ x, y: -10 }, { x, y: env.h + 10 }); }
      break;
    }
    case 'timeCycles': {
      const w = Math.max(4, Math.abs(B.x - A.x)), y = Math.max(A.y, B.y); let x = Math.min(A.x, B.x); const first = x;
      while (x > -w && first - x < reach) x -= w; for (let i = 0; i < 400 && x < env.w + w; i++, x += w) { const shape = `M${r1(x)} ${r1(y)}A${r1(w / 2)} ${r1(w / 2)} 0 0 1 ${r1(x + w)} ${r1(y)}`; area(shape, s.fillColor, s.fillOpacity, true); stroke(shape); }
      break;
    }
    case 'sineLine': {
      const w = Math.max(3, Math.abs(B.x - A.x)), amp = (B.y - A.y) / 2, my = A.y + amp, list: Px[] = [];
      for (let x = -4; x <= env.w + 4; x += Math.max(2, Math.min(8, w / 12))) list.push({ x, y: my - amp * Math.cos((Math.PI * (x - A.x)) / w) }); stroke(smooth(list)); break;
    }
    case 'long': case 'short': {
      const [entry, target, stop] = D as [Pt, Pt, Pt]; if (!stop) break;
      const l = A.x, r = env.x(target.time), ye = A.y, yt = env.y(target.price), ys = env.y(stop.price), box2 = (y: number) => poly([{ x: l, y: ye }, { x: r, y: ye }, { x: r, y }, { x: l, y }], true);
      out.push({ k: 'path', d: box2(yt), f: env.up, fo: s.fillOpacity }); out.push({ k: 'path', d: box2(ys), f: env.down, fo: s.fillOpacity });
      const w = 1; seg({ x: l, y: yt }, { x: r, y: yt }, env.up, w); seg({ x: l, y: ys }, { x: r, y: ys }, env.down, w); seg({ x: l, y: ye }, { x: r, y: ye }, env.ink, w);
      if (s.labels) {
        const cx = (l + r) / 2, win = Math.abs(target.price - entry.price), loss = Math.abs(entry.price - stop.price), up = yt < ye, money = (s.account * s.risk) / 100, rr = loss ? win / loss : 0;
        const sized = s.account !== 10000 || s.risk !== 1; // Money and size mean something only for the user's own account settings.
        plate(cx, yt + (up ? -4 : 4), [`${env.words.target}: ${price(target.price)} (${pct((win / entry.price) * 100).slice(1)})${sized ? ` · ${(money * rr).toFixed(0)}` : ''}`], { anchor: 'middle', v: up ? 'bottom' : 'top', bg: env.up, c: contrast(env.up), op: 1 });
        plate(cx, ys + (up ? 4 : -4), [`${env.words.stop}: ${price(stop.price)} (${pct((loss / entry.price) * 100).slice(1)})${sized ? ` · ${money.toFixed(0)}` : ''}`], { anchor: 'middle', v: up ? 'top' : 'bottom', bg: env.down, c: contrast(env.down), op: 1 });
        const qty = positionSize(s, entry.price, stop.price);
        plate(cx, ye, [`${env.words.rr}: ${rr.toFixed(2)}${sized ? ` · ${env.words.qty}: ${qty >= 100 ? qty.toFixed(0) : qty.toFixed(2)}` : ''}`], { anchor: 'middle', v: 'middle', op: 0.95 });
      }
      break;
    }
    case 'forecast': {
      const c = { x: A.x, y: B.y }, shape = `${M(A)}Q${r1(c.x)} ${r1(c.y)} ${r1(B.x)} ${r1(B.y)}`; stroke(shape); stroke(arrowHead(c.x === B.x ? A : c, B, 10), s.color, s.width, { dash: undefined });
      if (s.labels) { plate(A.x, A.y + 8, [price(a.price), env.clock(a.time)], { anchor: 'middle', bg: s.color, c: contrast(s.color), op: 1 }); const up = B.y <= A.y; plate(B.x, B.y + (up ? -8 : 8), [`${price(b.price)} (${pct(((b.price - a.price) / a.price) * 100)})`, `${span(b.time - a.time)} · ${env.clock(b.time)}`], { anchor: 'middle', v: up ? 'bottom' : 'top', bg: b.price >= a.price ? env.up : env.down, c: '#141312', op: 1 }); }
      break;
    }
    case 'barsPattern': {
      const from = Math.min(a.time, b.time), to = Math.max(a.time, b.time), src = env.bars.filter(v => v.time >= from && v.time <= to).slice(-600), at = D[2];
      if (!src.length || !at) { stroke(poly([{ x: A.x, y: 0 }, { x: A.x, y: env.h }]) + poly([{ x: B.x, y: 0 }, { x: B.x, y: env.h }]), s.color, 1, { dash: '4 4' }); break; }
      const i0 = env.index(at.time), shift = at.price - src[0]!.open; let path = '';
      src.forEach((v, i) => { const x = env.x(env.timeAt(i0 + i)), y = (p: number) => env.y(p + shift), tick = 3; path += `M${r1(x)} ${r1(y(v.high))}V${r1(y(v.low))}M${r1(x - tick)} ${r1(y(v.open))}H${r1(x)}M${r1(x)} ${r1(y(v.close))}H${r1(x + tick)}`; });
      stroke(path); break;
    }
    case 'ghost': {
      if (P.length < 2) break; let seed = Math.round(a.time) % 2147483647 || 1; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5);
      const recent = env.bars.slice(-60), range = recent.length ? recent.reduce((z, v) => z + v.high - v.low, 0) / recent.length : 0; let prev = a.price, upPath = '', downPath = '';
      for (let k = 1; k < D.length; k++) { const p = D[k - 1]!, q = D[k]!, i0 = env.index(p.time), n = Math.max(1, Math.min(400, Math.round(env.index(q.time) - i0)));
        for (let i = 1; i <= n; i++) { const close = i === n ? q.price : lerp(p.price, q.price, i / n) + rnd() * range * 0.7, open = prev, hi = Math.max(open, close) + Math.abs(rnd()) * range * 0.5, lo = Math.min(open, close) - Math.abs(rnd()) * range * 0.5, x = env.x(env.timeAt(i0 + i)), bw = Math.max(1, Math.min(9, Math.abs(env.x(env.timeAt(i0 + i + 1)) - x) * 0.32)), top = env.y(Math.max(open, close)), bottom = Math.max(top + 1, env.y(Math.min(open, close)));
          const one = `M${r1(x)} ${r1(env.y(hi))}V${r1(top)}M${r1(x)} ${r1(bottom)}V${r1(env.y(lo))}M${r1(x - bw)} ${r1(top)}H${r1(x + bw)}V${r1(bottom)}H${r1(x - bw)}Z`; if (close >= open) upPath += one; else downPath += one; prev = close; } }
      if (upPath) out.push({ k: 'path', d: upPath, c: s.color, w: 1, f: s.color, fo: 0.15 }); if (downPath) out.push({ k: 'path', d: downPath, c: s.color, w: 1, f: s.color, fo: 0.6 });
      stroke(poly(P), s.color, 1, { dash: '3 5', o: 0.5 }); break;
    }
    case 'sector': {
      const r = dist(A, B), a1 = Math.atan2(B.y - A.y, B.x - A.x), a2 = Math.atan2(Cc.y - A.y, Cc.x - A.x), delta = ((a2 - a1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI, e = { x: A.x + Math.cos(a2) * r, y: A.y + Math.sin(a2) * r };
      const shape = `${M(A)}${L(B)}A${r1(r)} ${r1(r)} 0 0 ${delta > 0 ? 1 : 0} ${r1(e.x)} ${r1(e.y)}Z`; area(shape); stroke(shape);
      if (s.labels) { const m = a1 + delta / 2, p = { x: A.x + Math.cos(m) * r * 0.6, y: A.y + Math.sin(m) * r * 0.6 }; text(p.x, p.y, pct(((b.price - a.price) / a.price) * 100), s.color, 13, 'middle', true); }
      break;
    }
    case 'avwap': {
      const list = env.bars.filter(v => v.time >= a.time); if (list.length < 2) { stroke(circlePath(A, 5)); break; }
      let pv = 0, vol = 0, pv2 = 0; const lines: Px[][] = [[], [], []], every = Math.max(1, Math.floor(list.length / 1500));
      list.forEach((v, i) => { const t = (v.high + v.low + v.close) / 3, q = v.volume || 1; pv += t * q; pv2 += t * t * q; vol += q; if (i % every && i !== list.length - 1) return; const m = pv / vol, sd = Math.sqrt(Math.max(0, pv2 / vol - m * m)), x = env.x(v.time); [0, s.deviation, -s.deviation].forEach((k, j) => lines[j]!.push({ x, y: env.y(m + sd * k) })); });
      if (s.fill && s.deviation > 0) { area(poly([...lines[1]!, ...[...lines[2]!].reverse()], true)); stroke(poly(lines[1]!), s.color, 1, { o: 0.6 }); stroke(poly(lines[2]!), s.color, 1, { o: 0.6 }); }
      stroke(poly(lines[0]!)); out.push({ k: 'path', d: circlePath({ x: A.x, y: lines[0]![0]!.y }, 4), f: s.color, fo: 1 }); break;
    }
    case 'vpRange': case 'vpAnchored': {
      const from = tool === 'vpRange' ? Math.min(a.time, b.time) : a.time, to = tool === 'vpRange' ? Math.max(a.time, b.time) : Infinity, list = env.bars.filter(v => v.time >= from && v.time <= to), v = volumeProfile(list, s.rows);
      const l = env.x(from), r = tool === 'vpRange' ? env.x(to) : env.x(list[list.length - 1]?.time ?? from); if (!v) { stroke(poly([A, B])); break; }
      const width = Math.max(30, r - l), full = tool === 'vpRange' ? width * 0.7 : Math.min(260, Math.max(80, width * 0.45)), top = env.y(v.lo + v.step * s.rows), bottom = env.y(v.lo);
      out.push({ k: 'path', d: poly([{ x: l, y: top }, { x: r, y: top }, { x: r, y: bottom }, { x: l, y: bottom }], true), f: s.fillColor, fo: 0.05, c: s.fillColor, w: 1, o: 0.35 });
      const bar = (x: number, w: number, i: number) => { const yt = env.y(v.lo + v.step * (i + 1)), yb = env.y(v.lo + v.step * i); return `M${r1(x)} ${r1(yt + 0.5)}h${r1(w)}V${r1(Math.max(yt + 1, yb - 0.5))}h${r1(-w)}Z`; };
      const parts = { upIn: '', upOut: '', downIn: '', downOut: '' };
      v.total.forEach((_, i) => { const inside = i >= v.val && i <= v.vah, wu = (v.up[i]! / v.max) * full, wd = (v.down[i]! / v.max) * full; parts[inside ? 'upIn' : 'upOut'] += bar(l, wu, i); parts[inside ? 'downIn' : 'downOut'] += bar(l + wu, wd, i); });
      const o = s.fill ? s.fillOpacity : 0.25;
      out.push({ k: 'path', d: parts.upIn, f: s.fillColor, fo: Math.min(1, o + 0.3), ghost: true }, { k: 'path', d: parts.upOut, f: s.fillColor, fo: o * 0.7, ghost: true }, { k: 'path', d: parts.downIn, f: s.color, fo: Math.min(1, o + 0.3), ghost: true }, { k: 'path', d: parts.downOut, f: s.color, fo: o * 0.7, ghost: true });
      const poc = v.lo + v.step * (v.poc + 0.5), y = env.y(poc); seg({ x: l, y }, { x: r, y }, env.down, s.width + 1);
      if (s.labels) { text(r + 4, y + 4, `POC ${price(poc)}`, env.down, 10); text(r + 4, env.y(v.lo + v.step * (v.vah + 1)) + 4, 'VAH', s.color, 10); text(r + 4, env.y(v.lo + v.step * v.val) + 4, 'VAL', s.color, 10); }
      break;
    }
    case 'priceRange': case 'dateRange': case 'datePriceRange': {
      const l = s.extendL ? -10 : x1, r = s.extendR ? env.w + 10 : x2, shape = poly([{ x: l, y: y1 }, { x: r, y: y1 }, { x: r, y: y2 }, { x: l, y: y2 }], true), c = mid(A, B), up = b.price >= a.price;
      area(shape); if (tool !== 'dateRange') { seg({ x: l, y: A.y }, { x: r, y: A.y }); seg({ x: l, y: B.y }, { x: r, y: B.y }); seg({ x: c.x, y: A.y }, { x: c.x, y: B.y }); stroke(arrowHead({ x: c.x, y: A.y }, { x: c.x, y: B.y }, 9)); }
      if (tool !== 'priceRange') { seg({ x: A.x, y: y1 }, { x: A.x, y: y2 }); seg({ x: B.x, y: y1 }, { x: B.x, y: y2 }); seg({ x: A.x, y: c.y }, { x: B.x, y: c.y }); stroke(arrowHead({ x: A.x, y: c.y }, { x: B.x, y: c.y }, 9)); }
      const inside = env.bars.filter(v => v.time >= Math.min(a.time, b.time) && v.time <= Math.max(a.time, b.time)).reduce((z, v) => z + v.volume, 0);
      const lines = [...(tool !== 'dateRange' ? [`${price(b.price - a.price)} (${pct(((b.price - a.price) / a.price) * 100)})`] : []), ...(tool !== 'priceRange' ? [`${Math.round(env.index(b.time) - env.index(a.time))} ${env.words.bars}, ${span(b.time - a.time)}`, `Vol ${inside >= 1000 ? `${(inside / 1000).toFixed(1)}K` : Math.round(inside)}`] : [])];
      plate(c.x, up ? y1 - 6 : y2 + 6, lines, { anchor: 'middle', v: up ? 'bottom' : 'top', bg: s.color, c: contrast(s.color), op: 1 }); break;
    }
    case 'text': (s.text || '…').split('\n').slice(0, 30).forEach((t, i) => text(A.x, A.y + i * s.fontSize * 1.3, t, s.color, s.fontSize, 'start', s.bold)); break;
    case 'emoji': out.push({ k: 'text', x: r1(A.x), y: r1(A.y + s.fontSize / 3), t: s.text || '🔥', c: env.ink, size: s.fontSize, anchor: 'middle' }); break;
    case 'note': case 'comment': case 'signpost': case 'priceLabel': {
      const lines = tool === 'priceLabel' ? [price(a.price), ...(s.text ? s.text.split('\n') : [])] : (s.text || '…').split('\n').slice(0, 20), gap = tool === 'signpost' ? 34 : 10;
      if (tool === 'signpost') { seg({ x: A.x, y: A.y }, { x: A.x, y: A.y - gap }, s.fillColor, 2); out.push({ k: 'path', d: circlePath(A, 3.5), f: s.fillColor, fo: 1 }); }
      const box3 = plate(tool === 'signpost' ? A.x : A.x - 10, A.y - gap, lines, { bg: s.fillColor, c: s.color, op: s.fillOpacity, size: s.fontSize, v: 'bottom', anchor: tool === 'signpost' ? 'middle' : 'start', bold: s.bold, r: tool === 'comment' ? s.fontSize * 0.8 : 5 });
      if (tool !== 'signpost') out.push({ k: 'path', d: poly([{ x: box3.left + 6, y: A.y - gap - 0.5 }, A, { x: box3.left + 20, y: A.y - gap - 0.5 }], true), f: s.fillColor, fo: s.fillOpacity });
      break;
    }
    case 'pin': {
      out.push({ k: 'path', d: `${M(A)}c-3 -8 -10 -12 -10 -20a10 10 0 1 1 20 0c0 8 -7 12 -10 20Z`, f: s.fillColor, fo: 1 }, { k: 'path', d: circlePath({ x: A.x, y: A.y - 20 }, 4), f: s.color, fo: 1 });
      if (s.text) plate(A.x, A.y - 38, s.text.split('\n').slice(0, 20), { anchor: 'middle', v: 'bottom', size: s.fontSize, bold: s.bold }); break;
    }
    case 'priceNote': case 'callout': {
      seg(A, B, s.fillColor); out.push({ k: 'path', d: circlePath(A, 4), f: s.fillColor, fo: 1 });
      const lines = [...(tool === 'priceNote' ? [price(a.price)] : []), ...(s.text ? s.text.split('\n').slice(0, 20) : tool === 'callout' ? ['…'] : [])];
      plate(B.x, B.y, lines, { bg: s.fillColor, c: s.color, op: s.fillOpacity, size: s.fontSize, bold: s.bold, anchor: 'middle', v: 'middle' }); break;
    }
    case 'table': {
      const cells = (s.text || 'A | B\n1 | 2').split('\n').slice(0, 30).map(row => row.split('|').slice(0, 10).map(c => c.trim())), cols = Math.max(...cells.map(c => c.length)), rh = s.fontSize * 1.9;
      const widths = Array.from({ length: cols }, (_, i) => Math.max(36, ...cells.map(row => textWidth(row[i] ?? '', s.fontSize, true) + 16))), W = widths.reduce((p, q) => p + q, 0), H = rh * cells.length;
      if (s.fill) out.push({ k: 'path', d: roundRect(A.x, A.y, W, H, 5), f: s.fillColor, fo: s.fillOpacity });
      let grid = roundRect(A.x, A.y, W, H, 5), x = A.x; for (let i = 0; i < cols - 1; i++) { x += widths[i]!; grid += `M${r1(x)} ${r1(A.y)}v${r1(H)}`; } for (let i = 1; i < cells.length; i++) grid += `M${r1(A.x)} ${r1(A.y + rh * i)}h${r1(W)}`;
      stroke(grid); cells.forEach((row, i) => { let cx = A.x; row.forEach((c, j) => { text(cx + 8, A.y + rh * i + rh * 0.67, c, env.ink, s.fontSize, 'start', i === 0, false); cx += widths[j]!; }); }); break;
    }
    case 'flag': out.push({ k: 'path', d: `${M(A)}v-26`, c: s.color, w: 2 }, { k: 'path', d: `M${r1(A.x)} ${r1(A.y - 26)}h18l-5 6l5 6h-18Z`, f: s.fillColor, fo: s.fillOpacity }); break;
    case 'image': if (s.image) out.push({ k: 'image', x: x1, y: y1, w: Math.max(4, x2 - x1), h: Math.max(4, y2 - y1), href: s.image }); break;
    default: break;
  }
  return out;
}
export function roundRect(x: number, y: number, w: number, h: number, r: number) {
  const q = Math.min(r, w / 2, h / 2);
  return `M${r1(x + q)} ${r1(y)}h${r1(w - 2 * q)}a${q} ${q} 0 0 1 ${q} ${q}v${r1(h - 2 * q)}a${q} ${q} 0 0 1 ${-q} ${q}h${r1(-(w - 2 * q))}a${q} ${q} 0 0 1 ${-q} ${-q}v${r1(-(h - 2 * q))}a${q} ${q} 0 0 1 ${q} ${-q}Z`;
}
export function contrast(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return '#141312';
  const n = parseInt(color.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 140 ? '#141312' : '#ffffff';
}
