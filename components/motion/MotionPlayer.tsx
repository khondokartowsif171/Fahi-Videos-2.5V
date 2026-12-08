"use client";

/**
 * Fahi Motion player + exporter (Apache-2.0).
 * Renders a Fahi Motion spec on <canvas> and records the video in the
 * creator's own browser (MediaRecorder) — no server render, no upload.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MOTION_EXAMPLE,
  MOTION_SIZES,
  MOTION_TEMPLATES,
  MOTION_THEMES,
  decodeMotionSpecAny,
  encodeMotionSpec,
  normalizeMotionSpec,
} from "../../lib/fahi-motion/spec";
import { renderMotionFrame } from "../../lib/fahi-motion/engine";

const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
};

function pickMime(): { mime: string; ext: string } {
  const cands = [
    { mime: "video/mp4;codecs=avc1.640028", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9", ext: "webm" },
    { mime: "video/webm;codecs=vp8", ext: "webm" },
    { mime: "video/webm", ext: "webm" },
  ];
  if (typeof MediaRecorder === "undefined") return { mime: "", ext: "" };
  return cands.find(c => MediaRecorder.isTypeSupported(c.mime)) || { mime: "", ext: "webm" };
}

export default function MotionPlayer({ fontFamily }: { fontFamily: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rawSpec, setRawSpec] = useState<any>(MOTION_EXAMPLE);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(MOTION_EXAMPLE, null, 2));
  const [jsonError, setJsonError] = useState("");
  const [fromLink, setFromLink] = useState(false);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fontReady, setFontReady] = useState(false);
  const [exporting, setExporting] = useState<null | number>(null);
  const [exportMsg, setExportMsg] = useState("");
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);
  const images = useRef(new Map<string, CanvasImageSource>());
  const [imgTick, setImgTick] = useState(0);
  const tRef = useRef(0);
  const raf = useRef<number | null>(null);

  const { spec, warnings, errors } = useMemo(() => normalizeMotionSpec(rawSpec), [rawSpec]);
  const size = MOTION_SIZES[spec.format];

  // load spec from the share link (#s=...)
  useEffect(() => {
    const read = async () => {
      const m = /[#&]s=([^&]+)/.exec(window.location.hash);
      if (!m) return;
      try {
        const parsed = await decodeMotionSpecAny(decodeURIComponent(m[1]));
        setRawSpec(parsed);
        setJsonText(JSON.stringify(parsed, null, 2));
        setFromLink(true);
        tRef.current = 0;
        setT(0);
      } catch {
        setJsonError("লিংকের স্পেকটা পড়া গেল না (link spec could not be decoded)");
      }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // fonts must be loaded before the canvas measures Bangla text
  useEffect(() => {
    let alive = true;
    const fam = fontFamily.split(",")[0].trim();
    Promise.all([400, 500, 600, 700].map(w => document.fonts.load(`${w} 40px ${fam}`, "অরা Aura")))
      .catch(() => undefined)
      .then(() => alive && setFontReady(true));
    return () => {
      alive = false;
    };
  }, [fontFamily]);

  // preload product images (CORS-safe so export still works)
  useEffect(() => {
    spec.scenes.forEach(sc => {
      const url = sc.props?.imageUrl;
      if (!url || images.current.has(url)) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        images.current.set(url, img);
        setImgTick(x => x + 1);
      };
      img.src = url;
    });
  }, [spec]);

  const draw = useCallback(
    (time: number) => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      renderMotionFrame(ctx, spec, time, { fontFamily, images: images.current });
    },
    [spec, fontFamily]
  );

  // redraw on any change while paused
  useEffect(() => {
    if (!playing) draw(tRef.current);
  }, [draw, playing, fontReady, imgTick, size.w, size.h]);

  // playback loop
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      let nt = tRef.current + dt;
      if (nt >= spec.totalDuration) nt = 0; // loop
      tRef.current = nt;
      draw(nt);
      setT(nt);
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [playing, draw, spec.totalDuration]);

  const seek = (v: number) => {
    tRef.current = v;
    setT(v);
    draw(v);
  };

  const applyJson = (text: string) => {
    setJsonText(text);
    try {
      const parsed = JSON.parse(text);
      setRawSpec(parsed);
      setJsonError("");
    } catch (e: any) {
      setJsonError("JSON ভুল: " + (e?.message || ""));
    }
  };

  const shareLink = () => {
    const url = `${window.location.origin}/motion#s=${encodeMotionSpec(rawSpec)}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
    window.history.replaceState(null, "", url);
  };

  const exportVideo = async () => {
    const c = canvasRef.current;
    if (!c || exporting !== null) return;
    const { mime, ext } = pickMime();
    if (!mime || typeof c.captureStream !== "function") {
      setExportMsg("এই ব্রাউজারে এক্সপোর্ট হয় না — Chrome/Edge ব্যবহার করুন (export not supported here)");
      return;
    }
    setPlaying(false);
    setExportMsg("");
    const fps = 30;
    const stream = c.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise<void>(res => (rec.onstop = () => res()));
    draw(0);
    rec.start(250);
    const total = spec.totalDuration;
    const t0 = performance.now();
    setExporting(0);
    await new Promise<void>(resolve => {
      const tick = () => {
        const el = (performance.now() - t0) / 1000;
        const tt = Math.min(total, el);
        draw(tt);
        setExporting(tt / total);
        if (el >= total + 0.15) return resolve();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rec.stop();
    await done;
    const blob = new Blob(chunks, { type: mime.split(";")[0] });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const name = (spec.title || "fahi-motion").replace(/[^\wঀ-৿-]+/g, "-").slice(0, 40);
    a.download = `${name}-${spec.format.replace(":", "x")}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setExporting(null);
    setExportMsg(`✓ ডাউনলোড হয়েছে (${(blob.size / 1e6).toFixed(1)} MB, ${ext.toUpperCase()})`);
    seek(0);
  };

  const portrait = size.h > size.w;
  const sceneIdx = spec.scenes.findIndex(s => t < s.start + s.duration);

  return (
    <div className="min-h-screen bg-[#05070d] text-slate-100" style={{ fontFamily }}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 md:px-8">
        <div>
          <h1 className="text-lg font-bold md:text-xl">
            Fahi Motion <span className="text-cyan-400">· মোশন স্টুডিও</span>
          </h1>
          <p className="text-xs text-slate-400">
            AI লেখে ছোট্ট JSON → আপনার ব্রাউজারেই ভিডিও তৈরি। সার্ভার লাগে না, ফ্রি, Apache-2.0।
          </p>
        </div>
        <a href="/mcp-config" className="rounded-full border border-cyan-400/40 px-3 py-1.5 text-xs text-cyan-300 hover:bg-cyan-400/10">
          Claude / MCP দিয়ে বানান →
        </a>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 p-4 md:grid-cols-[minmax(0,1fr)_380px] md:p-8">
        <section className="flex flex-col items-center gap-3">
          <div
            className="relative overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl shadow-cyan-500/10"
            style={{ width: portrait ? "min(100%, 400px)" : "100%", aspectRatio: `${size.w} / ${size.h}` }}
          >
            <canvas
              ref={canvasRef}
              width={size.w}
              height={size.h}
              className="h-full w-full"
              onClick={() => setPlaying(p => !p)}
              aria-label="Fahi Motion preview"
            />
            {!playing && exporting === null && (
              <button
                onClick={() => setPlaying(true)}
                className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-2xl text-black shadow-lg"
                aria-label="Play"
              >
                ▶
              </button>
            )}
            {exporting !== null && (
              <div className="absolute inset-x-0 bottom-0 bg-black/70 p-2 text-center text-xs">
                ভিডিও তৈরি হচ্ছে… {Math.round(exporting * 100)}% — ট্যাবটা খোলা রাখুন
              </div>
            )}
          </div>

          <div className="flex w-full max-w-[600px] items-center gap-3">
            <button
              onClick={() => setPlaying(p => !p)}
              disabled={exporting !== null}
              className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20 disabled:opacity-40"
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? "❚❚" : "▶"}
            </button>
            <input
              type="range"
              min={0}
              max={spec.totalDuration}
              step={0.01}
              value={t}
              onChange={e => {
                setPlaying(false);
                seek(Number(e.target.value));
              }}
              className="flex-1 accent-cyan-400"
              aria-label="Seek"
            />
            <span className="w-24 text-right font-mono text-xs text-slate-400">
              {fmt(t)} / {fmt(spec.totalDuration)}
            </span>
          </div>

          <div className="flex w-full max-w-[600px] flex-wrap gap-2">
            {spec.scenes.map((s, i) => (
              <button
                key={i}
                onClick={() => {
                  setPlaying(false);
                  seek(s.start + 0.01);
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs ${
                  i === sceneIdx ? "border-cyan-400 bg-cyan-400/15 text-cyan-200" : "border-white/10 text-slate-400 hover:border-white/30"
                }`}
              >
                {i + 1}. {s.template} · {s.duration}s
              </button>
            ))}
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="mb-3 grid grid-cols-3 gap-2">
              {(["9:16", "1:1", "16:9"] as const).map(fmtId => (
                <button
                  key={fmtId}
                  onClick={() => {
                    const next = { ...rawSpec, format: fmtId };
                    setRawSpec(next);
                    setJsonText(JSON.stringify(next, null, 2));
                  }}
                  className={`rounded-lg border py-2 text-sm ${
                    spec.format === fmtId ? "border-cyan-400 bg-cyan-400/15 text-cyan-200" : "border-white/10 text-slate-300"
                  }`}
                >
                  {fmtId}
                </button>
              ))}
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              {Object.entries(MOTION_THEMES).map(([id, th]) => (
                <button
                  key={id}
                  title={id}
                  aria-label={`theme ${id}`}
                  onClick={() => {
                    const next = { ...rawSpec, theme: id };
                    setRawSpec(next);
                    setJsonText(JSON.stringify(next, null, 2));
                  }}
                  className={`h-9 w-9 rounded-full border-2 ${rawSpec.theme === id ? "border-white" : "border-transparent"}`}
                  style={{ background: `linear-gradient(135deg, ${th.accent}, ${th.accent2})` }}
                />
              ))}
            </div>
            <button
              onClick={exportVideo}
              disabled={exporting !== null || errors.length > 0}
              className="w-full rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-500 py-3 text-base font-bold text-black disabled:opacity-40"
            >
              {exporting !== null ? `তৈরি হচ্ছে ${Math.round(exporting * 100)}%` : "⬇ ভিডিও এক্সপোর্ট (ফ্রি)"}
            </button>
            {exportMsg && <p className="mt-2 text-xs text-emerald-300">{exportMsg}</p>}
            <button
              onClick={shareLink}
              className="mt-2 w-full rounded-xl border border-white/15 py-2 text-sm text-slate-200 hover:bg-white/5"
            >
              {copied ? "✓ লিংক কপি হয়েছে" : "🔗 শেয়ার লিংক কপি করুন"}
            </button>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              এক্সপোর্ট চলে আপনার ডিভাইসে, রিয়েল-টাইমে ({fmt(spec.totalDuration)})। Chrome/Edge-এ MP4, বাকিগুলোতে WebM।
            </p>
          </div>

          {(errors.length > 0 || warnings.length > 0 || jsonError) && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">
              {jsonError && <p>⚠ {jsonError}</p>}
              {errors.map((e, i) => (
                <p key={"e" + i}>✕ {e}</p>
              ))}
              {warnings.map((w, i) => (
                <p key={"w" + i}>• {w}</p>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <button onClick={() => setShowJson(s => !s)} className="flex w-full items-center justify-between text-sm font-semibold">
              <span>স্পেক (JSON) {fromLink ? "· লিংক থেকে" : "· উদাহরণ"}</span>
              <span className="text-slate-500">{showJson ? "▲" : "▼"}</span>
            </button>
            {showJson && (
              <textarea
                value={jsonText}
                onChange={e => applyJson(e.target.value)}
                spellCheck={false}
                className="mt-3 h-80 w-full rounded-lg border border-white/10 bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-slate-200"
              />
            )}
            <div className="mt-3 text-[11px] text-slate-500">
              টেমপ্লেট: {Object.keys(MOTION_TEMPLATES).join(" · ")}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
