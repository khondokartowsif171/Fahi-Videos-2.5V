/**
 * Permanent Original Charon Tech-Reviewer Voice Profile & Multi-Key Free Pool.
 *
 * Calibrated directly against Ustad Redwan's reference Original Charon Bengali clip
 * so `gemini-2.5-flash-preview-tts` locks onto the exact calm, deep, warm Dhaka
 * Bangladeshi baritone tone on every Tech Review & Kotha Studio synthesis,
 * never drifting into sing-song delivery or triggering HTTP 400 text-reply errors.
 */

export const CHARON_TECH_REVIEW_STYLE_PROMPT =
  'Speak the following Bengali text aloud in a calm, deep, warm, composed Dhaka Bangladeshi male tech reviewer and trusted mentor tone. Steady natural medium pace, crisp standard Bengali pronunciation, resonant baritone warmth, zero theatrical exaggeration, zero sing-song, read only the Bengali text verbatim:\n\n';

const GENERIC_BANGLA_READ_PREFIX =
  'Read the following Bengali text aloud naturally in clear, fluent Bangladeshi Dhaka Bengali verbatim without adding extra words:\n\n';

export function buildGeminiTtsPrompt(
  text: string,
  voiceName: string = 'Charon',
  tone?: string,
  permanentToneLock: boolean = true
): string {
  const cleanText = String(text || '').trim();
  if (!cleanText) return '';

  const isCharon = voiceName === 'Charon';
  const isTechReviewTone =
    tone === 'tech_reviewer' ||
    tone === 'explainer' ||
    tone === 'documentary';

  if (isCharon && (permanentToneLock || isTechReviewTone || !tone)) {
    return `${CHARON_TECH_REVIEW_STYLE_PROMPT}${cleanText}`;
  }

  return `${GENERIC_BANGLA_READ_PREFIX}${cleanText}`;
}

export const GEMINI_CHARON_TTS_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

export function getGeminiTtsModelChain(configuredModel?: string): string[] {
  const clean = (configuredModel || '').trim();
  return Array.from(
    new Set([
      ...(clean ? [clean] : []),
      ...GEMINI_CHARON_TTS_MODELS,
    ])
  );
}

export function collectGeminiApiKeyPool(
  req: Request,
  includeServerEnv: boolean,
  adminKey?: string
): string[] {
  const keys: string[] = [];
  const push = (candidate?: string | null) => {
    const clean = (candidate || '').trim();
    if (!clean || clean === 'MY_GEMINI_API_KEY') return;
    if (!keys.includes(clean)) keys.push(clean);
  };

  push(req.headers.get('x-gemini-api-key'));

  if (includeServerEnv) {
    push(process.env.GEMINI_API_KEY);
    push(process.env.GEMINI_API_KEY_2);
    push(process.env.GEMINI_API_KEY_3);
    push(adminKey);
  }

  return keys;
}
