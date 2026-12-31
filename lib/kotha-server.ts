import { embedded, studioContext } from './studio-context';
import { studioProviderRequest, idempotentGeneration } from './studio-server';
import { readLocalAdminConfig } from './admin-config';
import { buildGeminiTtsPrompt, collectGeminiApiKeyPool, getGeminiTtsModelChain } from './charon-voice-profile';
import { askGemma, type GemmaPart } from './gemma';
import { GoogleGenAI, Type } from '@google/genai';
import {
  adaptToneInBangla,
  estimateBanglaSpeechDuration,
  buildDynamicEcommerceUgcScenes,
  type EcommerceCategory,
  type VoiceTone,
} from './kotha-dubbing-logic';

// Per-model cooldown and sliding-window rate limiter to prevent 429 RESOURCE_EXHAUSTED errors
const modelCooldownUntil = new Map<string, number>();
const modelRecentTimestamps = new Map<string, number[]>();
const MAX_TTS_CACHE_ENTRIES = 64;
const ttsAudioCache = new Map<
  string,
  { audioBase64: string; mimeType: string; durationSec: number; engine: string }
>();

function setTtsCache(
  key: string,
  val: { audioBase64: string; mimeType: string; durationSec: number; engine: string }
): void {
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ENTRIES && !ttsAudioCache.has(key)) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsAudioCache.delete(oldestKey);
    }
  }
  ttsAudioCache.set(key, val);
}

function keyFor(req: Request): string {
  const headerKey = req.headers.get('x-gemini-api-key')?.trim();
  if (headerKey && headerKey !== 'MY_GEMINI_API_KEY') return headerKey;
  if (!embedded()) {
    const envKey = process.env.GEMINI_API_KEY?.trim();
    if (envKey && envKey !== 'MY_GEMINI_API_KEY') return envKey;
    try {
      const adminKey = readLocalAdminConfig().geminiApiKey?.trim();
      if (adminKey && adminKey !== 'MY_GEMINI_API_KEY') return adminKey;
    } catch {
      // ignore local config read error
    }
  }
  return '';
}

function getGenAIClient(req: Request): GoogleGenAI | null {
  const apiKey = keyFor(req);
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function canUseModel(modelName: string, maxRequestsPerMinute: number): boolean {
  const now = Date.now();
  const cooldown = modelCooldownUntil.get(modelName) || 0;
  if (now < cooldown) {
    return false;
  }
  const windowStart = now - 62000;
  const recent = (modelRecentTimestamps.get(modelName) || []).filter(
    (t) => t > windowStart
  );
  modelRecentTimestamps.set(modelName, recent);
  if (recent.length >= maxRequestsPerMinute) {
    return false;
  }
  return true;
}

function recordModelAttempt(modelName: string): void {
  const now = Date.now();
  const recent = modelRecentTimestamps.get(modelName) || [];
  recent.push(now);
  modelRecentTimestamps.set(modelName, recent);
}

function recordModelQuotaReached(modelName: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err || '');
  const isDailyLimit =
    msg.includes('PerDay') || msg.includes('465') || msg.includes('12h');
  const cooldownMs = isDailyLimit ? 60 * 60 * 1000 : 65 * 1000;
  modelCooldownUntil.set(modelName, Date.now() + cooldownMs);
}

function ensureWavHeader(base64Audio: string, mimeType?: string): string {
  const pcm = Buffer.from(base64Audio, 'base64');
  if (pcm.length >= 4 && pcm.toString('ascii', 0, 4) === 'RIFF') {
    return base64Audio;
  }
  if (mimeType && mimeType.includes('mpeg')) {
    return base64Audio;
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]).toString('base64');
}

export async function handleKothaTtsGenerate(
  req: Request,
  body: Record<string, any>
): Promise<Response> {
  const {
    text,
    voiceName = 'Charon',
    tone = 'tech_reviewer',
    permanentToneLock = true,
    durationSec,
  } = body || {};

  if (!text || typeof text !== 'string' || !text.trim()) {
    return Response.json({ error: 'Narration text is required.' }, { status: 400 });
  }

  const cleanText = text.trim();
  const safeVoice = ['Charon', 'Puck', 'Fenrir', 'Orus', 'Alnilam', 'Kore', 'Zephyr'].includes(
    voiceName
  )
    ? voiceName
    : 'Charon';
  const styledPrompt = buildGeminiTtsPrompt(
    cleanText,
    safeVoice,
    typeof tone === 'string' ? tone : 'tech_reviewer',
    permanentToneLock !== false
  );
  const estimatedSec =
    typeof durationSec === 'number' && durationSec > 0
      ? durationSec
      : estimateBanglaSpeechDuration(cleanText, 1.0);

  const cacheKey = `${embedded() ? studioContext(req).tenant : 'standalone'}::${safeVoice}::${tone || 'tech_reviewer'}::${cleanText}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    return Response.json({
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      durationSec: cached.durationSec,
      engine: cached.engine,
      voiceName: safeVoice,
      toneProfile: safeVoice === 'Charon' ? 'charon-tech-review-permanent' : 'standard',
      freeBuiltIn: true,
    });
  }

  let adminKey = '';
  if (!embedded()) {
    try {
      adminKey = readLocalAdminConfig().geminiApiKey?.trim() || '';
    } catch {
      // ignore local config read error
    }
  }
  const keyPool = collectGeminiApiKeyPool(req, !embedded(), adminKey);
  if (keyPool.length > 0) {
    const ttsModels = getGeminiTtsModelChain(process.env.AURA_TTS_MODEL);
    for (let kIdx = 0; kIdx < keyPool.length; kIdx++) {
      const candidateKey = keyPool[kIdx];
      const keyAi = new GoogleGenAI({
        apiKey: candidateKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      for (const ttsModel of ttsModels) {
        const slotKey = `${ttsModel}#${kIdx}`;
        if (!canUseModel(slotKey, 8)) {
          continue;
        }
        try {
          recordModelAttempt(slotKey);
          const response = await keyAi.models.generateContent({
            model: ttsModel,
            contents: styledPrompt,
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: safeVoice,
                  },
                },
              },
            },
          });

          const inlinePart = response.candidates?.[0]?.content?.parts?.find(
            (p) => Boolean(p.inlineData?.data)
          )?.inlineData;
          const base64Audio = inlinePart?.data;
          if (base64Audio) {
            const wavBase64 = ensureWavHeader(base64Audio, inlinePart?.mimeType);
            const rawBytes = Buffer.from(wavBase64, 'base64');
            const exactDurationSec =
              rawBytes.length > 44
                ? Number(((rawBytes.length - 44) / 48000).toFixed(2))
                : estimatedSec;
            setTtsCache(cacheKey, {
              audioBase64: wavBase64,
              mimeType: 'audio/wav',
              durationSec: exactDurationSec,
              engine: 'gemini-tts',
            });
            return Response.json({
              audioBase64: wavBase64,
              mimeType: 'audio/wav',
              durationSec: exactDurationSec,
              engine: 'gemini-tts',
              model: ttsModel,
              voiceName: safeVoice,
              toneProfile: safeVoice === 'Charon' ? 'charon-original-pure' : 'standard',
              freeBuiltIn: true,
            });
          }
        } catch (err: unknown) {
          recordModelQuotaReached(slotKey, err);
        }
      }
    }
  }

  // No stand-in speaker: whoever chose a voice gets that voice or a clear answer.
  return Response.json(
    {
      code: 'voice_unavailable',
      error: `${safeVoice} ভয়েসের ফ্রি কোটা এখন শেষ। একটু পরে আবার চেষ্টা করুন, অথবা নিজের Gemini key বসান। / The free quota of the ${safeVoice} voice is used up for now. Try again later or add your own Gemini key.`,
    },
    { status: 503 }
  );
}

export async function handleKothaTranslateScene(
  req: Request,
  body: Record<string, any>
): Promise<Response> {
  const {
    englishSummary = '',
    onScreenText = '',
    currentBangla = '',
    tone = 'commercial',
  } = body || {};

  if (!String(englishSummary).trim() && !String(currentBangla).trim()) {
    return Response.json(
      { error: 'Scene summary or script is required.' },
      { status: 400 }
    );
  }

  const instruction = `You are a professional Bangladeshi Bengali voiceover director and scriptwriter in Dhaka.
Convert the following video scene summary and on-screen text into a natural, fluent Bangladeshi Bengali voiceover narration script ("banglaScript") and a Romanized phonetic reading guide ("phoneticGuide").
Requested Tone: ${tone}
On-Screen Text: ${onScreenText}
English Visual Summary: ${englishSummary}
Current Bengali Draft: ${currentBangla}`;

  const free = await askGemma([{ text: `${instruction}\nKeep every price, number and name exactly as given. Answer with JSON only: {"banglaScript":"...","phoneticGuide":"..."}` }], 900);
  if (typeof free?.banglaScript === 'string' && free.banglaScript.trim()) {
    return Response.json({ banglaScript: free.banglaScript.trim(), phoneticGuide: String(free.phoneticGuide || ''), engine: 'gemma-4' });
  }

  const ai = getGenAIClient(req);
  if (ai) {
    const textModels = [
      'gemini-3.1-flash-lite',
      'gemini-flash-latest',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ];
    for (const modelName of textModels) {
      if (!canUseModel(modelName, 8)) {
        continue;
      }
      try {
        recordModelAttempt(modelName);
        const response = await ai.models.generateContent({
          model: modelName,
          contents: instruction,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                banglaScript: {
                  type: Type.STRING,
                  description:
                    'Natural-sounding Bangladeshi Bengali narration script in Bengali Unicode.',
                },
                phoneticGuide: {
                  type: Type.STRING,
                  description: 'Romanized Banglish pronunciation guide.',
                },
              },
              required: ['banglaScript', 'phoneticGuide'],
            },
          },
        });

        const rawJson = response.text?.trim();
        if (rawJson) {
          const parsed = JSON.parse(rawJson);
          if (parsed.banglaScript) {
            return Response.json({
              banglaScript: parsed.banglaScript,
              phoneticGuide: parsed.phoneticGuide || '',
              engine: modelName,
            });
          }
        }
      } catch (err: unknown) {
        recordModelQuotaReached(modelName, err);
      }
    }
  }

  const adapted = adaptToneInBangla(
    String(englishSummary),
    String(currentBangla),
    tone as VoiceTone
  );
  return Response.json({
    banglaScript: adapted,
    phoneticGuide:
      'Swacchondo promito Bangladeshi Bangla voiceover script prostut kora hoyeche.',
    engine: 'local-adapter',
  });
}

interface SeenScene {
  titleEn?: string;
  titleBn?: string;
  onScreenText?: string;
  englishSummary?: string;
  banglaScript?: string;
  phoneticGuide?: string;
}

/** Gemma looks at five pictures at a time, all groups at once. Null when a group is missing: then Gemini sees the whole video. */
async function seenByGemma(
  frames: Array<{ imageDataUrl?: string; timeRangeLabel?: string }>,
  wanted: (count: number) => string
): Promise<SeenScene[] | null> {
  const groups: Array<typeof frames> = [];
  for (let i = 0; i < frames.length; i += 5) groups.push(frames.slice(i, i + 5));
  const answers = await Promise.all(groups.map((group, g) => {
    const parts: GemmaPart[] = group.flatMap((f, i) => [
      { imageDataUrl: String(f.imageDataUrl) },
      { text: `Frame ${g * 5 + i + 1} of ${frames.length} of one video (${f.timeRangeLabel || '00:00'})` },
    ]);
    parts.push({ text: `${wanted(group.length)}\nAnswer with the JSON array only.` });
    return askGemma(parts, 500 * group.length + 300);
  }));
  const complete = answers.every((a, g) => Array.isArray(a) && a.length === groups[g].length && a.every((x) => typeof x?.banglaScript === 'string' && x.banglaScript.trim()));
  return complete ? answers.flat() : null;
}

export async function handleKothaAnalyzeFrames(
  req: Request,
  body: Record<string, any>
): Promise<Response> {
  const {
    frames = [],
    tone = 'commercial',
    productName = '',
    category = '',
    offerPriceBn = '',
    ctaTextBn = '',
    deliveryNoteBn = '',
  } = body || {};

  if (!Array.isArray(frames) || frames.length === 0) {
    return Response.json(
      { error: 'At least one captured video frame is required.' },
      { status: 400 }
    );
  }

  const cleanProduct = String(productName || '').trim();
  const cleanCategory = String(category || '').trim() as EcommerceCategory;
  const cleanOffer = String(offerPriceBn || '').trim();
  const cleanCta = String(ctaTextBn || '').trim();
  const cleanDelivery = String(deliveryNoteBn || '').trim();
  const hasCustomBrief = Boolean(
    cleanProduct || cleanOffer || cleanCta || cleanDelivery
  );

  const contextInstruction = hasCustomBrief
    ? `Optional User Context to weave in naturally: ${[
        cleanProduct && `Subject/Product: ${cleanProduct}`,
        cleanCategory && `Category: ${cleanCategory}`,
        cleanOffer && `Offer/Details: ${cleanOffer}`,
        cleanDelivery && `Delivery/Note: ${cleanDelivery}`,
        cleanCta && `Call to Action: ${cleanCta}`,
      ]
        .filter(Boolean)
        .join(' | ')}`
    : 'Describe and narrate purely what is visually happening in each captured video frame (people, gestures, actions, objects, setting, or on-screen text) without inventing any product prices or offers.';
  const wanted = (count: number) => `Analyze all ${count} captured video frames above in order. ${contextInstruction}
Return a JSON array of ${count} scene objects. For each frame provide:
- titleEn: Concise English scene title based on the visual frame
- titleBn: Concise Bangladeshi Bengali scene title
- onScreenText: Visible text or key visual action in the frame
- englishSummary: 1-2 sentence accurate visual summary
- banglaScript: Natural-sounding Bangladeshi Bengali voiceover narration in ${tone} tone
- phoneticGuide: Romanized pronunciation guide`;

  // Without the pictures a model invents scenes: then the ready-made text is used, and "seen" says so.
  const hasPictures = frames.every((f) => /^data:image\/(jpeg|png|webp);base64,/.test(String(f?.imageDataUrl || '')));
  let batchAnalyzed: SeenScene[] | null = hasPictures ? await seenByGemma(frames, wanted) : null;

  const ai = batchAnalyzed || !hasPictures ? null : getGenAIClient(req);
  if (ai) {
    const visionModels = [
      'gemini-3.1-flash-lite',
      'gemini-flash-latest',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ];
    for (const modelName of visionModels) {
      if (!canUseModel(modelName, 6)) {
        continue;
      }
      try {
        recordModelAttempt(modelName);
        const parts: Array<Record<string, unknown>> = [];

        frames.forEach((f, idx) => {
          if (f.imageDataUrl && f.imageDataUrl.startsWith('data:image/')) {
            const base64Data = f.imageDataUrl.split(',')[1];
            const mimeMatch = f.imageDataUrl.match(
              /^data:(image\/[a-zA-Z0-9+.-]+);base64,/
            );
            const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
            parts.push({
              inlineData: {
                mimeType,
                data: base64Data,
              },
            });
          }
          parts.push({
            text: `Frame ${idx + 1} (${f.timeRangeLabel || '00:00'})`,
          });
        });

        parts.push({ text: wanted(frames.length) });

        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  titleEn: { type: Type.STRING },
                  titleBn: { type: Type.STRING },
                  onScreenText: { type: Type.STRING },
                  englishSummary: { type: Type.STRING },
                  banglaScript: { type: Type.STRING },
                  phoneticGuide: { type: Type.STRING },
                },
                required: [
                  'titleEn',
                  'titleBn',
                  'onScreenText',
                  'englishSummary',
                  'banglaScript',
                  'phoneticGuide',
                ],
              },
            },
          },
        });

        const text = response.text?.trim();
        if (text) {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed) && parsed.length > 0) {
            batchAnalyzed = parsed;
            break;
          }
        }
      } catch (err: unknown) {
        recordModelQuotaReached(modelName, err);
      }
    }
  }

  // 100% Free Dynamic Scene Engine fallback (Uses ONLY what the user provided; zero hardcoded prices/offers when blank)
  const dynamicFallbackScenes = buildDynamicEcommerceUgcScenes(frames, {
    productName: cleanProduct,
    category: cleanCategory,
    offerPriceBn: cleanOffer,
    ctaTextBn: cleanCta,
    deliveryNoteBn: cleanDelivery,
    tone: (tone as VoiceTone) || 'commercial',
  });

  let seen = 0;
  const results = frames.map((_f, i) => {
    const analyzed = batchAnalyzed?.[i];
    if (analyzed && analyzed.banglaScript) {
      seen++;
      return analyzed;
    }
    const fallback = dynamicFallbackScenes[i] || dynamicFallbackScenes[0];
    return {
      titleEn: fallback.titleEn,
      titleBn: fallback.titleBn,
      onScreenText: fallback.onScreenText,
      englishSummary: fallback.englishSummary,
      banglaScript: fallback.banglaScript,
      phoneticGuide: fallback.phoneticGuide,
    };
  });

  // "seen": how many scenes were written from the picture itself; the studio tells the user when it is not all of them.
  return Response.json({ scenes: results, seen });
}

async function handleKothaCore(
  req: Request,
  parts: string[]
): Promise<Response> {
  try {
    const route = parts.join('/');
    if (route === 'health' && req.method === 'GET') {
      return Response.json({
        status: 'ok',
        freeEngineReady: true,
        geminiConfigured: Boolean(keyFor(req)),
        timestamp: new Date().toISOString(),
      });
    }

    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed.' }, { status: 405 });
    }

    const raw = await req.text();
    let body: Record<string, any> = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    if (route === 'tts/generate') {
      return await handleKothaTtsGenerate(req, body);
    }
    if (route === 'translate-scene') {
      return await handleKothaTranslateScene(req, body);
    }
    if (route === 'analyze-frames') {
      return await handleKothaAnalyzeFrames(req, body);
    }

    return Response.json({ error: 'Unknown Kotha Studio endpoint.' }, { status: 404 });
  } catch (err: any) {
    return Response.json(
      { error: String(err?.message || 'Kotha Studio request failed.') },
      { status: 500 }
    );
  }
}

export async function handleKotha(req: Request, parts: string[]) {
 const normalized=await studioProviderRequest(req);
 return req.method==='POST' ? idempotentGeneration(normalized,r=>handleKothaCore(r,parts)) : handleKothaCore(normalized,parts);
}
