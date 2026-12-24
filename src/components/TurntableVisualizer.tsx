import React from 'react';
import type { EvaluatedStep, LiveInhibitConfig, RhythmPattern } from '../types/rhythm';

interface TurntableVisualizerProps {
  pattern: RhythmPattern;
  inhibitAStrength: number;
  inhibitB: LiveInhibitConfig;
  currentStep: EvaluatedStep | null;
  isPlaying: boolean;
}

interface DialConfig {
  id: string;
  label: string;
  sublabel: string;
  period: number;
  phase: number;
  angle: number;
  color: string;
  active: boolean;
  inhibited?: boolean;
  disabled?: boolean;
}

export const TurntableVisualizer: React.FC<TurntableVisualizerProps> = ({
  pattern,
  inhibitAStrength,
  inhibitB,
  currentStep,
  isPlaying,
}) => {
  const angles = currentStep?.angles ?? {
    kick: 0,
    snare: 0,
    hat: 0,
    inhibitA: 0,
    inhibitB: 0,
  };

  const dials: DialConfig[] = [
    {
      id: 'kick',
      label: '+ Kick',
      sublabel: `p${pattern.kick.period} φ${pattern.kick.phase}`,
      period: pattern.kick.period,
      phase: pattern.kick.phase,
      angle: angles.kick,
      color: '#22d3ee',
      active: isPlaying && (currentStep?.tracks.kick.status === 'hit' || currentStep?.tracks.kick.status === 'ghost'),
      inhibited: isPlaying && currentStep?.tracks.kick.inhibited,
    },
    {
      id: 'snare',
      label: '+ Snare',
      sublabel: `p${pattern.snare.period} φ${pattern.snare.phase}`,
      period: pattern.snare.period,
      phase: pattern.snare.phase,
      angle: angles.snare,
      color: '#f59e0b',
      active: isPlaying && (currentStep?.tracks.snare.status === 'hit' || currentStep?.tracks.snare.status === 'ghost'),
      inhibited: isPlaying && currentStep?.tracks.snare.inhibited,
    },
    {
      id: 'hat',
      label: '+ Hi-Hat',
      sublabel: `p${pattern.hat.period} φ${pattern.hat.phase}`,
      period: pattern.hat.period,
      phase: pattern.hat.phase,
      angle: angles.hat,
      color: '#a78bfa',
      active: isPlaying && (currentStep?.tracks.hat.status === 'hit' || currentStep?.tracks.hat.status === 'ghost'),
      inhibited: isPlaying && currentStep?.tracks.hat.inhibited,
    },
    {
      id: 'inhA',
      label: '−A Inhibit',
      sublabel: pattern.inhibitA.enabled
        ? `p${pattern.inhibitA.period} φ${pattern.inhibitA.phase} (${inhibitAStrength}%)`
        : 'OFF',
      period: pattern.inhibitA.period,
      phase: pattern.inhibitA.phase,
      angle: angles.inhibitA,
      color: '#f43f5e',
      active: isPlaying && Boolean(currentStep?.inhibitAHit),
      disabled: !pattern.inhibitA.enabled,
    },
  ];

  if (inhibitB.enabled) {
    dials.push({
      id: 'inhB',
      label: '−B Break',
      sublabel: `p${inhibitB.period} φ${inhibitB.phase} (${inhibitB.strength}%)`,
      period: inhibitB.period,
      phase: inhibitB.phase,
      angle: angles.inhibitB,
      color: '#fb7185',
      active: isPlaying && Boolean(currentStep?.inhibitBHit),
    });
  }

  return (
    <div className="turntable-dial-grid">
      {dials.map((d) => {
        const size = 84;
        const cx = size / 2;
        const cy = size / 2;
        const r = 30;
        const ticks = Math.min(24, Math.max(1, d.period));
        const needleRad = d.angle * Math.PI * 2 - Math.PI / 2;
        const nx = cx + Math.cos(needleRad) * (r - 2);
        const ny = cy + Math.sin(needleRad) * (r - 2);

        const triggerAngle = d.period > 0 ? (d.phase % d.period) / d.period : 0;
        const trigRad = triggerAngle * Math.PI * 2 - Math.PI / 2;
        const tx = cx + Math.cos(trigRad) * r;
        const ty = cy + Math.sin(trigRad) * r;

        return (
          <div
            key={d.id}
            className={`turntable-dial-card ${d.active ? 'is-firing' : ''} ${d.inhibited ? 'is-inhibited' : ''} ${d.disabled ? 'is-disabled' : ''}`}
            style={{ '--dial-color': d.color } as React.CSSProperties}
          >
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
              {/* Vinyl platter grooves */}
              <circle cx={cx} cy={cy} r={r + 5} fill="#0a0e17" stroke="rgba(148,163,184,0.18)" strokeWidth="1" />
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={d.active ? d.color : 'rgba(148,163,184,0.28)'} strokeWidth={d.active ? 2 : 1.2} />
              <circle cx={cx} cy={cy} r={r * 0.55} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="1" strokeDasharray="2 3" />

              {/* Step division ticks */}
              {Array.from({ length: ticks }).map((_, idx) => {
                const a = (idx / ticks) * Math.PI * 2 - Math.PI / 2;
                const x1 = cx + Math.cos(a) * (r - 4);
                const y1 = cy + Math.sin(a) * (r - 4);
                const x2 = cx + Math.cos(a) * (r + 1);
                const y2 = cy + Math.sin(a) * (r + 1);
                return (
                  <line
                    key={idx}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="rgba(148,163,184,0.35)"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Trigger peg at phase position */}
              {!d.disabled && (
                <circle
                  cx={tx}
                  cy={ty}
                  r={4.2}
                  fill={d.color}
                  stroke="#080b11"
                  strokeWidth="1.5"
                />
              )}

              {/* Rotating needle */}
              {!d.disabled && (
                <>
                  <line
                    x1={cx}
                    y1={cy}
                    x2={nx}
                    y2={ny}
                    stroke={d.inhibited ? '#f43f5e' : d.color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle cx={cx} cy={cy} r={4} fill={d.active ? '#ffffff' : d.color} />
                </>
              )}

              {/* Center inhibit X flash */}
              {d.inhibited && (
                <g stroke="#f43f5e" strokeWidth="2.2">
                  <line x1={cx - 8} y1={cy - 8} x2={cx + 8} y2={cy + 8} />
                  <line x1={cx + 8} y1={cy - 8} x2={cx - 8} y2={cy + 8} />
                </g>
              )}
            </svg>
            <div className="dial-meta">
              <span className="dial-title" style={{ color: d.disabled ? '#64748b' : d.color }}>
                {d.label}
              </span>
              <span className="dial-sub mono">{d.sublabel}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
