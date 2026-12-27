import type { NextRequest } from "next/server";

export const SUPABASE_URL = (
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://spkrpwlavvbeooxijubv.supabase.co"
).replace(/\/+$/, "");

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNwa3Jwd2xhdnZiZW9veGlqdWJ2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI5NTIwODQsImV4cCI6MjEwODUyODA4NH0.cMOHFmKwBYw4hDbLu6Q4EwRB7pXIT9V2D9A42lq2J2A";

const ADMIN_EMAILS = new Set([
  "ceo@auraajenticai.cloud",
  "auraajenticai@gmail.com",
]);

export interface AdminCaller {
  email: string;
  jwt: string;
}

/**
 * The caller must hold a valid Supabase login that belongs to an admin.
 * Only app_metadata may grant the role: a user can edit their own user_metadata.
 */
export async function authorizeAdminRequest(
  req: NextRequest
): Promise<AdminCaller | null> {
  const match = /^Bearer\s+(.+)$/i.exec((req.headers.get("authorization") || "").trim());
  const jwt = match?.[1]?.trim();
  if (!jwt || jwt === SUPABASE_ANON_KEY) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const user = await res.json();
    const email = String(user?.email || "").trim().toLowerCase();
    const role = String(user?.app_metadata?.role || "").trim().toLowerCase();
    if (!email || (!ADMIN_EMAILS.has(email) && role !== "admin")) return null;
    return { email, jwt };
  } catch {
    return null;
  }
}
