import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GenreId, ParentZone, RhythmPattern } from '../types/rhythm';
import {
  computeConvexHull,
  GENRE_BY_ID,
  GENRE_DEFINITIONS,
} from '../math/genreClusters';
import { resolveZonePattern } from '../math/parentCycle';

interface CycleMapCanvasProps {
  patterns: RhythmPattern[];
  activePattern: RhythmPattern;
  selectedGenre: GenreId | null;
  zones: ParentZone[];
  showGenreClusters: boolean;
  onSelectPattern: (pattern: RhythmPattern) => void;
  onAssignPatternToZone: (zoneIndex: number, pattern: RhythmPattern) => void;
}

const PAD = { left: 46, right: 20, top: 22, bottom: 38 };
const GRID_CELLS = 32;

export const CycleMapCanvas: React.FC<CycleMapCanvasProps> = ({
  patterns,
  activePattern,
  selectedGenre,
  zones,
  showGenreClusters,
  onSelectPattern,
  onAssignPatternToZone,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 720, height: 420 });
  const [hovered, setHovered] = useState<{
    pattern: RhythmPattern;
    screenX: number;
    screenY: number;
  } | null>(null);

  // Build spatial hash for O(1) hover hit-testing even at 4000+ points
  const spatialGrid = useMemo(() => {
    const grid = new Map<number, RhythmPattern[]>();
    for (const p of patterns) {
      const gx = Math.min(GRID_CELLS - 1, Math.max(0, Math.floor(p.features.x * GRID_CELLS)));
      const gy = Math.min(GRID_CELLS - 1, Math.max(0, Math.floor(p.features.y * GRID_CELLS)));
      const key = gy * GRID_CELLS + gx;
      const bucket = grid.get(key);
      if (bucket) bucket.push(p);
      else grid.set(key, [p]);
    }
    return grid;
  }, [patterns]);

  // Precompute convex hulls per genre
  const genreHulls = useMemo(() => {
    const map = new Map<GenreId, { x: number; y: number }[]>();
    for (const g of GENRE_DEFINITIONS) {
      const pts = patterns
        .filter((p) => p.genres.includes(g.id))
        .map((p) => ({ x: p.features.x, y: p.features.y }));
      if (pts.length >= 3) {
        map.set(g.id, computeConvexHull(pts));
      } else {
        map.set(g.id, pts);
      }
    }
    return map;
  }, [patterns]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toCanvasX = (nx: number, w: number) =>
    PAD.left + nx * (w - PAD.left - PAD.right);
  const toCanvasY = (ny: number, h: number) =>
    h - PAD.bottom - ny * (h - PAD.top - PAD.bottom);

  // Main Canvas draw loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const { width, height } = size;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Background
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    bgGrad.addColorStop(0, '#0f1624');
    bgGrad.addColorStop(1, '#080b11');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const plotW = width - PAD.left - PAD.right;
    const plotH = height - PAD.top - PAD.bottom;

    // 2. Coordinate Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const gx = PAD.left + t * plotW;
      const gy = PAD.top + t * plotH;
      ctx.beginPath();
      ctx.moveTo(gx, PAD.top);
      ctx.lineTo(gx, height - PAD.bottom);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(PAD.left, gy);
      ctx.lineTo(width - PAD.right, gy);
      ctx.stroke();
    }

    // Plot border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.strokeRect(PAD.left, PAD.top, plotW, plotH);

    // 3. Genre Cluster Overlays (Convex Hulls / Ellipses)
    if (showGenreClusters) {
      for (const g of GENRE_DEFINITIONS) {
        const isSelected = selectedGenre === g.id;
        const dimmed = selectedGenre !== null && !isSelected;
        const hull = genreHulls.get(g.id) ?? [];

        ctx.save();
        ctx.fillStyle = g.color;
        ctx.strokeStyle = g.color;

        if (hull.length >= 3) {
          // Compute centroid to pad hull outward slightly for visual breathing room
          const cx = hull.reduce((a, p) => a + p.x, 0) / hull.length;
          const cy = hull.reduce((a, p) => a + p.y, 0) / hull.length;
          const expanded = hull.map((p) => {
            const dx = p.x - cx;
            const dy = p.y - cy;
            const dist = Math.hypot(dx, dy) || 1;
            const pad = 0.022;
            return {
              x: toCanvasX(Math.max(0.01, Math.min(0.99, p.x + (dx / dist) * pad)), width),
              y: toCanvasY(Math.max(0.01, Math.min(0.99, p.y + (dy / dist) * pad)), height),
            };
          });

          ctx.beginPath();
          const last = expanded[expanded.length - 1];
          const first = expanded[0];
          ctx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
          for (let i = 0; i < expanded.length; i++) {
            const curr = expanded[i];
            const next = expanded[(i + 1) % expanded.length];
            ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) / 2, (curr.y + next.y) / 2);
          }
          ctx.closePath();

          ctx.globalAlpha = isSelected ? 0.22 : dimmed ? 0.03 : 0.085;
          ctx.fill();
          ctx.globalAlpha = isSelected ? 0.85 : dimmed ? 0.12 : 0.34;
          ctx.lineWidth = isSelected ? 2 : 1;
          ctx.stroke();

          // Label at centroid
          ctx.globalAlpha = isSelected ? 1 : dimmed ? 0.25 : 0.78;
          ctx.font = isSelected
            ? '600 11px "Inter", sans-serif'
            : '500 10px "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lx = toCanvasX(cx, width);
          const ly = toCanvasY(cy, height);
          ctx.fillStyle = '#080b11';
          ctx.fillText(g.shortLabel, lx + 1, ly + 1);
          ctx.fillStyle = g.color;
          ctx.fillText(g.shortLabel, lx, ly);
        } else {
          // Fallback soft anchor ellipse
          const ex = toCanvasX(g.cx, width);
          const ey = toCanvasY(g.cy, height);
          const erx = g.rx * plotW * 0.65;
          const ery = g.ry * plotH * 0.65;
          ctx.beginPath();
          ctx.ellipse(ex, ey, erx, ery, 0, 0, Math.PI * 2);
          ctx.globalAlpha = isSelected ? 0.18 : dimmed ? 0.02 : 0.05;
          ctx.fill();
          ctx.globalAlpha = isSelected ? 0.7 : dimmed ? 0.08 : 0.2;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.globalAlpha = isSelected ? 0.95 : dimmed ? 0.2 : 0.52;
          ctx.font = '500 10px "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = g.color;
          ctx.fillText(g.shortLabel, ex, ey);
        }
        ctx.restore();
      }
    }

    // 4. All Enumerated Pattern Points
    const pointRadius = patterns.length > 2000 ? 2.1 : patterns.length > 500 ? 2.8 : 4.2;

    for (let i = 0; i < patterns.length; i++) {
      const p = patterns[i];
      const px = toCanvasX(p.features.x, width);
      const py = toCanvasY(p.features.y, height);
      const inSelectedGenre =
        selectedGenre === null || p.genres.includes(selectedGenre);
      const gColor = GENRE_BY_ID[p.primaryGenre]?.color ?? '#22d3ee';

      ctx.beginPath();
      ctx.arc(px, py, inSelectedGenre ? pointRadius : pointRadius * 0.75, 0, Math.PI * 2);
      ctx.fillStyle = gColor;
      ctx.globalAlpha = inSelectedGenre ? (selectedGenre ? 0.95 : 0.78) : 0.14;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Parent Zone Markers pinned on Map
    zones.forEach((zone) => {
      const zp = resolveZonePattern(zone, patterns, activePattern);
      const zx = toCanvasX(zp.features.x, width);
      const zy = toCanvasY(zp.features.y, height);

      ctx.save();
      ctx.beginPath();
      ctx.arc(zx, zy, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#080b11';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = zone.color;
      ctx.stroke();

      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = zone.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(zone.id, zx, zy + 0.5);
      ctx.restore();
    });

    // 6. Hovered Point Highlight
    if (hovered) {
      const hx = toCanvasX(hovered.pattern.features.x, width);
      const hy = toCanvasY(hovered.pattern.features.y, height);
      ctx.save();
      ctx.beginPath();
      ctx.arc(hx, hy, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 7. Active Playing Pattern Reticle
    const ax = toCanvasX(activePattern.features.x, width);
    const ay = toCanvasY(activePattern.features.y, height);
    ctx.save();
    // Crosshair lines
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ax, PAD.top);
    ctx.lineTo(ax, height - PAD.bottom);
    ctx.moveTo(PAD.left, ay);
    ctx.lineTo(width - PAD.right, ay);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer glow ring
    ctx.beginPath();
    ctx.arc(ax, ay, 11, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Bright center core
    ctx.beginPath();
    ctx.arc(ax, ay, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 8. Axis Labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('対称 / 2^n', PAD.left, height - 14);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('X: 非対称性・ポリリズム度 / log(LCM) →', PAD.left + plotW / 2, height - 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('異質周期 / 巨大LCM', width - PAD.right, height - 14);

    // Y-axis rotated label
    ctx.save();
    ctx.translate(15, PAD.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('Y: 休符「間」・シンコペーション密度 →', 0, 0);
    ctx.restore();

    ctx.restore();
  }, [size, patterns, activePattern, selectedGenre, zones, showGenreClusters, genreHulls, hovered]);

  const findNearestPattern = (clientX: number, clientY: number): {
    pattern: RhythmPattern;
    screenX: number;
    screenY: number;
  } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;

    const plotW = size.width - PAD.left - PAD.right;
    const plotH = size.height - PAD.top - PAD.bottom;
    const nx = (mx - PAD.left) / plotW;
    const ny = (size.height - PAD.bottom - my) / plotH;

    if (nx < -0.05 || nx > 1.05 || ny < -0.05 || ny > 1.05) return null;

    const gx = Math.min(GRID_CELLS - 1, Math.max(0, Math.floor(nx * GRID_CELLS)));
    const gy = Math.min(GRID_CELLS - 1, Math.max(0, Math.floor(ny * GRID_CELLS)));

    let best: RhythmPattern | null = null;
    let bestDistSq = 18 * 18; // max 18px hit radius

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cx = gx + dx;
        const cy = gy + dy;
        if (cx < 0 || cx >= GRID_CELLS || cy < 0 || cy >= GRID_CELLS) continue;
        const bucket = spatialGrid.get(cy * GRID_CELLS + cx);
        if (!bucket) continue;
        for (const p of bucket) {
          const px = toCanvasX(p.features.x, size.width);
          const py = toCanvasY(p.features.y, size.height);
          const dSq = (px - mx) ** 2 + (py - my) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = p;
          }
        }
      }
    }

    if (!best) return null;
    return {
      pattern: best,
      screenX: mx,
      screenY: my,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setHovered(findNearestPattern(e.clientX, e.clientY));
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findNearestPattern(e.clientX, e.clientY);
    if (!hit) return;
    if (e.shiftKey) {
      onAssignPatternToZone(1, hit.pattern);
    } else if (e.altKey) {
      onAssignPatternToZone(0, hit.pattern);
    } else {
      onSelectPattern(hit.pattern);
    }
  };

  return (
    <div ref={containerRef} className="map-canvas-wrap">
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        className="map-canvas"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHovered(null)}
        onClick={handleClick}
      />
      {hovered && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(size.width - 235, Math.max(10, hovered.screenX + 14)),
            top: Math.max(10, hovered.screenY - 96),
          }}
        >
          <div className="map-tooltip-header">
            <span className="mono font-bold text-cyan">
              K:{hovered.pattern.kick.period} S:{hovered.pattern.snare.period} H:{hovered.pattern.hat.period}
            </span>
            {hovered.pattern.inhibitA.enabled ? (
              <span className="mono badge-rose">
                −A:{hovered.pattern.inhibitA.period} (φ{hovered.pattern.inhibitA.phase})
              </span>
            ) : (
              <span className="mono badge-muted">−A OFF</span>
            )}
          </div>
          <div className="map-tooltip-metrics mono">
            <span>LCM: {hovered.pattern.lcm}</span>
            <span>Inh: {Math.round(hovered.pattern.features.inhibitRate * 100)}%</span>
            <span>Sync: {Math.round(hovered.pattern.features.syncopation * 100)}%</span>
          </div>
          <div className="map-tooltip-genres">
            {hovered.pattern.genres.map((gid) => {
              const g = GENRE_BY_ID[gid];
              return (
                <span key={gid} className="tooltip-genre-pill" style={{ borderColor: g.color, color: g.color }}>
                  {g.nameJa}
                </span>
              );
            })}
          </div>
          <div className="map-tooltip-hint">Click: 試聴 / Alt+Click: Zone A / Shift+Click: Zone B</div>
        </div>
      )}
    </div>
  );
};
