/**
 * Fahi Motion — deterministic canvas renderer (Apache-2.0).
 *
 * renderMotionFrame(ctx, spec, t) draws exactly one frame for time t.
 * Same function drives the live preview and the export, so what you see
 * is what you get. Pure Canvas 2D: runs on any phone/laptop browser.
 */

import type { MotionTheme, NormalizedScene, NormalizedSpec } from './spec';
import { MOTION_SIZES } from './spec';

export interface RenderOptions {
  fontFamily: string;
  images?: Map<string, CanvasImageSource>;
}

type Ctx = CanvasRenderingContext2D;

/* ---------------- math + easing ---------------- */
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const prog = (t: number, start: number, dur: number) => clamp01((t - start) / Math.max(0.0001, dur));
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const hasBangla = (s: string) => /[ঀ-৿]/.test(s);
const toBnDigits = (s: string) => s.replace(/[0-9]/g, d => BN_DIGITS[Number(d)]);

function hexA(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  let h = m[1];
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* ---------------- drawing helpers ---------------- */
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function setFont(ctx: Ctx, weight: number, size: number, family: string) {
  ctx.font = `${weight} ${Math.round(size)}px ${family}`;
}

function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const words = text.split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width <= maxW || !cur) cur = test;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** largest font size (<= start) at which text fits in maxLines */
function fitSize(ctx: Ctx, text: string, family: string, weight: number, start: number, min: number, maxW: number, maxLines: number) {
  let size = start;
  while (size > min) {
    setFont(ctx, weight, size, family);
    if (wrap(ctx, text, maxW).length <= maxLines) break;
    size -= 4;
  }
  return size;
}

function drawLines(ctx: Ctx, lines: string[], cx: number, y: number, lh: number) {
  lines.forEach((l, i) => ctx.fillText(l, cx, y + i * lh));
}

/* ---------------- background (shared by every scene) ---------------- */
function seeded(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function drawBackground(ctx: Ctx, W: number, H: number, th: MotionTheme, T: number, u: number) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.bg);
  g.addColorStop(1, th.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // two slow-moving glows
  const glow = (cx: number, cy: number, r: number, c: string) => {
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, hexA(c, 0.35));
    rg.addColorStop(1, hexA(c, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  };
  glow(W * (0.25 + 0.12 * Math.sin(T * 0.35)), H * (0.22 + 0.06 * Math.cos(T * 0.27)), Math.max(W, H) * 0.55, th.accent);
  glow(W * (0.8 + 0.1 * Math.cos(T * 0.3)), H * (0.82 + 0.05 * Math.sin(T * 0.4)), Math.max(W, H) * 0.5, th.accent2);

  // perspective-free grid, drifting
  ctx.save();
  ctx.strokeStyle = hexA(th.text, 0.045);
  ctx.lineWidth = 1.5 * u;
  const step = 90 * u;
  const off = (T * 18 * u) % step;
  ctx.beginPath();
  for (let x = -step + off; x < W + step; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = -step + off; y < H + step; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
  ctx.restore();

  // particles rising
  for (let i = 0; i < 34; i++) {
    const sx = seeded(i) * W;
    const speed = (20 + seeded(i + 99) * 50) * u;
    const y = H - (((seeded(i + 7) * H + T * speed) % (H + 40 * u)) - 20 * u);
    const r = (1.5 + seeded(i + 3) * 3.5) * u;
    ctx.fillStyle = hexA(i % 3 === 0 ? th.accent2 : th.accent, 0.25 + 0.35 * seeded(i + 11));
    ctx.beginPath();
    ctx.arc(sx + Math.sin(T * 0.8 + i) * 12 * u, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------------- scenes ---------------- */
interface SceneCtx {
  ctx: Ctx;
  W: number;
  H: number;
  u: number;
  th: MotionTheme;
  f: string;
  t: number; // local time
  d: number; // duration
  portrait: boolean;
  images?: Map<string, CanvasImageSource>;
}

function sceneHook(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t } = s;
  const maxW = W - 160 * u;
  // kicker pill
  if (p.kicker) {
    const k = easeOutBack(prog(t, 0, 0.45));
    setFont(ctx, 700, 44 * u, f);
    const kw = ctx.measureText(p.kicker).width + 64 * u;
    const ky = H * (s.portrait ? 0.3 : 0.2);
    ctx.save();
    ctx.globalAlpha *= clamp01(k);
    ctx.translate(W / 2, ky);
    ctx.scale(k, k);
    rr(ctx, -kw / 2, -42 * u, kw, 84 * u, 42 * u);
    ctx.fillStyle = hexA(th.accent, 0.16);
    ctx.fill();
    ctx.strokeStyle = hexA(th.accent, 0.7);
    ctx.lineWidth = 3 * u;
    ctx.stroke();
    ctx.fillStyle = th.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.kicker, 0, 2 * u);
    ctx.restore();
  }

  const size = fitSize(ctx, p.text, f, 800, (s.portrait ? 118 : 104) * u, 54 * u, maxW, 4);
  setFont(ctx, 800, size, f);
  const lines = wrap(ctx, p.text, maxW);
  const lh = size * 1.28;
  const top = H / 2 - ((lines.length - 1) * lh) / 2 + (p.kicker ? 40 * u : 0);
  const space = ctx.measureText(' ').width;
  let wi = 0;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  lines.forEach((line, li) => {
    const words = line.split(' ');
    const widths = words.map(w => ctx.measureText(w).width);
    const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
    let x = W / 2 - total / 2;
    const y = top + li * lh;
    words.forEach((w, i) => {
      const a = prog(t, 0.25 + wi * 0.13, 0.42);
      const e = easeOutBack(a);
      const isHi = !!p.highlight && w.replace(/[।,.!?]/g, '').includes(p.highlight);
      ctx.save();
      ctx.globalAlpha *= clamp01(a * 1.4);
      ctx.translate(x + widths[i] / 2, y + (1 - e) * 50 * u);
      ctx.scale(0.7 + 0.3 * e, 0.7 + 0.3 * e);
      if (isHi) {
        ctx.shadowColor = th.accent;
        ctx.shadowBlur = 30 * u;
        const g = ctx.createLinearGradient(-widths[i] / 2, 0, widths[i] / 2, 0);
        g.addColorStop(0, th.accent);
        g.addColorStop(1, th.accent2);
        ctx.fillStyle = g;
      } else ctx.fillStyle = th.text;
      ctx.fillText(w, -widths[i] / 2, 0);
      ctx.restore();
      if (isHi) {
        // underline sweep
        const sw = easeInOutCubic(prog(t, 0.6 + wi * 0.13, 0.5));
        ctx.fillStyle = th.accent;
        rr(ctx, x, y + size * 0.55, widths[i] * sw, 8 * u, 4 * u);
        ctx.fill();
      }
      x += widths[i] + space;
      wi++;
    });
  });
}

function sceneStat(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t } = s;
  const bn = hasBangla(p.label + p.sub + p.prefix + p.suffix);
  const v = p.value * easeOutExpo(prog(t, 0.2, 1.5));
  const isInt = Number.isInteger(p.value);
  let num = isInt ? Math.round(v).toLocaleString('en-US') : v.toFixed(1);
  if (bn) num = toBnDigits(num);
  const text = bn ? toBnDigits(`${p.prefix}${num}${p.suffix}`) : `${p.prefix}${num}${p.suffix}`;
  const cy = H * (s.portrait ? 0.43 : 0.42);
  const R = Math.min(W, H) * 0.34;

  // ring
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 16 * u;
  ctx.strokeStyle = hexA(th.text, 0.08);
  ctx.beginPath();
  ctx.arc(W / 2, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  const sweep = easeInOutCubic(prog(t, 0.1, 1.6));
  const rg = ctx.createLinearGradient(W / 2 - R, cy, W / 2 + R, cy);
  rg.addColorStop(0, th.accent);
  rg.addColorStop(1, th.accent2);
  ctx.strokeStyle = rg;
  ctx.shadowColor = th.accent;
  ctx.shadowBlur = 24 * u;
  ctx.beginPath();
  ctx.arc(W / 2, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sweep);
  ctx.stroke();
  ctx.restore();

  const size = fitSize(ctx, text, f, 800, 230 * u, 80 * u, R * 1.75, 1);
  setFont(ctx, 800, size, f);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const g = ctx.createLinearGradient(0, cy - size / 2, 0, cy + size / 2);
  g.addColorStop(0, th.text);
  g.addColorStop(1, th.accent);
  ctx.fillStyle = g;
  ctx.fillText(text, W / 2, cy);

  const a = easeOutCubic(prog(t, 0.6, 0.5));
  ctx.globalAlpha *= a;
  setFont(ctx, 700, 62 * u, f);
  ctx.fillStyle = th.text;
  const ll = wrap(ctx, p.label, W - 200 * u);
  drawLines(ctx, ll, W / 2, cy + R + 100 * u + (1 - a) * 30 * u, 78 * u);
  if (p.sub) {
    setFont(ctx, 500, 42 * u, f);
    ctx.fillStyle = th.muted;
    ctx.fillText(p.sub, W / 2, cy + R + 110 * u + ll.length * 78 * u + (1 - a) * 30 * u);
  }
}

function drawTitle(s: SceneCtx, title: string, y: number) {
  const { ctx, W, u, th, f, t } = s;
  if (!title) return y;
  const a = easeOutCubic(prog(t, 0, 0.5));
  const size = fitSize(ctx, title, f, 800, 76 * u, 44 * u, W - 160 * u, 2);
  setFont(ctx, 800, size, f);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.fillStyle = th.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, title, W - 160 * u);
  drawLines(ctx, lines, W / 2, y + (1 - a) * 30 * u, size * 1.25);
  // accent bar
  ctx.fillStyle = th.accent;
  const bw = 120 * u * easeInOutCubic(prog(t, 0.2, 0.5));
  rr(ctx, W / 2 - bw / 2, y + lines.length * size * 1.25 - size * 0.2, bw, 8 * u, 4 * u);
  ctx.fill();
  ctx.restore();
  return y + lines.length * size * 1.25 + 60 * u;
}

function sceneBullets(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t, d } = s;
  const items: string[] = p.items;
  const cardW = W - 160 * u;
  setFont(ctx, 600, 54 * u, f);
  const wrapped = items.map(it => wrap(ctx, it, cardW - 170 * u));
  const heights = wrapped.map(l => Math.max(140 * u, l.length * 64 * u + 70 * u));
  const gap = 34 * u;
  const blockH = heights.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let y = drawTitle(s, p.title, H * (s.portrait ? 0.2 : 0.14));
  y = Math.max(y, H / 2 - blockH / 2 + (p.title ? 60 * u : 0));
  const per = Math.min(0.55, (d - 1.2) / Math.max(1, items.length));
  items.forEach((_, i) => {
    const a = easeOutCubic(prog(t, 0.45 + i * per, 0.45));
    const x = 80 * u + (1 - a) * W * 0.4;
    ctx.save();
    ctx.globalAlpha *= a;
    rr(ctx, x, y, cardW, heights[i], 32 * u);
    ctx.fillStyle = th.card;
    ctx.fill();
    ctx.strokeStyle = hexA(th.accent, 0.35);
    ctx.lineWidth = 2.5 * u;
    ctx.stroke();
    // check badge
    const bx = x + 74 * u;
    const by = y + heights[i] / 2;
    ctx.fillStyle = th.accent;
    ctx.beginPath();
    ctx.arc(bx, by, 34 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = th.bg;
    ctx.lineWidth = 8 * u;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const c = easeOutCubic(prog(t, 0.65 + i * per, 0.3));
    ctx.beginPath();
    ctx.moveTo(bx - 14 * u, by);
    ctx.lineTo(bx - 14 * u + 10 * u * Math.min(1, c * 2), by + 10 * u * Math.min(1, c * 2));
    if (c > 0.5) ctx.lineTo(bx - 4 * u + 20 * u * (c - 0.5) * 2, by + 10 * u - 22 * u * (c - 0.5) * 2);
    ctx.stroke();
    setFont(ctx, 600, 54 * u, f);
    ctx.fillStyle = th.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lines = wrapped[i];
    lines.forEach((l, li) => ctx.fillText(l, x + 135 * u, by - ((lines.length - 1) * 64 * u) / 2 + li * 64 * u));
    ctx.restore();
    y += heights[i] + gap;
  });
}

function sceneChat(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t, d } = s;
  const pw = Math.min(W - 120 * u, 900 * u);
  const px = (W - pw) / 2;
  const FS = (s.portrait ? 50 : 44) * u;
  const LH = FS * 1.36;
  const msgs0: { from: string; text: string }[] = p.messages;
  setFont(ctx, 500, FS, f);
  const estH = msgs0.reduce((acc, m) => acc + wrap(ctx, m.text, pw * 0.72 - 64 * u).length * LH + 50 * u + 30 * u, 0);
  const ph = Math.min(H * (s.portrait ? 0.74 : 0.86), Math.max(H * 0.42, 260 * u + estH));
  const py = (H - ph) / 2;
  const enter = easeOutCubic(prog(t, 0, 0.5));
  ctx.save();
  ctx.globalAlpha *= enter;
  ctx.translate(0, (1 - enter) * 80 * u);
  rr(ctx, px, py, pw, ph, 48 * u);
  ctx.fillStyle = th.card;
  ctx.fill();
  ctx.strokeStyle = hexA(th.text, 0.12);
  ctx.lineWidth = 3 * u;
  ctx.stroke();
  // header
  ctx.fillStyle = th.accent;
  ctx.beginPath();
  ctx.arc(px + 80 * u, py + 80 * u, 40 * u, 0, Math.PI * 2);
  ctx.fill();
  setFont(ctx, 800, 40 * u, f);
  ctx.fillStyle = th.bg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((p.title || 'A').slice(0, 1), px + 80 * u, py + 82 * u);
  ctx.textAlign = 'left';
  ctx.fillStyle = th.text;
  setFont(ctx, 700, 42 * u, f);
  ctx.fillText(p.title || 'Agent', px + 140 * u, py + 64 * u);
  setFont(ctx, 500, 30 * u, f);
  ctx.fillStyle = '#22c55e';
  ctx.fillText('● online', px + 140 * u, py + 106 * u);
  ctx.fillStyle = hexA(th.text, 0.1);
  ctx.fillRect(px, py + 150 * u, pw, 2 * u);

  const msgs: { from: string; text: string }[] = p.messages;
  const per = (d - 1.0) / Math.max(1, msgs.length);
  const maxBW = pw * 0.72;
  let y = py + 190 * u;
  setFont(ctx, 500, FS, f);
  const layouts = msgs.map(m => {
    const lines = wrap(ctx, m.text, maxBW - 64 * u);
    const bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 64 * u;
    return { lines, bw, bh: lines.length * LH + 50 * u };
  });
  // if the conversation overflows the panel, scroll up smoothly
  const totalH = layouts.reduce((a, l) => a + l.bh + 30 * u, 0);
  const avail = ph - 230 * u;
  if (totalH > avail) y -= (totalH - avail) * easeInOutCubic(prog(t, d * 0.5, d * 0.4));
  ctx.save();
  rr(ctx, px, py + 152 * u, pw, ph - 152 * u, 48 * u);
  ctx.clip();
  msgs.forEach((m, i) => {
    const start = 0.5 + i * per;
    const isAgent = m.from === 'agent';
    const typingEnd = isAgent ? start + Math.min(0.7, per * 0.45) : start;
    const L = layouts[i];
    if (t < start) return;
    const x = isAgent ? px + pw - 40 * u - L.bw : px + 40 * u;
    if (t < typingEnd) {
      // typing dots
      rr(ctx, x + L.bw - 150 * u, y, 150 * u, 80 * u, 40 * u);
      ctx.fillStyle = hexA(th.accent, 0.25);
      ctx.fill();
      for (let k = 0; k < 3; k++) {
        const bounce = Math.sin(t * 10 - k * 0.8) * 6 * u;
        ctx.fillStyle = th.text;
        ctx.beginPath();
        ctx.arc(x + L.bw - 110 * u + k * 34 * u, y + 40 * u - Math.max(0, bounce), 8 * u, 0, Math.PI * 2);
        ctx.fill();
      }
      y += 80 * u + 30 * u;
      return;
    }
    const a = easeOutBack(prog(t, typingEnd, 0.35));
    ctx.save();
    ctx.globalAlpha *= clamp01(a);
    ctx.translate(isAgent ? x + L.bw : x, y + L.bh);
    ctx.scale(0.8 + 0.2 * a, 0.8 + 0.2 * a);
    ctx.translate(isAgent ? -L.bw : 0, -L.bh);
    rr(ctx, 0, 0, L.bw, L.bh, 34 * u);
    if (isAgent) {
      const g = ctx.createLinearGradient(0, 0, L.bw, L.bh);
      g.addColorStop(0, th.accent);
      g.addColorStop(1, th.accent2);
      ctx.fillStyle = g;
    } else ctx.fillStyle = hexA(th.text, 0.12);
    ctx.fill();
    ctx.fillStyle = isAgent ? '#ffffff' : th.text;
    setFont(ctx, 500, FS, f);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    L.lines.forEach((l, li) => ctx.fillText(l, 32 * u, 25 * u + li * LH));
    ctx.restore();
    y += L.bh + 30 * u;
  });
  ctx.restore();
  ctx.restore();
}

function sceneCompare(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t } = s;
  let top = drawTitle(s, p.title, H * (s.portrait ? 0.12 : 0.1));
  if (!p.title) top = H * 0.12;
  const gap = 90 * u;
  const portrait = s.portrait;
  const cw = portrait ? W - 160 * u : (W - 160 * u - gap) / 2;
  const PF = 50 * u;
  const PL = PF * 1.3;
  setFont(ctx, 500, PF, f);
  const need = (side: any) => 160 * u + side.points.reduce((a: number, pt: string) => a + wrap(ctx, pt, cw - 150 * u).length * PL + 34 * u, 0) + 30 * u;
  const availCh = portrait ? (H - top - 200 * u - gap) / 2 : H - top - 200 * u;
  const ch = Math.min(availCh, Math.max(320 * u, need(p.left), need(p.right)));
  top = portrait ? Math.max(top, (H - (ch * 2 + gap)) / 2 + 40 * u) : Math.max(top, (H - ch) / 2 + 40 * u);
  const card = (side: any, x: number, y: number, win: boolean, start: number) => {
    const a = easeOutCubic(prog(t, start, 0.5));
    ctx.save();
    ctx.globalAlpha *= a;
    const sc = win ? 1 + 0.03 * easeOutBack(prog(t, start + 0.6, 0.4)) : 1;
    ctx.translate(x + cw / 2, y + ch / 2 + (1 - a) * 60 * u);
    ctx.scale(sc, sc);
    ctx.translate(-cw / 2, -ch / 2);
    rr(ctx, 0, 0, cw, ch, 40 * u);
    ctx.fillStyle = win ? hexA(th.accent, 0.14) : hexA(th.text, 0.06);
    ctx.fill();
    ctx.strokeStyle = win ? th.accent : hexA(th.text, 0.18);
    ctx.lineWidth = (win ? 5 : 2.5) * u;
    if (win) {
      ctx.shadowColor = th.accent;
      ctx.shadowBlur = 30 * u;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    setFont(ctx, 800, 60 * u, f);
    ctx.fillStyle = win ? th.accent : th.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(side.label, cw / 2, 70 * u);
    setFont(ctx, 500, PF, f);
    let py = 165 * u;
    side.points.forEach((pt: string, i: number) => {
      const pa = easeOutCubic(prog(t, start + 0.3 + i * 0.25, 0.35));
      ctx.save();
      ctx.globalAlpha *= pa;
      ctx.fillStyle = win ? th.accent : '#f87171';
      ctx.textAlign = 'left';
      ctx.fillText(win ? '✓' : '✕', 44 * u, py);
      ctx.fillStyle = win ? th.text : th.muted;
      const lines = wrap(ctx, pt, cw - 150 * u);
      lines.forEach((l, li) => ctx.fillText(l, 104 * u, py + li * PL));
      ctx.restore();
      py += lines.length * PL + 34 * u;
    });
    ctx.restore();
  };
  const x1 = 80 * u;
  const y1 = top;
  const x2 = portrait ? x1 : x1 + cw + gap;
  const y2 = portrait ? top + ch + gap : top;
  card(p.left, x1, y1, false, 0.2);
  card(p.right, x2, y2, true, 0.9);
  // VS badge
  const va = easeOutBack(prog(t, 0.7, 0.4));
  const vx = portrait ? W / 2 : x1 + cw + gap / 2;
  const vy = portrait ? top + ch + gap / 2 : top + ch / 2;
  ctx.save();
  ctx.translate(vx, vy);
  ctx.scale(va, va);
  ctx.fillStyle = th.accent2;
  ctx.beginPath();
  ctx.arc(0, 0, 52 * u, 0, Math.PI * 2);
  ctx.fill();
  setFont(ctx, 900, 40 * u, f);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VS', 0, 2 * u);
  ctx.restore();
}

function sceneSteps(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t, d } = s;
  const steps: string[] = p.steps;
  let top = drawTitle(s, p.title, H * (s.portrait ? 0.16 : 0.12));
  if (!p.title) top = H * 0.2;
  const n = Math.max(1, steps.length);
  const avail = H - top - 160 * u;
  const stepH = Math.min(260 * u, avail / n);
  const cx = 160 * u;
  const span = Math.max(0.6, (d - 1.4) * 0.8);
  const lineP = prog(t, 0.4, span);
  // track
  ctx.strokeStyle = hexA(th.text, 0.12);
  ctx.lineWidth = 8 * u;
  ctx.beginPath();
  ctx.moveTo(cx, top + stepH / 2);
  ctx.lineTo(cx, top + stepH * (n - 0.5));
  ctx.stroke();
  const g = ctx.createLinearGradient(0, top, 0, top + stepH * n);
  g.addColorStop(0, th.accent);
  g.addColorStop(1, th.accent2);
  ctx.strokeStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx, top + stepH / 2);
  ctx.lineTo(cx, top + stepH / 2 + stepH * (n - 1) * lineP);
  ctx.stroke();
  const bn = hasBangla(steps.join(''));
  steps.forEach((st, i) => {
    const reach = n === 1 ? 0 : i / (n - 1);
    const on = lineP >= reach - 0.001;
    const a = on ? easeOutBack(prog(t, 0.4 + span * reach, 0.45)) : 0;
    const y = top + stepH * (i + 0.5);
    ctx.save();
    ctx.fillStyle = on ? th.accent : hexA(th.text, 0.15);
    ctx.beginPath();
    ctx.arc(cx, y, 52 * u, 0, Math.PI * 2);
    ctx.fill();
    setFont(ctx, 800, 50 * u, f);
    ctx.fillStyle = on ? th.bg : th.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bn ? toBnDigits(String(i + 1)) : String(i + 1), cx, y + 2 * u);
    ctx.globalAlpha *= clamp01(a);
    setFont(ctx, 600, 50 * u, f);
    ctx.fillStyle = th.text;
    ctx.textAlign = 'left';
    const lines = wrap(ctx, st, W - cx - 160 * u);
    lines.forEach((l, li) => ctx.fillText(l, cx + 100 * u + (1 - a) * 40 * u, y - ((lines.length - 1) * 60 * u) / 2 + li * 60 * u));
    ctx.restore();
  });
}

function sceneProduct(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t } = s;
  const cw = Math.min(W - 160 * u, 860 * u);
  const img = p.imageUrl ? s.images?.get(p.imageUrl) : undefined;
  const imgH = img ? cw * 0.8 : 0;
  const ch = imgH + 420 * u;
  const x = (W - cw) / 2;
  const y = (H - ch) / 2;
  const a = easeOutBack(prog(t, 0, 0.6));
  ctx.save();
  ctx.globalAlpha *= clamp01(a);
  ctx.translate(W / 2, H / 2);
  ctx.scale(0.85 + 0.15 * a, 0.85 + 0.15 * a);
  ctx.rotate((1 - clamp01(a)) * -0.05);
  ctx.translate(-W / 2, -H / 2);
  rr(ctx, x, y, cw, ch, 44 * u);
  ctx.fillStyle = th.card;
  ctx.shadowColor = hexA(th.accent, 0.5);
  ctx.shadowBlur = 60 * u;
  ctx.fill();
  ctx.shadowBlur = 0;
  if (img) {
    ctx.save();
    rr(ctx, x + 24 * u, y + 24 * u, cw - 48 * u, imgH - 24 * u, 30 * u);
    ctx.clip();
    const iw = (img as any).width || 1;
    const ih = (img as any).height || 1;
    const sc = Math.max((cw - 48 * u) / iw, (imgH - 24 * u) / ih) * (1 + 0.06 * prog(t, 0, s.d)); // slow Ken Burns
    ctx.drawImage(img, x + cw / 2 - (iw * sc) / 2, y + 24 * u + (imgH - 24 * u) / 2 - (ih * sc) / 2, iw * sc, ih * sc);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = fitSize(ctx, p.name, f, 800, (img ? 64 : 76) * u, 40 * u, cw - 80 * u, 2);
  setFont(ctx, 800, size, f);
  ctx.fillStyle = th.text;
  const nl = wrap(ctx, p.name, cw - 80 * u);
  drawLines(ctx, nl, W / 2, y + imgH + 90 * u, size * 1.2);
  const pa = easeOutBack(prog(t, 0.5, 0.45));
  ctx.save();
  ctx.translate(W / 2, y + imgH + 90 * u + nl.length * size * 1.2 + 60 * u);
  ctx.scale(pa, pa);
  setFont(ctx, 900, 96 * u, f);
  const g = ctx.createLinearGradient(-200 * u, 0, 200 * u, 0);
  g.addColorStop(0, th.accent);
  g.addColorStop(1, th.accent2);
  ctx.fillStyle = g;
  ctx.fillText(p.price, 0, 0);
  if (p.oldPrice) {
    setFont(ctx, 500, 44 * u, f);
    ctx.fillStyle = th.muted;
    const ow = ctx.measureText(p.oldPrice).width;
    ctx.fillText(p.oldPrice, 0, 80 * u);
    ctx.fillRect(-ow / 2 - 6 * u, 78 * u, (ow + 12 * u) * prog(t, 0.9, 0.3), 4 * u);
  }
  ctx.restore();
  if (p.note) {
    setFont(ctx, 500, 38 * u, f);
    ctx.fillStyle = th.muted;
    ctx.fillText(p.note, W / 2, y + ch - 44 * u);
  }
  ctx.restore();
  if (p.badge) {
    const b = easeOutBack(prog(t, 0.8, 0.45));
    ctx.save();
    ctx.translate(x + cw - 20 * u, y - 20 * u);
    ctx.rotate(0.22 + Math.sin(t * 3) * 0.04);
    ctx.scale(b, b);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    for (let k = 0; k < 24; k++) {
      const r = k % 2 ? 92 * u : 108 * u;
      const ang = (k / 24) * Math.PI * 2;
      ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.closePath();
    ctx.fill();
    setFont(ctx, 900, 46 * u, f);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.badge, 0, 2 * u);
    ctx.restore();
  }
}

function sceneCta(s: SceneCtx, p: any) {
  const { ctx, W, H, u, th, f, t } = s;
  const maxW = W - 160 * u;
  const size = fitSize(ctx, p.text, f, 800, 96 * u, 50 * u, maxW, 3);
  setFont(ctx, 800, size, f);
  const lines = wrap(ctx, p.text, maxW);
  const a = easeOutCubic(prog(t, 0, 0.6));
  const cy = H * 0.42;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.fillStyle = th.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawLines(ctx, lines, W / 2, cy - ((lines.length - 1) * size * 1.25) / 2 - (1 - a) * 40 * u, size * 1.25);
  ctx.restore();

  if (p.button) {
    const b = easeOutBack(prog(t, 0.5, 0.5));
    const pulse = 1 + 0.035 * Math.sin(t * 5);
    setFont(ctx, 800, 58 * u, f);
    const bw = ctx.measureText(p.button).width + 140 * u;
    const bh = 132 * u;
    const by = cy + (lines.length * size * 1.25) / 2 + 150 * u;
    // ripples
    for (let k = 0; k < 2; k++) {
      const rp = ((t * 0.9 + k * 0.5) % 1);
      ctx.save();
      ctx.globalAlpha *= (1 - rp) * 0.5 * clamp01(b);
      ctx.strokeStyle = th.accent;
      ctx.lineWidth = 4 * u;
      rr(ctx, W / 2 - (bw / 2) * (1 + rp * 0.25), by - (bh / 2) * (1 + rp * 0.6), bw * (1 + rp * 0.25), bh * (1 + rp * 0.6), (bh / 2) * (1 + rp * 0.6));
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(W / 2, by);
    ctx.scale(b * pulse, b * pulse);
    rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
    const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    g.addColorStop(0, th.accent);
    g.addColorStop(1, th.accent2);
    ctx.fillStyle = g;
    ctx.shadowColor = th.accent;
    ctx.shadowBlur = 40 * u;
    ctx.fill();
    ctx.shadowBlur = 0;
    // shine sweep
    ctx.save();
    ctx.clip();
    const sx = -bw / 2 + ((t * 0.7) % 1.4) * bw * 1.2 - 100 * u;
    const sg = ctx.createLinearGradient(sx, 0, sx + 120 * u, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.button, 0, 3 * u);
    ctx.restore();
    if (p.url) {
      const ua = easeOutCubic(prog(t, 0.9, 0.5));
      ctx.save();
      ctx.globalAlpha *= ua;
      setFont(ctx, 600, 44 * u, f);
      ctx.fillStyle = th.muted;
      ctx.textAlign = 'center';
      ctx.fillText(p.url, W / 2, by + bh / 2 + 90 * u);
      ctx.restore();
    }
  }
}

const SCENES: Record<string, (s: SceneCtx, p: any) => void> = {
  hook: sceneHook,
  stat: sceneStat,
  bullets: sceneBullets,
  chat: sceneChat,
  compare: sceneCompare,
  steps: sceneSteps,
  product: sceneProduct,
  cta: sceneCta,
};

export function sceneAt(spec: NormalizedSpec, T: number): { scene: NormalizedScene; index: number } | null {
  if (!spec.scenes.length) return null;
  for (let i = 0; i < spec.scenes.length; i++) {
    const sc = spec.scenes[i];
    if (T < sc.start + sc.duration) return { scene: sc, index: i };
  }
  return { scene: spec.scenes[spec.scenes.length - 1], index: spec.scenes.length - 1 };
}

/** Draw one frame. ctx.canvas must be sized to MOTION_SIZES[spec.format]. */
export function renderMotionFrame(ctx: Ctx, spec: NormalizedSpec, T: number, opts: RenderOptions) {
  const { w: W, h: H } = MOTION_SIZES[spec.format];
  const u = Math.min(W, H) / 1080;
  const th = spec.theme;
  const f = opts.fontFamily;
  ctx.save();
  ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
  ctx.globalAlpha = 1;
  drawBackground(ctx, W, H, th, T, u);

  const found = sceneAt(spec, T);
  if (found) {
    const { scene, index } = found;
    const t = Math.max(0, T - scene.start);
    const d = scene.duration;
    const isLast = index === spec.scenes.length - 1;
    const exit = isLast ? 1 : 1 - easeInOutCubic(prog(t, d - 0.35, 0.35));
    ctx.save();
    ctx.globalAlpha = exit;
    if (exit < 1) {
      ctx.translate(W / 2, H / 2);
      const sc = 0.94 + 0.06 * exit;
      ctx.scale(sc, sc);
      ctx.translate(-W / 2, -H / 2);
    }
    SCENES[scene.template]?.({ ctx, W, H, u, th, f, t, d, portrait: H > W, images: opts.images }, scene.props);
    ctx.restore();
  }

  // progress bar
  ctx.fillStyle = hexA(th.text, 0.12);
  ctx.fillRect(0, 0, W, 8 * u);
  ctx.fillStyle = th.accent;
  ctx.fillRect(0, 0, W * clamp01(T / Math.max(0.1, spec.totalDuration)), 8 * u);

  // brand chip
  const brand = [spec.brand.name, spec.brand.handle].filter(Boolean).join('  •  ');
  if (brand) {
    setFont(ctx, 700, 34 * u, f);
    const bw = ctx.measureText(brand).width + 60 * u;
    ctx.globalAlpha = 0.9;
    rr(ctx, W / 2 - bw / 2, H - 120 * u, bw, 64 * u, 32 * u);
    ctx.fillStyle = hexA(th.bg, 0.55);
    ctx.fill();
    ctx.fillStyle = th.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(brand, W / 2, H - 87 * u);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export { lerp as motionLerp };
