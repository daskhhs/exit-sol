"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type CurvePoint = { x: number; keep: number }; // x: % of bag sold at once, keep: % of value kept
export type CurveMark = { key: string; x: number; label: string };

const PAD = { l: 44, r: 12, t: 14, b: 28 };

/** Fritsch–Carlson monotone cubic so the curve never wiggles between quotes. */
function monotone(pts: CurvePoint[]) {
  const n = pts.length;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x);
    m.push((pts[i + 1].keep - pts[i].keep) / (dx[i] || 1));
  }
  const t: number[] = [m[0] ?? 0];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2] ?? 0);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  const at = (x: number) => {
    if (x <= pts[0].x) return pts[0].keep;
    if (x >= pts[n - 1].x) return pts[n - 1].keep;
    let i = 0;
    while (i < n - 2 && x > pts[i + 1].x) i++;
    const h = dx[i];
    const u = (x - pts[i].x) / h;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
    const h10 = u ** 3 - 2 * u ** 2 + u;
    const h01 = -2 * u ** 3 + 3 * u ** 2;
    const h11 = u ** 3 - u ** 2;
    return h00 * pts[i].keep + h10 * h * t[i] + h01 * pts[i + 1].keep + h11 * h * t[i + 1];
  };
  return at;
}

export function ExitCurve({
  points,
  marks,
  selected,
  onPick,
  bagUsd,
}: {
  points: CurvePoint[];
  marks: CurveMark[];
  selected: string;
  onPick: (key: string) => void;
  bagUsd: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Draw at the real pixel width so labels stay readable on phones.
  const [W, setW] = useState(640);
  const H = W < 480 ? 180 : 220;
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { at, yMin, path, area } = useMemo(() => {
    const pts = [...points].sort((a, b) => a.x - b.x);
    const at = monotone(pts);
    const lowest = Math.min(...pts.map((p) => p.keep));
    const yMin = Math.max(0, Math.floor((lowest - 2) / 5) * 5);
    const sx = (x: number) => PAD.l + (x / 100) * (W - PAD.l - PAD.r);
    const sy = (k: number) => PAD.t + ((100 - k) / (100 - yMin || 1)) * (H - PAD.t - PAD.b);
    let d = "";
    for (let i = 0; i <= 100; i++) d += `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(at(i)).toFixed(1)}`;
    const area = `${d}L${sx(100)},${sy(100)}L${sx(0)},${sy(100)}Z`;
    return { at, yMin, path: d, area };
  }, [points, W, H]);

  const sx = (x: number) => PAD.l + (x / 100) * (W - PAD.l - PAD.r);
  const sy = (k: number) => PAD.t + ((100 - k) / (100 - yMin || 1)) * (H - PAD.t - PAD.b);

  const focusX = hover ?? marks.find((m) => m.key === selected)?.x ?? 100;
  const focusKeep = at(focusX);

  const move = (clientX: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((clientX - r.left) / r.width) * W;
    const x = Math.max(0.5, Math.min(100, ((px - PAD.l) / (W - PAD.l - PAD.r)) * 100));
    setHover(x);
  };

  const usd0 = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

  return (
    <figure className="curve" ref={boxRef}>
      <figcaption className="curve-read" aria-live="polite">
        Sell <b>{focusX >= 99.5 ? "all of it" : `${focusX < 10 ? focusX.toFixed(1) : Math.round(focusX)}%`}</b>
        <span className="curve-usd"> ({usd0((bagUsd * focusX) / 100)})</span> in one go and you keep{" "}
        <b className={focusKeep >= 98 ? "t-ok" : focusKeep >= 90 ? "t-warn" : "t-bad"}>{focusKeep.toFixed(1)}%</b> of it.
      </figcaption>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="curve-svg"
        role="img"
        aria-label="How much of the value you keep, by how much you sell at once"
        onPointerMove={(e) => move(e.clientX)}
        onPointerDown={(e) => move(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {[100, (100 + yMin) / 2, yMin].map((k) => (
          <g key={k}>
            <line x1={PAD.l} x2={W - PAD.r} y1={sy(k)} y2={sy(k)} className="grid" />
            <text x={PAD.l - 8} y={sy(k) + 4} className="axis" textAnchor="end">
              {Math.round(k)}%
            </text>
          </g>
        ))}
        <text x={PAD.l} y={H - 8} className="axis">
          A little
        </text>
        <text x={W - PAD.r} y={H - 8} className="axis" textAnchor="end">
          All of it
        </text>

        <path d={area} className="loss-area" />
        <path d={path} className="curve-line" pathLength={1} />

        <g className={hover === null ? "focus glide" : "focus"} style={{ transform: `translate(${sx(focusX)}px, 0)` }}>
          <line x1={0} x2={0} y1={PAD.t} y2={H - PAD.b} className="focus-line" />
        </g>
        <g
          className={hover === null ? "focus glide" : "focus"}
          style={{ transform: `translate(${sx(focusX)}px, ${sy(focusKeep)}px)` }}
        >
          <circle cx={0} cy={0} r={5} className="focus-dot" />
        </g>

        {marks.map((m) => (
          <g
            key={m.key}
            className={`cmark ${m.key === selected ? "on" : ""}`}
            onClick={() => onPick(m.key)}
            style={{ cursor: "pointer" }}
          >
            <circle cx={sx(m.x)} cy={sy(at(m.x))} r={m.key === selected ? 7 : 5} />
          </g>
        ))}
      </svg>
      <p className="curve-cap">Drag across the curve. The red is what slippage takes.</p>
    </figure>
  );
}
