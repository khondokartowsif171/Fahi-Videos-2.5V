// Server side of "one login": the Aura account service says who holds the Aura cookie. No key of ours is involved.
const AUTH = 'https://auth.auraajenticai.cloud';

export function cookieValue(header: string | null, name: string): string {
  const hit = (header || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(name + '='));
  return hit ? hit.slice(name.length + 1) : '';
}

export async function whoIsSignedIn(req: Request, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  const token = cookieValue(req.headers.get('cookie'), 'aura_access');
  if (!/^[\w.-]{16,8192}$/.test(token)) return reply(401, { error: 'login' });
  let res: Response;
  try {
    res = await fetchImpl(AUTH + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
  } catch { return reply(503, { error: 'unavailable' }); }
  if ([401, 403, 404].includes(res.status)) return reply(401, { error: 'login' });
  if (!res.ok) return reply(503, { error: 'unavailable' });
  const { user } = await res.json().catch(() => ({ user: null }));
  if (!user?.id || !user.email || user.isActive !== true) return reply(401, { error: 'login' });
  return reply(200, { user: { id: String(user.id), email: String(user.email), name: String(user.name || '') } });
}

// The Aura login lasts 15 minutes and is renewed with a second cookie the browser sends to /api/auth/refresh only.
export async function renewLogin(req: Request, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== (req.headers.get('x-forwarded-host') || req.headers.get('host'))) return Response.json({ ok: false }, { status: 403 });
  const token = cookieValue(req.headers.get('cookie'), 'aura_refresh');
  if (!/^[\w.-]{16,512}$/.test(token)) return Response.json({ ok: false }, { status: 401 });
  let res: Response;
  try {
    res = await fetchImpl(AUTH + '/api/auth/refresh', { method: 'POST', headers: { Cookie: 'aura_refresh=' + token, 'User-Agent': (req.headers.get('user-agent') || 'fahi-videos').slice(0, 300) }, redirect: 'error', signal: AbortSignal.timeout(8000) });
  } catch { return Response.json({ ok: false }, { status: 503 }); }
  const cookies = res.ok ? res.headers.getSetCookie().filter((c) => /^aura_(access|refresh)=/.test(c)) : [];
  if (cookies.length !== 2) return Response.json({ ok: false }, { status: res.status >= 500 ? 503 : 401 });
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  cookies.forEach((c) => headers.append('Set-Cookie', c));
  return Response.json({ ok: true }, { headers });
}
