"use client";

/**
 * GestureTransformLayer: CapCut-style direct manipulation for the preview stage, plus extras.
 *
 *  - 1 finger / mouse drag on the clip  -> move
 *  - 2-finger pinch                     -> scale + rotate + move at the same time
 *  - corner handles                     -> scale by distance from the clip centre (correct for every corner)
 *  - rotate handle (below the box)      -> free rotate
 *  - mouse wheel / trackpad pinch       -> zoom around the cursor
 *  - double-tap / double-click          -> reset to fit (centre, 100%, 0deg)
 *  - magnetic snapping                  -> centre lines, 100% scale, 0/90/180/270deg (+ light haptic tick)
 *  - live HUD                           -> "125% · 15°" while you work
 *
 * Pure UI: it never touches editor state directly. The parent decides whether a change edits the
 * base transform or records keyframes (Motion Record).
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface GestureTransform {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
}

export type GesturePhase = "start" | "move" | "end";

interface Props {
  value: GestureTransform;
  onChange: (next: GestureTransform, phase: GesturePhase) => void;
  /** Show the selection box + handles. When false, a tap selects (asks the parent to show handles). */
  selected: boolean;
  onSelect: () => void;
  /** While true the box glows red: gestures are being recorded as keyframes. */
  recording?: boolean;
  minZoom?: number;
  maxZoom?: number;
  maxPan?: number;
}

const SNAP_PX = 6;
const SNAP_DEG = 4;
const SNAP_ZOOM = 0.03;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const normDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

type Drag =
  | { kind: "move"; sx: number; sy: number; start: GestureTransform }
  | { kind: "scale"; cx: number; cy: number; startDist: number; start: GestureTransform }
  | { kind: "rotate"; cx: number; cy: number; startAngle: number; start: GestureTransform }
  | { kind: "pinch"; startDist: number; startAngle: number; mx: number; my: number; start: GestureTransform };

export default function GestureTransformLayer({
  value,
  onChange,
  selected,
  onSelect,
  recording = false,
  minZoom = 0.2,
  maxZoom = 4,
  maxPan = 250,
}: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hud, setHud] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<Drag | null>(null);
  const valueRef = useRef(value);
  /** last value this layer emitted during a gesture (props lag one render behind fast pointer events) */
  const lastRef = useRef<GestureTransform | null>(null);
  valueRef.current = active.current && lastRef.current ? lastRef.current : value;
  const lastSnap = useRef("");
  const lastTap = useRef(0);

  useLayoutEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const centre = useCallback(() => {
    const r = layerRef.current!.getBoundingClientRect();
    const v = valueRef.current;
    return { cx: r.left + r.width / 2 + v.x, cy: r.top + r.height / 2 + v.y };
  }, []);

  /* handles sit just inside the box so the stage overflow-hidden never clips them */
  /** Snap + clamp, update guides/HUD, emit. */
  const emit = useCallback(
    (raw: GestureTransform, phase: GesturePhase) => {
      let { x, y, zoom, rotation } = raw;
      const snapV = Math.abs(x) <= SNAP_PX;
      const snapH = Math.abs(y) <= SNAP_PX;
      if (snapV) x = 0;
      if (snapH) y = 0;
      if (Math.abs(zoom - 1) <= SNAP_ZOOM) zoom = 1;
      const nearest = Math.round(rotation / 90) * 90;
      const snapR = Math.abs(rotation - nearest) <= SNAP_DEG;
      if (snapR) rotation = nearest;
      x = Math.round(clamp(x, -maxPan, maxPan));
      y = Math.round(clamp(y, -maxPan, maxPan));
      zoom = parseFloat(clamp(zoom, minZoom, maxZoom).toFixed(3));
      rotation = Math.round(normDeg(rotation) * 10) / 10;

      const snapKey = `${snapV}${snapH}${snapR}${zoom === 1}`;
      if (phase === "move" && snapKey !== lastSnap.current && (snapV || snapH || snapR || zoom === 1)) {
        try {
          navigator.vibrate?.(8);
        } catch {}
      }
      lastSnap.current = snapKey;
      const out = { x, y, zoom, rotation };
      lastRef.current = phase === "end" ? null : out;
      valueRef.current = out;
      setGuides({ v: snapV && phase !== "end", h: snapH && phase !== "end" });
      setHud(phase === "end" ? null : `${Math.round(zoom * 100)}% · ${Math.round(rotation)}°`);
      onChange(out, phase);
    },
    [onChange, minZoom, maxZoom, maxPan]
  );

  const beginTwoFinger = () => {
    const [a, b] = Array.from(pointers.current.values());
    drag.current = {
      kind: "pinch",
      startDist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      startAngle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
      start: { ...valueRef.current },
    };
  };

  const onPointerDown = (e: React.PointerEvent, kind: "move" | "scale" | "rotate" = "move") => {
    e.stopPropagation();
    if (!selected) {
      onSelect();
      return;
    }
    // double-tap / double-click on the clip -> reset to fit
    if (kind === "move" && e.isPrimary) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        emit({ x: 0, y: 0, zoom: 1, rotation: 0 }, "start");
        emit({ x: 0, y: 0, zoom: 1, rotation: 0 }, "end");
        return;
      }
      lastTap.current = now;
    }
    try {
      layerRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      /* capture can fail for a pointer the browser no longer tracks; gestures still work */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const start = { ...valueRef.current };
    if (pointers.current.size >= 2) {
      beginTwoFinger();
    } else if (kind === "scale") {
      const { cx, cy } = centre();
      drag.current = { kind, cx, cy, startDist: Math.max(1, Math.hypot(e.clientX - cx, e.clientY - cy)), start };
    } else if (kind === "rotate") {
      const { cx, cy } = centre();
      drag.current = { kind, cx, cy, startAngle: (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI, start };
    } else {
      drag.current = { kind: "move", sx: e.clientX, sy: e.clientY, start };
    }
    if (!active.current) {
      active.current = true;
      emit(start, "start");
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !drag.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (d.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = Array.from(pointers.current.values());
      const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      emit(
        {
          x: d.start.x + (mx - d.mx),
          y: d.start.y + (my - d.my),
          zoom: d.start.zoom * (dist / d.startDist),
          rotation: d.start.rotation + normDeg(ang - d.startAngle),
        },
        "move"
      );
    } else if (d.kind === "move") {
      emit({ ...d.start, x: d.start.x + (e.clientX - d.sx), y: d.start.y + (e.clientY - d.sy) }, "move");
    } else if (d.kind === "scale") {
      const dist = Math.hypot(e.clientX - d.cx, e.clientY - d.cy);
      emit({ ...d.start, zoom: d.start.zoom * (dist / d.startDist) }, "move");
    } else if (d.kind === "rotate") {
      const ang = (Math.atan2(e.clientY - d.cy, e.clientX - d.cx) * 180) / Math.PI;
      emit({ ...d.start, rotation: d.start.rotation + normDeg(ang - d.startAngle) }, "move");
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 1) {
      // pinch -> one finger left: continue as a move from here, no jump
      const [p] = Array.from(pointers.current.values());
      drag.current = { kind: "move", sx: p.x, sy: p.y, start: { ...valueRef.current } };
      return;
    }
    if (pointers.current.size === 0 && active.current) {
      active.current = false;
      drag.current = null;
      emit(valueRef.current, "end");
    }
  };

  // Wheel / trackpad pinch -> zoom around the cursor (needs a non-passive listener to stop page scroll).
  // emit lives in a ref and the end-timer outlives re-renders, so a parent re-render mid-scroll cannot drop the commit.
  const emitRef = useRef(emit);
  emitRef.current = emit;
  const wheelEndTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    const emit = (v: GestureTransform, phase: GesturePhase) => emitRef.current(v, phase);
    const onWheel = (e: WheelEvent) => {
      if (!selected) return;
      e.preventDefault();
      const v = valueRef.current;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const nextZoom = clamp(v.zoom * factor, minZoom, maxZoom);
      const r = el.getBoundingClientRect();
      // keep the point under the cursor still
      const px = e.clientX - (r.left + r.width / 2) - v.x;
      const py = e.clientY - (r.top + r.height / 2) - v.y;
      const k = nextZoom / v.zoom;
      if (!active.current) {
        active.current = true;
        emit(v, "start");
      }
      emit({ ...v, zoom: nextZoom, x: v.x - px * (k - 1), y: v.y - py * (k - 1) }, "move");
      if (wheelEndTimer.current) clearTimeout(wheelEndTimer.current);
      wheelEndTimer.current = setTimeout(() => {
        active.current = false;
        emit(valueRef.current, "end");
      }, 180);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [selected, minZoom, maxZoom]);

  // Selection box follows the real clip transform
  const bw = size.w * value.zoom;
  const bh = size.h * value.zoom;
  const boxColor = recording ? "rgba(248,113,113,0.95)" : "rgba(255,255,255,0.9)";
  const handle = "absolute w-4 h-4 md:w-3 md:h-3 rounded-full bg-white border border-black shadow pointer-events-auto";

  return (
    <div
      ref={layerRef}
      className="absolute inset-0 z-10 select-none"
      style={{ touchAction: "none" }}
      onPointerDown={e => onPointerDown(e, "move")}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      data-testid="gesture-transform-layer"
    >
      {guides.v && <div className="absolute top-0 bottom-0 left-1/2 w-px bg-fuchsia-400/90 pointer-events-none" />}
      {guides.h && <div className="absolute left-0 right-0 top-1/2 h-px bg-fuchsia-400/90 pointer-events-none" />}

      {selected && size.w > 0 && (
        <div
          className="absolute pointer-events-none"
          style={{
            left: size.w / 2 + value.x - bw / 2,
            top: size.h / 2 + value.y - bh / 2,
            width: bw,
            height: bh,
            transform: `rotate(${value.rotation}deg)`,
            border: `1.5px solid ${boxColor}`,
            boxShadow: recording ? "0 0 18px rgba(248,113,113,0.55)" : "0 0 0 1px rgba(0,0,0,0.35)",
          }}
        >
          {(["top-0.5 left-0.5 cursor-nwse-resize",
            "top-0.5 right-0.5 cursor-nesw-resize",
            "bottom-0.5 left-0.5 cursor-nesw-resize",
            "bottom-0.5 right-0.5 cursor-nwse-resize"] as const).map(pos => (
            <div key={pos} className={`${handle} ${pos}`} onPointerDown={e => onPointerDown(e, "scale")} />
          ))}
          {/* rotate handle */}
          <div
            className="absolute left-1/2 bottom-2 -translate-x-1/2 w-7 h-7 rounded-full bg-white/95 text-black text-[13px] leading-7 text-center shadow pointer-events-auto cursor-grab"
            onPointerDown={e => onPointerDown(e, "rotate")}
            title="Rotate"
          >
            ⟳
          </div>
        </div>
      )}

      {hud && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[11px] font-mono text-cyan-200 pointer-events-none">
          {recording ? "● REC · " : ""}
          {hud}
        </div>
      )}
    </div>
  );
}
