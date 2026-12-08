/**
 * Fahi Motion — open motion-graphics spec (Apache-2.0).
 *
 * The whole idea: an AI (Claude, any MCP client) writes a tiny JSON spec
 * (a few hundred tokens) instead of thousands of lines of video code.
 * The browser renders it on a <canvas> and exports the video locally,
 * so the creator's own machine does the work — zero server CPU, no GPU,
 * no render farm.
 *
 * This file is pure TypeScript (no DOM, no Node APIs) so it is shared by
 * the MCP server (validation) and the browser player (rendering).
 */

export const MOTION_SPEC_VERSION = 1;

export type MotionFormat = '9:16' | '16:9' | '1:1';

export const MOTION_SIZES: Record<MotionFormat, { w: number; h: number }> = {
  '9:16': { w: 1080, h: 1920 },
  '16:9': { w: 1920, h: 1080 },
  '1:1': { w: 1080, h: 1080 },
};

export interface MotionTheme {
  bg: string;
  bg2: string;
  accent: string;
  accent2: string;
  text: string;
  muted: string;
  card: string;
}

export const MOTION_THEMES: Record<string, MotionTheme> = {
  aura: { bg: '#050b14', bg2: '#0b2233', accent: '#22d3ee', accent2: '#a855f7', text: '#f8fafc', muted: '#94a3b8', card: 'rgba(15,23,42,0.78)' },
  neon: { bg: '#07040f', bg2: '#1e0b3a', accent: '#f472b6', accent2: '#22d3ee', text: '#ffffff', muted: '#a5a3c7', card: 'rgba(24,12,48,0.78)' },
  emerald: { bg: '#03120c', bg2: '#0a3324', accent: '#34d399', accent2: '#facc15', text: '#f0fdf4', muted: '#9ec9b4', card: 'rgba(6,40,28,0.8)' },
  sunrise: { bg: '#1a0b05', bg2: '#4a1d0a', accent: '#fb923c', accent2: '#facc15', text: '#fff7ed', muted: '#e7b99a', card: 'rgba(60,24,8,0.78)' },
  clean: { bg: '#f8fafc', bg2: '#e0f2fe', accent: '#0ea5e9', accent2: '#6366f1', text: '#0f172a', muted: '#475569', card: 'rgba(255,255,255,0.9)' },
};

export type MotionTemplateId =
  | 'hook'
  | 'stat'
  | 'bullets'
  | 'chat'
  | 'compare'
  | 'steps'
  | 'product'
  | 'cta';

export interface MotionScene {
  template: MotionTemplateId;
  /** seconds; auto-estimated from the text when omitted */
  duration?: number;
  props: Record<string, any>;
}

export interface MotionSpec {
  version: number;
  title?: string;
  format: MotionFormat;
  theme: string | Partial<MotionTheme>;
  brand?: { name?: string; handle?: string };
  scenes: MotionScene[];
}

export interface NormalizedScene {
  template: MotionTemplateId;
  duration: number;
  start: number;
  props: Record<string, any>;
}

export interface NormalizedSpec {
  version: number;
  title: string;
  format: MotionFormat;
  theme: MotionTheme;
  brand: { name: string; handle: string };
  scenes: NormalizedScene[];
  totalDuration: number;
}

/** Catalog given to the AI: short on purpose so it costs very few tokens. */
export const MOTION_TEMPLATES: Record<
  MotionTemplateId,
  { use: string; props: Record<string, string> }
> = {
  hook: {
    use: 'Opening hook: big headline, words pop in one by one. Use first.',
    props: { kicker: 'small label above (optional)', text: 'headline, max ~10 words', highlight: 'one word from text to color (optional)' },
  },
  stat: {
    use: 'A number that counts up — proof / result.',
    props: { value: 'number', prefix: 'e.g. ৳ (optional)', suffix: 'e.g. % or x (optional)', label: 'what the number means', sub: 'small note (optional)' },
  },
  bullets: {
    use: 'Up to 5 short points revealed one by one.',
    props: { title: 'heading', items: 'string[] (1-5, short)' },
  },
  chat: {
    use: 'Chat between a customer and the agent (Messenger/WhatsApp style).',
    props: { title: 'header name (optional)', messages: '[{from:"customer"|"agent", text}] (1-6)' },
  },
  compare: {
    use: 'Side-by-side: old way vs new way, before vs after.',
    props: { title: 'optional', left: '{label, points: string[]}', right: '{label, points: string[]} (the winner)' },
  },
  steps: {
    use: 'How it works: numbered steps joined by a moving line.',
    props: { title: 'heading', steps: 'string[] (2-5)' },
  },
  product: {
    use: 'Product / offer card with price and badge.',
    props: { name: 'product name', price: 'e.g. ৳1,250', oldPrice: 'optional', badge: 'e.g. -20% (optional)', imageUrl: 'https image (optional, must allow CORS)', note: 'small line (optional)' },
  },
  cta: {
    use: 'Closing call to action. Use last.',
    props: { text: 'main line', button: 'button label', url: 'website / handle (optional)' },
  },
};

export const MOTION_EXAMPLE: MotionSpec = {
  version: 1,
  title: 'Bot vs Agent',
  format: '9:16',
  theme: 'aura',
  brand: { name: 'Aura', handle: 'auraajenticai.cloud' },
  scenes: [
    { template: 'hook', props: { kicker: 'অনলাইন সেলার?', text: 'আপনার পেজে বট না, এজেন্ট দরকার', highlight: 'এজেন্ট' } },
    {
      template: 'chat',
      props: {
        title: 'Aura Agent',
        messages: [
          { from: 'customer', text: 'ভাই, এই শাড়িটার দাম কত?' },
          { from: 'agent', text: '১,২৫০ টাকা আপু। ঢাকায় ডেলিভারি ৬০ টাকা, কালকেই পৌঁছাবে।' },
          { from: 'customer', text: 'অর্ডার করবো' },
        ],
      },
    },
    { template: 'stat', props: { value: 24, suffix: '/7', label: 'ঘণ্টা কাস্টমারকে উত্তর', sub: 'রাত ৩টাতেও' } },
    { template: 'cta', props: { text: 'আজই আপনার পেজে এজেন্ট লাগান', button: 'ফ্রি ট্রাই করুন', url: 'auraajenticai.cloud' } },
  ],
};

const clampNum = (v: any, min: number, max: number, dflt: number) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
};

const str = (v: any, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : typeof v === 'number' ? String(v) : '';

const strList = (v: any, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.map(x => str(x, maxLen)).filter(Boolean).slice(0, maxItems) : [];

const isColor = (v: any) => typeof v === 'string' && /^(#[0-9a-fA-F]{3,8}|rgba?\([\d.,\s%]+\))$/.test(v.trim());

/** words in all visible text of a scene — used to estimate reading time */
function sceneWordCount(template: MotionTemplateId, p: Record<string, any>): number {
  const all: string[] = [];
  const push = (s: any) => typeof s === 'string' && all.push(s);
  Object.values(p).forEach(v => {
    if (typeof v === 'string') push(v);
    else if (Array.isArray(v)) v.forEach(x => (typeof x === 'string' ? push(x) : x && typeof x === 'object' && push(x.text)));
    else if (v && typeof v === 'object') {
      push(v.label);
      if (Array.isArray(v.points)) v.points.forEach(push);
    }
  });
  return all.join(' ').split(/\s+/).filter(Boolean).length;
}

function normalizeProps(template: MotionTemplateId, raw: any, warn: (m: string) => void, i: number) {
  const p = raw && typeof raw === 'object' ? raw : {};
  switch (template) {
    case 'hook':
      if (!str(p.text, 140)) warn(`scene ${i + 1} (hook): "text" is empty`);
      return { kicker: str(p.kicker, 60), text: str(p.text, 140) || '...', highlight: str(p.highlight, 40) };
    case 'stat':
      return {
        value: clampNum(p.value, -1e12, 1e12, 0),
        prefix: str(p.prefix, 8),
        suffix: str(p.suffix, 12),
        label: str(p.label, 80),
        sub: str(p.sub, 80),
      };
    case 'bullets': {
      const items = strList(p.items, 5, 90);
      if (!items.length) warn(`scene ${i + 1} (bullets): no items`);
      return { title: str(p.title, 80), items };
    }
    case 'chat': {
      const messages = (Array.isArray(p.messages) ? p.messages : [])
        .map((m: any) => ({ from: m?.from === 'agent' ? 'agent' : 'customer', text: str(m?.text, 160) }))
        .filter((m: any) => m.text)
        .slice(0, 6);
      if (!messages.length) warn(`scene ${i + 1} (chat): no messages`);
      return { title: str(p.title, 40), messages };
    }
    case 'compare': {
      const side = (s: any) => ({ label: str(s?.label, 40), points: strList(s?.points, 4, 70) });
      return { title: str(p.title, 80), left: side(p.left), right: side(p.right) };
    }
    case 'steps': {
      const steps = strList(p.steps, 5, 70);
      if (steps.length < 2) warn(`scene ${i + 1} (steps): give 2-5 steps`);
      return { title: str(p.title, 80), steps };
    }
    case 'product': {
      const imageUrl = typeof p.imageUrl === 'string' && /^https:\/\//.test(p.imageUrl) ? p.imageUrl.slice(0, 500) : '';
      return {
        name: str(p.name, 70),
        price: str(p.price, 24),
        oldPrice: str(p.oldPrice, 24),
        badge: str(p.badge, 16),
        imageUrl,
        note: str(p.note, 80),
      };
    }
    case 'cta':
      return { text: str(p.text, 100), button: str(p.button, 32), url: str(p.url, 60) };
  }
}

/**
 * Validates and fills defaults. Never throws for content problems — it
 * returns warnings so an AI client can fix its spec in one more turn.
 */
export function normalizeMotionSpec(input: any): { spec: NormalizedSpec; warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  const raw = input && typeof input === 'object' ? input : {};

  const format: MotionFormat = (['9:16', '16:9', '1:1'] as const).includes(raw.format) ? raw.format : '9:16';
  if (raw.format && raw.format !== format) warnings.push(`unknown format "${raw.format}", using 9:16`);

  let theme: MotionTheme = MOTION_THEMES.aura;
  if (typeof raw.theme === 'string') {
    if (MOTION_THEMES[raw.theme]) theme = MOTION_THEMES[raw.theme];
    else warnings.push(`unknown theme "${raw.theme}", using aura`);
  } else if (raw.theme && typeof raw.theme === 'object') {
    const t = { ...MOTION_THEMES.aura };
    (Object.keys(t) as (keyof MotionTheme)[]).forEach(k => {
      if (isColor(raw.theme[k])) t[k] = raw.theme[k].trim();
    });
    theme = t;
  }

  const rawScenes: any[] = Array.isArray(raw.scenes) ? raw.scenes : [];
  if (!rawScenes.length) errors.push('spec.scenes must be a non-empty array');
  if (rawScenes.length > 20) warnings.push('more than 20 scenes — extra scenes dropped');

  const scenes: NormalizedScene[] = [];
  let cursor = 0;
  rawScenes.slice(0, 20).forEach((s, i) => {
    const template = s?.template as MotionTemplateId;
    if (!MOTION_TEMPLATES[template]) {
      errors.push(`scene ${i + 1}: unknown template "${s?.template}". Use one of: ${Object.keys(MOTION_TEMPLATES).join(', ')}`);
      return;
    }
    const props = normalizeProps(template, s.props, m => warnings.push(m), i) as Record<string, any>;
    // ~2.2 Bangla words/sec reading pace + time for the entrance animation
    const auto = 1.6 + sceneWordCount(template, props) / 2.2 + (template === 'chat' ? props.messages.length * 0.6 : 0);
    const duration = Math.round(clampNum(s.duration, 1.5, 15, Math.min(12, Math.max(2.5, auto))) * 10) / 10;
    scenes.push({ template, duration, start: cursor, props });
    cursor += duration;
  });

  if (cursor > 120) warnings.push(`total ${cursor.toFixed(1)}s is long; short videos (15-45s) go further on Reels/Shorts`);

  return {
    spec: {
      version: MOTION_SPEC_VERSION,
      title: str(raw.title, 80) || 'Fahi Motion',
      format,
      theme,
      brand: { name: str(raw.brand?.name, 30), handle: str(raw.brand?.handle, 40) },
      scenes,
      totalDuration: Math.round(cursor * 10) / 10,
    },
    warnings,
    errors,
  };
}

/* ---------- share-link encoding (works in Node and in the browser) ---------- */

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** Plain (uncompressed) encoding: `j.<base64url json>` */
export function encodeMotionSpec(spec: MotionSpec | Record<string, any>): string {
  return 'j.' + toBase64Url(new TextEncoder().encode(JSON.stringify(spec)));
}

export function decodeMotionSpecPlain(token: string): any {
  const body = token.startsWith('j.') ? token.slice(2) : token;
  return JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
}

/** Browser-side decode that also understands the compressed `z.` form. */
export async function decodeMotionSpecAny(token: string): Promise<any> {
  if (token.startsWith('z.')) {
    const bytes = fromBase64Url(token.slice(2));
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(ds);
    const text = await new Response(stream).text();
    return JSON.parse(text);
  }
  return decodeMotionSpecPlain(token);
}

export { toBase64Url as motionToBase64Url };
