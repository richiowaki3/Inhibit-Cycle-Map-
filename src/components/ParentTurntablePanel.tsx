import React from 'react';
import {
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Disc,
  Sparkles,
  Navigation,
  Shuffle,
  Play,
} from 'lucide-react';
import type {
  GenreId,
  MacroAutoMode,
  MacroCycleAnalysis,
  ParentZone,
  PlaybackMode,
  RhythmPattern,
  SwitchMode,
} from '../types/rhythm';
import {
  GENRE_BY_ID,
  GENRE_DEFINITIONS,
  getAdjacentGenres,
  PARENT_PRESETS,
  type ParentTurntablePreset,
} from '../math/genreClusters';
import { resolveZonePattern } from '../math/parentCycle';

interface ParentTurntablePanelProps {
  playbackMode: PlaybackMode;
  onChangePlaybackMode: (mode: PlaybackMode) => void;
  zones: ParentZone[];
  switchMode: SwitchMode;
  onChangeSwitchMode: (mode: SwitchMode) => void;
  macroAutoMode: MacroAutoMode;
  onChangeMacroAutoMode: (mode: MacroAutoMode) => void;
  macroLoopsPerEvolve: number;
  onChangeMacroLoopsPerEvolve: (loops: number) => void;
  macroAnalysis: MacroCycleAnalysis;
  currentStepIndex: number;
  allPatterns: RhythmPattern[];
  activePattern: RhythmPattern;
  selectedGenre: GenreId | null;
  onUpdateZoneLength: (zoneId: string, length: number) => void;
  onAssignCurrentPattern: (zoneId: string) => void;
  onAssignSelectedGenre: (zoneId: string) => void;
  onAssignSpecificGenre: (zoneId: string, genreId: GenreId) => void;
  onStepZoneGenrePattern: (zoneId: string, delta: number) => void;
  onAddZone: () => void;
  onRemoveZone: (zoneId: string) => void;
  onStartAdjacentAutoChain: (startGenre: GenreId, chainLength: number) => void;
  onPairWithNeighbor: (baseGenre: GenreId, neighborGenre: GenreId) => void;
  onApplyPreset: (preset: ParentTurntablePreset) => void;
  onEvolveNow: () => void;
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
  macroAutoMode,
  onChangeMacroAutoMode,
  macroLoopsPerEvolve,
  onChangeMacroLoopsPerEvolve,
  macroAnalysis,
  currentStepIndex,
  allPatterns,
  activePattern,
  selectedGenre,
  onUpdateZoneLength,
  onAssignCurrentPattern,
  onAssignSelectedGenre,
  onAssignSpecificGenre,
  onStepZoneGenrePattern,
  onAddZone,
  onRemoveZone,
  onStartAdjacentAutoChain,
  onPairWithNeighbor,
  onApplyPreset,
  onEvolveNow,
}) => {
  const totalLen = macroAnalysis.totalZoneLength;
  const macroPos = currentStepIndex % totalLen;
  const playheadAngle = (macroPos / totalLen) * 360;
  const playheadTip = polarToCartesian(60, 60, 42, playheadAngle);

  // Anchor genre for showing neighboring clusters (prefers selectedGenre, else Zone A's genre)
  const anchorGenre: GenreId =
    selectedGenre ??
    (zones[0]?.assignment.type === 'genre'
      ? zones[0].assignment.genreId
      : activePattern.primaryGenre);
  const anchorDef = GENRE_BY_ID[anchorGenre];
  const adjacentGenres = getAdjacentGenres(anchorGenre, 4);

  let angleCursor = 0;

  return (
    <div className="panel-section parent-panel">
      <div className="section-header">
        <div className="section-title-group">
          <Disc size={15} className="text-cyan" />
          <h3>大ターンテーブル（親・隣接オート連動）</h3>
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

      {/* 1. ADJACENT CLUSTER AUTO-PLAY HUB (Easiest way to use Parent Turntable) */}
      <div className="adjacent-hub">
        <div className="adjacent-hub-top">
          <div className="adjacent-anchor-label">
            <Navigation size={13} className="text-emerald" />
            <span>起点:</span>
            <strong style={{ color: anchorDef.color }}>{anchorDef.nameJa}</strong>
          </div>
          <button
            className="btn-auto-tour"
            onClick={() => onStartAdjacentAutoChain(anchorGenre, 3)}
            title="起点と隣接する2つの集合を自動で繋ぎ、オート遊泳再生を開始"
          >
            <Play size={12} /> 隣接3集合でオート再生
          </button>
        </div>

        <div className="adjacent-neighbors-row">
          <span className="neighbor-hint">隣の集合とペア鳴らし:</span>
          <div className="neighbor-chips">
            {adjacentGenres.map((nb) => (
              <button
                key={nb.id}
                className="neighbor-chip"
                style={{ '--nb-color': nb.color } as React.CSSProperties}
                onClick={() => onPairWithNeighbor(anchorGenre, nb.id)}
                title={`${anchorDef.nameJa} ⇄ ${nb.nameJa} で大テーブル再生`}
              >
                <span className="genre-dot" style={{ backgroundColor: nb.color }} />
                <span>⇄ {nb.shortLabel}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Auto-Evolve Mode Selector */}
        <div className="auto-evolve-row">
          <div className="segmented-sm">
            <button
              className={macroAutoMode === 'off' ? 'active' : ''}
              onClick={() => onChangeMacroAutoMode('off')}
            >
              固定
            </button>
            <button
              className={macroAutoMode === 'drift' ? 'active' : ''}
              onClick={() => onChangeMacroAutoMode('drift')}
              title="設定した周回数ごとに各ゾーン内のパターンを自動変化"
            >
              集合内進化
            </button>
            <button
              className={macroAutoMode === 'neighbor-walk' ? 'active' : ''}
              onClick={() => onChangeMacroAutoMode('neighbor-walk')}
              title="設定した周回数ごとにマップ上の隣接集合へ自動でスライド移動"
            >
              隣接オート遊泳
            </button>
          </div>

          <div className="evolve-speed-group">
            <select
              className="select-dark-sm"
              value={macroLoopsPerEvolve}
              disabled={macroAutoMode === 'off'}
              onChange={(e) => onChangeMacroLoopsPerEvolve(Number(e.target.value))}
              title="自動変化する間隔（大テーブル周回数）"
            >
              <option value={1}>1周毎</option>
              <option value={2}>2周毎</option>
              <option value={4}>4周毎</option>
            </select>
            <button
              className="btn-xs"
              onClick={onEvolveNow}
              title="今すぐ次のパターン／隣接集合へ進める"
            >
              <Shuffle size={11} /> 次へ
            </button>
          </div>
        </div>
      </div>

      {/* 2. ONE-CLICK CURATED PRESETS */}
      <div className="preset-grid">
        {PARENT_PRESETS.map((pr) => (
          <button
            key={pr.id}
            className="preset-card-btn"
            onClick={() => onApplyPreset(pr)}
          >
            <span className="preset-card-title">
              <Sparkles size={11} className="text-amber" /> {pr.name}
            </span>
            <span className="preset-card-sub">{pr.subtitle}</span>
          </button>
        ))}
      </div>

      {/* 3. DIAL + SWITCH MODE + EXACT MACRO-LCM */}
      <div className="parent-overview">
        <svg width="120" height="120" viewBox="0 0 120 120" className="parent-dial-svg">
          <circle cx="60" cy="60" r="52" fill="#090d14" stroke="rgba(148,163,184,0.18)" />
          {zones.map((zone) => {
            const sweep = (zone.length / totalLen) * 360;
            const d = describeArc(60, 60, 40, angleCursor + 2, angleCursor + sweep - 2);
            const mid = polarToCartesian(60, 60, 40, angleCursor + sweep / 2);
            angleCursor += sweep;
            return (
              <g key={zone.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={zone.color}
                  strokeWidth="11"
                  strokeLinecap="butt"
                  opacity={playbackMode === 'macro' ? 0.92 : 0.4}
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
          <line
            x1="60"
            y1="60"
            x2={playheadTip.x}
            y2={playheadTip.y}
            stroke={playbackMode === 'macro' ? '#ffffff' : '#64748b'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="60" cy="60" r="20" fill="#0d121d" stroke="rgba(148,163,184,0.25)" />
          <text
            x="60"
            y="57"
            textAnchor="middle"
            fontSize="8.5"
            fill="#94a3b8"
            fontFamily="JetBrains Mono, monospace"
          >
            LCM
          </text>
          <text
            x="60"
            y="70"
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="700"
            fill="#22d3ee"
            fontFamily="JetBrains Mono, monospace"
          >
            {macroAnalysis.macroLcm}
          </text>
        </svg>

        <div className="parent-mode-stats">
          <div className="control-label">境界切替モード</div>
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
          <div className="macro-lcm-box mono">
            <div>
              <span className="muted">1周:</span> {totalLen} st /{' '}
              <span className="muted">大周期:</span>{' '}
              <strong className="text-cyan">{macroAnalysis.macroLcm}</strong> st (×
              {macroAnalysis.macroRepeats})
            </div>
            {switchMode === 'free-run' && (
              <div className="orbit-breakdown">
                軌道: K×{macroAnalysis.trackRepeats.kick} S×
                {macroAnalysis.trackRepeats.snare} H×
                {macroAnalysis.trackRepeats.hat} −A×
                {macroAnalysis.trackRepeats.inhibitA}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. ZONE CARDS WITH DIRECT GENRE DROPDOWN */}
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
                  {zone.id}
                </span>

                <select
                  className="select-zone-genre"
                  value={
                    zone.assignment.type === 'genre'
                      ? zone.assignment.genreId
                      : '__point__'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== '__point__') {
                      onAssignSpecificGenre(zone.id, val as GenreId);
                    }
                  }}
                  title="このゾーンに割り当てるジャンル集合を直接選択"
                >
                  {zone.assignment.type === 'pattern' && (
                    <option value="__point__">単一点: {zone.assignment.label}</option>
                  )}
                  {GENRE_DEFINITIONS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nameJa}
                    </option>
                  ))}
                </select>

                <span className="zone-inline-formula mono">
                  {genreDef && <Layers size={10} style={{ color: genreDef.color }} />}
                  K{resolved.kick.period}/S{resolved.snare.period}/H{resolved.hat.period}
                  {resolved.inhibitA.enabled ? `/-A${resolved.inhibitA.period}` : ''}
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
                        title="集合内の前のパターン"
                        onClick={() => onStepZoneGenrePattern(zone.id, -1)}
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        className="btn-xs"
                        title="集合内の次のパターン"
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
                  {selectedGenre && (
                    <button
                      className="btn-xs"
                      title="マップ選択中のジャンルをアサイン"
                      onClick={() => onAssignSelectedGenre(zone.id)}
                    >
                      ←集合
                    </button>
                  )}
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
