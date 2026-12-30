'use client';
import { useEffect, useState } from 'react';
import { sendVideoToCrm } from '@/lib/aura-crm';

const button = 'rounded border border-cyan-500/40 px-2 py-1 text-cyan-200 hover:bg-cyan-500/10 disabled:opacity-60';

// Under a finished video: post it from the CRM (YouTube), or share it to an app on the phone (Facebook, Instagram, WhatsApp).
export default function PostVideo({ source, name }: { source: string; name: string }) {
  const [file, setFile] = useState<File | null>(null), [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void fetch(source).then((r) => r.blob()).then((blob) => {
      if (!live) return;
      const type = (blob.type || (name.endsWith('.webm') ? 'video/webm' : 'video/mp4')).split(';')[0];
      const made = new File([blob], name, { type });
      setFile(made);
      setCanShare(matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [made] })));
    }).catch(() => {});
    return () => { live = false; };
  }, [source, name]);
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true); setNote(''); setError('');
    try { await work(); setNote(done); }
    catch (e) { if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : 'This did not work. Try again.'); }
    finally { setBusy(false); }
  };
  if (!file) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className={button} disabled={busy} onClick={() => run(() => sendVideoToCrm(file), 'The video is in the CRM. Press Publish there.')}>
        {busy ? 'Sending…' : 'Post from CRM (YouTube)'}
      </button>
      {canShare && (
        <button type="button" className={button} disabled={busy} onClick={() => run(() => navigator.share({ files: [file] }), '')}>
          Share to Facebook, Instagram…
        </button>
      )}
      {note && <span role="status" className="text-emerald-300">{note}</span>}
      {error && <span role="alert" className="text-red-300">{error}</span>}
    </span>
  );
}
