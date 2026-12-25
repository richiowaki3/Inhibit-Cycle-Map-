import React from 'react';
import { Volume2, VolumeX, Sliders, ShieldBan, Star, Sparkles } from 'lucide-react';
import type {
  AccentConfig,
  LiveInhibitConfig,
  RhythmPattern,
  TrackId,
} from '../types/rhythm';
import { findBestNonCollidingAccentPhase } from '../math/formTemplates';

interface ChildTurntableControlsProps {
  pattern: RhythmPattern;
  inhibitAStrength: number;
  inhibitB: LiveInhibitConfig;
  accent: AccentConfig;
  trackMutes: Record<TrackId, boolean>;
  onChangeTrack: (track: TrackId, period: number, phase: number) => void;
  onToggleTrackMute: (track: TrackId) => void;
  onChangeInhibitA: (enabled: boolean, period: number, phase: number) => void;
  onChangeInhibitAStrength: (strength: number) => void;
  onChangeInhibitB: (patch: Partial<LiveInhibitConfig>) => void;
  onChangeAccent: (patch: Partial<AccentConfig>) => void;
}

const TRACK_META: { id: TrackId; label: string; color: string }[] = [
  { id: 'kick', label: '+ Kick', color: '#22d3ee' },
  { id: 'snare', label: '+ Snare', color: '#f59e0b' },
  { id: 'hat', label: '+ Hi-Hat', color: '#a78bfa' },
];

export const ChildTurntableControls: React.FC<ChildTurntableControlsProps> = ({
  pattern,
  inhibitAStrength,
  inhibitB,
  accent,
  trackMutes,
  onChangeTrack,
  onToggleTrackMute,
  onChangeInhibitA,
  onChangeInhibitAStrength,
  onChangeInhibitB,
  onChangeAccent,
}) => {
  const strengthLabel =
    inhibitAStrength === 0
      ? '素通し (0%)'
      : inhibitAStrength === 100
        ? '完全消音 (100%)'
        : `ゴースト減衰 (${inhibitAStrength}%)`;

  const bestAccPhase = findBestNonCollidingAccentPhase(
    accent.period,
    accent.phase,
    pattern.inhibitA
  );

  return (
    <div className="panel-section child-controls-panel">
      <div className="section-header">
        <div className="section-title-group">
          <Sliders size={15} className="text-cyan" />
          <h3>子ターンテーブル制御（＋3 / −A / ★Acc / −B）</h3>
        </div>
        <span className="mono badge-cyan">LCM: {pattern.lcm} steps</span>
      </div>

      {/* 3 Trigger Turntables */}
      <div className="track-control-list">
        {TRACK_META.map((tr) => {
          const cfg = pattern[tr.id];
          const muted = trackMutes[tr.id];
          return (
            <div key={tr.id} className={`track-ctrl-row ${muted ? 'is-muted' : ''}`}>
              <div className="track-ctrl-name" style={{ color: tr.color }}>
                <button
                  className="mute-btn"
                  title={muted ? 'ミュート解除' : 'ミュート'}
                  onClick={() => onToggleTrackMute(tr.id)}
                >
                  {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
                <span>{tr.label}</span>
              </div>

              <label className="ctrl-slider">
                <span className="mono">周期 p={cfg.period}</span>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={cfg.period}
                  onChange={(e) => {
                    const newP = Number(e.target.value);
                    onChangeTrack(tr.id, newP, cfg.phase % newP);
                  }}
                />
              </label>

              <label className="ctrl-slider">
                <span className="mono">位相 φ={cfg.phase}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, cfg.period - 1)}
                  value={Math.min(cfg.phase, Math.max(0, cfg.period - 1))}
                  disabled={cfg.period <= 1}
                  onChange={(e) => onChangeTrack(tr.id, cfg.period, Number(e.target.value))}
                />
              </label>
            </div>
          );
        })}
      </div>

      {/* −A Inhibit Turntable */}
      <div className="inhibit-card">
        <div className="inhibit-card-head">
          <label className="toggle-inline text-rose">
            <input
              type="checkbox"
              checked={pattern.inhibitA.enabled}
              onChange={(e) =>
                onChangeInhibitA(
                  e.target.checked,
                  pattern.inhibitA.period,
                  pattern.inhibitA.phase
                )
              }
            />
            <ShieldBan size={13} />
            <strong>−A 休符テーブル（AND NOT）</strong>
          </label>
          <span className="mono badge-rose">{strengthLabel}</span>
        </div>

        <div className="inhibit-sliders-row">
          <label className="ctrl-slider">
            <span className="mono">周期 p={pattern.inhibitA.period}</span>
            <input
              type="range"
              min={2}
              max={12}
              disabled={!pattern.inhibitA.enabled}
              value={pattern.inhibitA.period}
              onChange={(e) => {
                const p = Number(e.target.value);
                onChangeInhibitA(pattern.inhibitA.enabled, p, pattern.inhibitA.phase % p);
              }}
            />
          </label>

          <label className="ctrl-slider">
            <span className="mono">位相 φ={pattern.inhibitA.phase}</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, pattern.inhibitA.period - 1)}
              disabled={!pattern.inhibitA.enabled}
              value={Math.min(
                pattern.inhibitA.phase,
                Math.max(0, pattern.inhibitA.period - 1)
              )}
              onChange={(e) =>
                onChangeInhibitA(
                  pattern.inhibitA.enabled,
                  pattern.inhibitA.period,
                  Number(e.target.value)
                )
              }
            />
          </label>

          <label className="ctrl-slider strength-slider">
            <span className="mono">ミュート強度 {inhibitAStrength}%</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={!pattern.inhibitA.enabled}
              value={inhibitAStrength}
              onChange={(e) => onChangeInhibitAStrength(Number(e.target.value))}
            />
          </label>
        </div>
      </div>

      {/* ★ Accent Child Turntable (Non-colliding with Rest/Inhibit!) */}
      <div className="accent-card">
        <div className="inhibit-card-head">
          <label className="toggle-inline text-gold">
            <input
              type="checkbox"
              checked={accent.enabled}
              onChange={(e) => onChangeAccent({ enabled: e.target.checked })}
            />
            <Star size={13} />
            <strong>★ アクセント子テーブル（休符非衝突）</strong>
          </label>
          <span className="mono badge-gold">
            {accent.enabled ? '休符排他 ON' : 'OFF'}
          </span>
        </div>

        <div className="inhibit-sliders-row accent-sliders">
          <label className="ctrl-slider">
            <span className="mono">周期 p={accent.period}</span>
            <input
              type="range"
              min={2}
              max={16}
              disabled={!accent.enabled}
              value={accent.period}
              onChange={(e) => {
                const newP = Number(e.target.value);
                const nextPhase = accent.autoAvoidRest
                  ? findBestNonCollidingAccentPhase(newP, accent.phase % newP, pattern.inhibitA).phase
                  : accent.phase % newP;
                onChangeAccent({ period: newP, phase: nextPhase });
              }}
            />
          </label>

          <label className="ctrl-slider">
            <span className="mono">位相 φ={accent.phase}</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, accent.period - 1)}
              disabled={!accent.enabled}
              value={Math.min(accent.phase, Math.max(0, accent.period - 1))}
              onChange={(e) => onChangeAccent({ phase: Number(e.target.value) })}
            />
          </label>

          <label className="ctrl-slider">
            <span className="mono">強弱差 {accent.strength}%</span>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              disabled={!accent.enabled}
              value={accent.strength}
              onChange={(e) => onChangeAccent({ strength: Number(e.target.value) })}
            />
          </label>
        </div>

        {accent.enabled && (
          <div className="accent-guard-row">
            <label className="toggle-inline-xs muted">
              <input
                type="checkbox"
                checked={accent.autoAvoidRest}
                onChange={(e) => onChangeAccent({ autoAvoidRest: e.target.checked })}
              />
              <span>−A とぶつからない位相を自動選択（衝突ステップは常に休符優先で排他）</span>
            </label>
            {bestAccPhase.phase !== accent.phase && (
              <button
                className="btn-xs"
                onClick={() => onChangeAccent({ phase: bestAccPhase.phase })}
                title="−A 休符との重なりが最小になる位相へ調整"
              >
                <Sparkles size={10} /> 非衝突 φ{bestAccPhase.phase}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Optional −B Break Turntable (Real-time only, excluded from map enumeration) */}
      <div className="inhibit-card inhibit-b-card">
        <div className="inhibit-card-head">
          <label className="toggle-inline text-rose-soft">
            <input
              type="checkbox"
              checked={inhibitB.enabled}
              onChange={(e) => onChangeInhibitB({ enabled: e.target.checked })}
            />
            <strong>−B 長周期ブレイク（単体/ライブ専用）</strong>
          </label>
          <span className="mono muted">マップ列挙外</span>
        </div>

        {inhibitB.enabled && (
          <div className="inhibit-sliders-row">
            <label className="ctrl-slider">
              <span className="mono">周期 p={inhibitB.period}</span>
              <input
                type="range"
                min={2}
                max={32}
                value={inhibitB.period}
                onChange={(e) => {
                  const p = Number(e.target.value);
                  onChangeInhibitB({ period: p, phase: inhibitB.phase % p });
                }}
              />
            </label>
            <label className="ctrl-slider">
              <span className="mono">位相 φ={inhibitB.phase}</span>
              <input
                type="range"
                min={0}
                max={Math.max(0, inhibitB.period - 1)}
                value={Math.min(inhibitB.phase, Math.max(0, inhibitB.period - 1))}
                onChange={(e) => onChangeInhibitB({ phase: Number(e.target.value) })}
              />
            </label>
            <label className="ctrl-slider">
              <span className="mono">強度 {inhibitB.strength}%</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={inhibitB.strength}
                onChange={(e) => onChangeInhibitB({ strength: Number(e.target.value) })}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
