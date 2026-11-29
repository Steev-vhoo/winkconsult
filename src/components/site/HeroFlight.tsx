"use client";

import { useEffect, useRef, useState } from "react";
import { ICONS } from "@/lib/icons";

/* The aeroplane flies a smooth loop around the hero, leaving a short trail.
   The route is a set of waypoints given as fractions of the hero's size, turned into a
   closed curve and re-measured whenever the hero changes size. Without JavaScript, with
   reduced motion, or in browsers without CSS motion paths, the plane stays parked (.plane). */

// [x, y] as fractions of the hero's width and height, flown in this order.
const ROUTE: [number, number][] = [
  [0.94, 0.12], // top right
  [0.72, 0.05],
  [0.46, 0.09], // across the top, above the headline
  [0.2, 0.05],
  [0.05, 0.16], // left edge
  [0.03, 0.42],
  [0.1, 0.72], // under the buttons
  [0.36, 0.78],
  [0.6, 0.74],
  [0.97, 0.6], // around the photo
  [0.98, 0.34],
];

/** Closed Catmull-Rom spline through the points, as SVG cubic Béziers. */
function loopPath(pts: [number, number][]) {
  const n = pts.length;
  const p = (i: number) => pts[(i + n) % n];
  let d = `M${p(0)[0].toFixed(1)} ${p(0)[1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `${d} Z`;
}

export function HeroFlight() {
  const layer = useRef<HTMLDivElement>(null);
  const [flight, setFlight] = useState<{ d: string; w: number; h: number } | null>(null);

  useEffect(() => {
    const hero = layer.current?.parentElement;
    if (!hero) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!CSS.supports("offset-path", 'path("M0 0 L1 1")')) return;

    const measure = () => {
      if (reduce.matches) return setFlight(null);
      const { width: w, height: h } = hero.getBoundingClientRect();
      if (w < 10 || h < 10) return;
      setFlight({ d: loopPath(ROUTE.map(([x, y]) => [x * w, y * h])), w, h });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hero);
    reduce.addEventListener("change", measure);
    return () => { ro.disconnect(); reduce.removeEventListener("change", measure); };
  }, []);

  return (
    <div ref={layer} className={`hero-flight${flight ? " on" : ""}`} aria-hidden="true">
      {flight && (
        // Keyed by size so the trail and the plane restart together and stay in step.
        <div key={`${Math.round(flight.w)}x${Math.round(flight.h)}`}>
          <svg className="trail" viewBox={`0 0 ${flight.w} ${flight.h}`} preserveAspectRatio="none">
            <path d={flight.d} pathLength={1000} />
          </svg>
          <span className="flyer" style={{ offsetPath: `path("${flight.d}")` }} dangerouslySetInnerHTML={{ __html: ICONS.plane }} />
        </div>
      )}
    </div>
  );
}
