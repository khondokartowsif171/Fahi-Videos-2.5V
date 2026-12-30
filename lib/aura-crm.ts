'use client';
// The join with the Aura CRM (client.auraajenticai.cloud). Opened inside the CRM, Fahi asks the CRM page who is signed in;
// in its own tab it asks the Aura login. A finished video is handed to the CRM page in the browser, nothing is stored.
import { getCurrentUser, SESSION_STORAGE_KEY, upsertAdminUserRecord, type FahiUser } from './supabase-client';

export const CRM_ORIGIN = 'https://client.auraajenticai.cloud';
const SIGNED_OUT = 'fahi_aura_signed_out';
const insideAPage = () => typeof window !== 'undefined' && window.parent !== window;

// Who may use the Aura answer: nobody signed in yet, or somebody who came in through Aura before.
// A person who signed in to Fahi by themselves stays signed in.
export function nextUser(current: FahiUser | null, aura: { id: string; email: string; name?: string } | null): FahiUser | null {
  if (current && current.provider !== 'aura') return current;
  if (!aura?.email) return null;
  const email = aura.email.trim().toLowerCase();
  return { id: aura.id, email, name: aura.name?.trim() || email.split('@')[0], provider: 'aura' };
}
function apply(aura: { id: string; email: string; name?: string } | null) {
  const current = getCurrentUser(), next = nextUser(current, aura);
  if (current?.email === next?.email && current?.name === next?.name) return;
  if (next) { localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next)); upsertAdminUserRecord(next, true); }
  else localStorage.removeItem(SESSION_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent('fahi-user-auth-change', { detail: { user: next } }));
}

async function askAuraLogin() {
  if (sessionStorage.getItem(SIGNED_OUT)) return;
  let res = await fetch('/api/account', { cache: 'no-store' });
  if (res.status === 401) {
    const renewed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (renewed.ok || renewed.status === 401) res = await fetch('/api/account', { cache: 'no-store' });
    else return;
  }
  if (res.ok) apply((await res.json()).user);
  else if (res.status === 401) apply(null);
}

export function followAuraLogin(): () => void {
  let answered = false;
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== CRM_ORIGIN || e.source !== window.parent || e.data?.type !== 'aura:account') return;
    answered = true;
    apply(e.data.user || null);
  };
  const ask = () => { if (!answered) void askAuraLogin().catch(() => {}); };
  if (!insideAPage()) { ask(); return () => {}; }
  window.addEventListener('message', onMessage);
  window.parent.postMessage({ type: 'fahi:hello' }, CRM_ORIGIN);
  const timer = setTimeout(ask, 2500); // opened inside another Aura page
  return () => { window.removeEventListener('message', onMessage); clearTimeout(timer); };
}

export function auraLoginUrl() {
  sessionStorage.removeItem(SIGNED_OUT);
  return 'https://auth.auraajenticai.cloud/login?next=' + encodeURIComponent(location.origin + '/');
}
export const rememberSignOut = () => { try { sessionStorage.setItem(SIGNED_OUT, '1'); } catch {} };

// Hands the video to the CRM's own YouTube form. Inside the CRM it goes to the page around us; otherwise a CRM tab opens
// and gets the video as soon as it says it is ready (after its login, if one is needed).
export function sendVideoToCrm(file: File): Promise<void> {
  const inCrm = insideAPage() && (location.ancestorOrigins ? location.ancestorOrigins[0] === CRM_ORIGIN : document.referrer.startsWith(CRM_ORIGIN));
  const target = inCrm ? window.parent : window.open(CRM_ORIGIN + '/?from=fahi', 'aura-crm');
  if (!target) return Promise.reject(new Error('The browser blocked the CRM tab. Allow pop-ups for this page and press again.'));
  return new Promise((resolve, reject) => {
    const end = (error?: string) => { window.removeEventListener('message', onMessage); clearTimeout(timer); if (error) reject(new Error(error)); else resolve(); };
    const send = () => target.postMessage({ type: 'fahi:video', file }, CRM_ORIGIN);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== CRM_ORIGIN || e.source !== target) return;
      if (e.data?.type === 'aura:ready') send();
      if (e.data?.type === 'aura:video-received') end();
    };
    window.addEventListener('message', onMessage);
    const timer = setTimeout(() => end('The CRM did not answer. Open the CRM, sign in, and press again.'), inCrm ? 8000 : 5 * 60_000);
    if (inCrm) send();
  });
}
