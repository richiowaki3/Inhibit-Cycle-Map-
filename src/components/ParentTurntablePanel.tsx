import React from 'react';
import { Plus, Trash2, ChevronLeft, ChevronRight, Layers, Disc } from 'lucide-react';
import type {
  GenreId,
  MacroCycleAnalysis,
  ParentZone,
  PlaybackMode,
  RhythmPattern,
  SwitchMode,
} from '../types/rhythm';
import { GENRE_BY_ID } from '../math/genreClusters';
import { resolveZonePattern } from '../math/parentCycle';

interface ParentTurntablePanelProps {
  playbackMode: PlaybackMode;
  onChangePlaybackMode: (mode: PlaybackMode) => void;
  zones: ParentZone[];
  switchMode: SwitchMode;
  onChangeSwitchMode: (mode: SwitchMode) => void;
  macroAnalysis: MacroCycleAnalysis;
  currentStepIndex: number;
  allPatterns: RhythmPattern[];
  activePattern: RhythmPattern;
  selectedGenre: GenreId | null;
  onUpdateZoneLength: (zoneId: string, length: number) => void;
  onAssignCurrentPattern: (zoneId: string) => void;
  onAssignSelectedGenre: (zoneId: string) => void;
  onStepZoneGenrePattern: (zoneId: string, delta: number) => void;
  onAddZone: () => void;
  onRemoveZone: (zoneId: string) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const span = Math.max(0.5, Math.min(359.5, endAngle - startAngle));
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, startAngle + span);
  const largeArcFlag = span > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

export const ParentTurntablePanel: React.FC<ParentTurntablePanelProps> = ({
  playbackMode,
  onChangePlaybackMode,
  zones,
  switchMode,
  onChangeSwitchMode,
  macroAnalysis,
  currentStepIndex,
  allPatterns,
  activePattern,
  selectedGenre,
  onUpdateZoneLength,
  onAssignCurrentPattern,
  onAssignSelectedGenre,
  onStepZoneGenrePattern,
  onAddZone,
  onRemoveZone,
}) => {
  const totalLen = macroAnalysis.totalZoneLength;
  const macroPos = currentStepIndex % totalLen;
  const playheadAngle = (macroPos / totalLen) * 360;
  const playheadTip = polarToCartesian(66, 66, 48, playheadAngle);

  let angleCursor = 0;

  return (
    <div className="panel-section parent-panel">
      <div className="section-header">
        <div className="section-title-group">
          <Disc size={15} className="text-cyan" />
          <h3>大ターンテーブル（親・メタ周期）</h3>
        </div>
        <div className="segmented-sm">
          <button
            className={playbackMode === 'single' ? 'active' : ''}
            onClick={() => onChangePlaybackMode('single')}
          >
            単体
          </button>
          <button
            className={playbackMode === 'macro' ? 'active' : ''}
            onClick={() => onChangePlaybackMode('macro')}
          >
            親連動 ON
          </button>
        </div>
      </div>

      {/* Top Visualizer + Switch Mode + Exact Macro-LCM */}
      <div className="parent-overview">
        <svg width="132" height="132" viewBox="0 0 132 132" className="parent-dial-svg">
          <circle cx="66" cy="66" r="56" fill="#090d14" stroke="rgba(148,163,184,0.18)" />
          {zones.map((zone) => {
            const sweep = (zone.length / totalLen) * 360;
            const d = describeArc(66, 66, 44, angleCursor + 2, angleCursor + sweep - 2);
            const mid = polarToCartesian(66, 66, 44, angleCursor + sweep / 2);
            angleCursor += sweep;
            return (
              <g key={zone.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={zone.color}
                  strokeWidth="12"
                  strokeLinecap="butt"
                  opacity={playbackMode === 'macro' ? 0.9 : 0.45}
                />
                <text
                  x={mid.x}
                  y={mid.y + 3.5}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#080b11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {zone.id}
                </text>
              </g>
            );
          })}
          {/* Playhead needle */}
          <line
            x1="66"
            y1="66"
            x2={playheadTip.x}
            y2={playheadTip.y}
            stroke={playbackMode === 'macro' ? '#ffffff' : '#64748b'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="66" cy="66" r="22" fill="#0d121d" stroke="rgba(148,163,184,0.25)" />
          <text
            x="66"
            y="63"
            textAnchor="middle"
            fontSize="9"
            fill="#94a3b8"
            fontFamily="JetBrains Mono, monospace"
          >
            LCM
          </text>
          <text
            x="66"
            y="76"
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#22d3ee"
            fontFamily="JetBrains Mono, monospace"
          >
            {macroAnalysis.macroLcm}
          </text>
        </svg>

        <div className="parent-mode-stats">
          <div className="control-label">切替時の針の挙動（必須2モード）</div>
          <div className="segmented-sm full-width">
            <button
              className={switchMode === 'hard-reset' ? 'active' : ''}
              onClick={() => onChangeSwitchMode('hard-reset')}
            >
              ハード・リセット
            </button>
            <button
              className={switchMode === 'free-run' ? 'active' : ''}
              onClick={() => onChangeSwitchMode('free-run')}
            >
              フリーラン
            </button>
          </div>
          <p className="mode-hint">
            {switchMode === 'hard-reset'
              ? 'ゾーン境界で全子針を0°に強制リセット（春の祭典的な鋭い変拍子）'
              : '角度を維持したまま速度のみ切替。位相ズレが巡回する厳密な状態空間LCMを算出'}
          </p>

          <div className="macro-lcm-box mono">
            <div>
              <span className="muted">1周:</span> {totalLen} steps
            </div>
            <div>
              <span className="muted">大周期LCM:</span>{' '}
              <strong className="text-cyan">{macroAnalysis.macroLcm}</strong> steps (×{macroAnalysis.macroRepeats})
            </div>
            {switchMode === 'free-run' && (
              <div className="orbit-breakdown">
                軌道周期: K×{macroAnalysis.trackRepeats.kick} S×{macroAnalysis.trackRepeats.snare} H×{macroAnalysis.trackRepeats.hat} −A×{macroAnalysis.trackRepeats.inhibitA}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Zone List */}
      <div className="zone-list">
        {zones.map((zone) => {
          const resolved = resolveZonePattern(zone, allPatterns, activePattern);
          const genreDef =
            zone.assignment.type === 'genre'
              ? GENRE_BY_ID[zone.assignment.genreId]
              : null;

          return (
            <div
              key={zone.id}
              className="zone-card"
              style={{ borderLeftColor: zone.color }}
            >
              <div className="zone-card-top">
                <span className="zone-badge mono" style={{ backgroundColor: zone.color }}>
                  Zone {zone.id}
                </span>
                <span className="zone-assign-title">
                  {zone.assignment.type === 'genre' && genreDef ? (
                    <>
                      <Layers size={12} style={{ color: genreDef.color }} /> {genreDef.nameJa}
                    </>
                  ) : (
                    <>単一点: {zone.assignment.label}</>
                  )}
                </span>
                {zones.length > 2 && (
                  <button
                    className="icon-btn-xs"
                    title="ゾーン削除"
                    onClick={() => onRemoveZone(zone.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              <div className="zone-pattern-formula mono">
                K:{resolved.kick.period} S:{resolved.snare.period} H:{resolved.hat.period}
                {resolved.inhibitA.enabled
                  ? ` | −A:${resolved.inhibitA.period}(φ${resolved.inhibitA.phase})`
                  : ' | −A:OFF'}
                <span className="muted"> (LCM {resolved.lcm})</span>
              </div>

              <div className="zone-controls-row">
                <label className="slider-inline">
                  <span className="mono">{zone.length} st</span>
                  <input
                    type="range"
                    min={2}
                    max={32}
                    value={zone.length}
                    onChange={(e) => onUpdateZoneLength(zone.id, Number(e.target.value))}
                  />
                </label>

                <div className="zone-assign-actions">
                  {zone.assignment.type === 'genre' && (
                    <>
                      <button
                        className="btn-xs"
                        title="集合内の前の点"
                        onClick={() => onStepZoneGenrePattern(zone.id, -1)}
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        className="btn-xs"
                        title="集合内の次の点"
                        onClick={() => onStepZoneGenrePattern(zone.id, 1)}
                      >
                        <ChevronRight size={12} />
                      </button>
                    </>
                  )}
                  <button
                    className="btn-xs"
                    title="現在選択中の単一点をアサイン"
                    onClick={() => onAssignCurrentPattern(zone.id)}
                  >
                    ←点
                  </button>
                  <button
                    className="btn-xs"
                    disabled={!selectedGenre}
                    title="選択中のジャンル集合をアサイン"
                    onClick={() => onAssignSelectedGenre(zone.id)}
                  >
                    ←集合
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {zones.length < 4 && (
          <button className="btn-add-zone" onClick={onAddZone}>
            <Plus size={13} /> Zone {zones.length === 2 ? 'C' : 'D'} を追加
          </button>
        )}
      </div>
    </div>
  );
};
