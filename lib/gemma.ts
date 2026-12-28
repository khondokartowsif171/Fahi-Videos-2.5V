// Gemma 4 on Cloudflare: free, reads photos and Bangla text in them. Kotha asks it first, so that the Gemini quota is
// left for the voices. The free day (10,000 neurons for the whole account, new at 00:00 UTC) is shared with the shops'
// agents, so the studio stops at its own share of it.
const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const DAY_SHARE = 3000;

export type GemmaPart = { text: string } | { imageDataUrl: string };

let day = '';
let used = 0;
let restUntil = 0;

/** The answer as parsed JSON, or null when Gemma is not set up, resting, or did not answer with JSON. */
export async function askGemma(parts: GemmaPart[], maxTokens: number): Promise<any> {
  const account = process.env.CF_AI_ACCOUNT_ID?.trim();
  const token = process.env.CF_AI_TOKEN?.trim();
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; used = 0; }
  if (!account || !token || used >= DAY_SHARE || Date.now() < restUntil) return null;
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{
          role: 'user',
          content: parts.map((p) => ('text' in p ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: p.imageDataUrl } })),
        }],
        temperature: 0.4,
        max_tokens: maxTokens,
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: AbortSignal.timeout(45000),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      const spent = JSON.stringify(data?.errors || '').includes('4006');
      restUntil = Date.now() + (spent ? 60 : 1) * 60 * 1000;
      return null;
    }
    used += Number(data.result?.usage?.neurons) || 40;
    const answer = String(data.result?.choices?.[0]?.message?.content || '');
    const from = answer.search(/[[{]/);
    return from < 0 ? null : JSON.parse(answer.slice(from, Math.max(answer.lastIndexOf(']'), answer.lastIndexOf('}')) + 1));
  } catch {
    return null;
  }
}
