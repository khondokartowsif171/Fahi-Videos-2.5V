import { isEmbedded } from './studio-client';
/**
 * lib/ai-client.ts
 * 
 * Centralized AI request helper for Fahi-Videos.
 * Automatically routes through n8n webhook if configured,
 * otherwise calls Gemini API directly.
 * 
 * Settings stored in localStorage:
 *   fahi_gemini_api_key  — user's personal Gemini key (optional)
 *   fahi_n8n_webhook_url — n8n webhook URL (optional)
 *   fahi_use_n8n         — "true" | "false"
 */

export interface AiRequestOptions {
  task: string;
  prompt?: string;
  model?: string;
  [key: string]: unknown;
}

export interface AiResponse {
  text?: string;
  error?: string;
  via?: "n8n" | "direct";
  [key: string]: unknown;
}

/**
 * Get configured headers for API calls (the visitor's own Gemini key, if any)
 */
export function getAiHeaders(): Record<string, string> {
  if (isEmbedded) return {"Content-Type":"application/json"};
  const geminiKey =
    typeof window !== "undefined"
      ? localStorage.getItem("fahi_gemini_api_key") || ""
      : "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (geminiKey) {
    headers["x-gemini-api-key"] = geminiKey;
  }

  return headers;
}

/**
 * Make an AI request. The server decides whether n8n answers it.
 */
export async function callAi(options: AiRequestOptions): Promise<AiResponse> {
  const headers = getAiHeaders();

  const response = await fetch("/api/gemini/generate", {
    method: "POST",
    headers,
    body: JSON.stringify(options),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || `API error ${response.status}`);
  }

  return { ...data, via: data.via === "n8n" ? "n8n" : "direct" };
}
