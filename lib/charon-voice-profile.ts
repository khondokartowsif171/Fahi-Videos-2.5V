/**
 * Pure Original "খাঁটি Charon" Free Voice Profile & Multi-Key Pool.
 *
 * Mirrors the exact native Gemini TTS pipeline from `aura-studio-image-to-video`:
 *  1. Sends RAW, unmodified Bengali text (`contents: text.trim()`) — NEVER prepends
 *     English director prompts that distort Charon's natural Dhaka male baritone.
 *  2. Prioritizes the authentic, free, native-WAV `gemini-3.8-flash-lite-tts` and
 *     `gemini-3.8-flash-tts` engines first, falling back to `gemini-2.5-flash-preview-tts`.
 *     (`gemini-3.1-flash-tts-preview` is intentionally excluded due to choppy/theatrical drift.)
 */

export function buildGeminiTtsPrompt(
  text: string,
  _voiceName: string = 'Charon',
  _tone?: string,
  _permanentToneLock: boolean = true
): string {
  return String(text || '').trim();
}

// OWNER LOCK (2026-12-08): the owner's reference Charon voice ("charon voice cover 2", 2026-12-02)
// was made with gemini-2.5-flash-preview-tts + raw Bengali text. That model is the permanent first
// choice; the 3.8 models are quota fallbacks only (they sound faster/flatter than the reference).
export const GEMINI_CHARON_TTS_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

export function getGeminiTtsModelChain(configuredModel?: string): string[] {
  const clean = (configuredModel || '').trim();
  return Array.from(
    new Set([
      ...(clean && clean !== 'gemini-3.1-flash-tts-preview' ? [clean] : []),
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
    // Dedicated Kotha TTS project key runs FIRST so Kotha Studio voiceovers put 0% quota pressure on shared shop chat keys.
    push(process.env.KOTHA_TTS_GEMINI_API_KEY);
    push(process.env.GEMINI_API_KEY_3);
    push(process.env.GEMINI_API_KEY);
    push(process.env.GEMINI_API_KEY_2);
    push(adminKey);
  }

  return keys;
}
