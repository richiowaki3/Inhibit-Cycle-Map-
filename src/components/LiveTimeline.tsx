import React, { useEffect, useRef } from 'react';
import type { EvaluatedStep, PlaybackMode, TrackId } from '../types/rhythm';

interface LiveTimelineProps {
  steps: EvaluatedStep[];
  currentStepIndex: number;
  isPlaying: boolean;
  playbackMode: PlaybackMode;
  showInhibitB: boolean;
  truncated?: boolean;
  totalMacroLcm?: number;
  onJumpToStep: (stepIndex: number) => void;
}

const TRACK_ROWS: { id: TrackId; label: string; color: string }[] = [
  { id: 'kick', label: '+ Kick', color: '#22d3ee' },
  { id: 'snare', label: '+ Snare', color: '#f59e0b' },
  { id: 'hat', label: '+ Hi-Hat', color: '#a78bfa' },
];

export const LiveTimeline: React.FC<LiveTimelineProps> = ({
  steps,
  currentStepIndex,
  isPlaying,
  playbackMode,
  showInhibitB,
  truncated,
  totalMacroLcm,
  onJumpToStep,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeStep = steps.length > 0 ? currentStepIndex % steps.length : 0;

  // Auto-keep active step in view for long timelines
  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !isPlaying || steps.length <= 32) return;
    const cellW = 28;
    const targetX = activeStep * cellW;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth - 100;
    if (targetX < viewLeft || targetX > viewRight) {
      container.scrollTo({ left: Math.max(0, targetX - 120), behavior: 'smooth' });
    }
  }, [activeStep, isPlaying, steps.length]);

  return (
    <div className="timeline-dock">
      <div className="timeline-header">
        <div className="timeline-title-row">
          <span className="timeline-title">LIVE STEP TIMELINE</span>
          <span className="mono timeline-stat">
            STEP {activeStep + 1} / {steps.length}
            {truncated && totalMacroLcm ? ` (表示上限 / 真のLCM: ${totalMacroLcm})` : ''}
          </span>
          {playbackMode === 'macro' && steps[activeStep]?.zoneId && (
            <span
              className="mono zone-live-pill"
              style={{
                borderColor: steps[activeStep].zoneColor,
                color: steps[activeStep].zoneColor,
              }}
            >
              Zone {steps[activeStep].zoneId}
            </span>
          )}
        </div>
        <div className="timeline-legend mono">
          <span><strong className="text-cyan">●</strong> 発音</span>
          <span><strong className="text-amber">g</strong> ゴースト減衰</span>
          <span><strong className="text-rose">×</strong> 休符消音</span>
          <span className="muted">（ステップをクリックしてジャンプ）</span>
        </div>
      </div>

      <div className="timeline-grid-outer">
        {/* Fixed row labels */}
        <div className="timeline-labels">
          <div className="tl-label-cell tl-head-cell mono">STEP</div>
          {TRACK_ROWS.map((tr) => (
            <div
              key={tr.id}
              className="tl-label-cell mono"
              style={{ color: tr.color }}
            >
              {tr.label}
            </div>
          ))}
          <div className="tl-label-cell mono text-rose">−A Inh</div>
          {showInhibitB && (
            <div className="tl-label-cell mono text-rose-soft">−B Brk</div>
          )}
        </div>

        {/* Scrollable step columns */}
        <div ref={scrollRef} className="timeline-scroll">
          <div
            className="timeline-columns"
            style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(26px, 1fr))` }}
          >
            {steps.map((st, idx) => {
              const isCurrent = idx === activeStep;
              return (
                <div
                  key={idx}
                  className={`tl-col ${isCurrent ? 'is-current' : ''} ${st.isZoneBoundary && idx > 0 ? 'is-zone-boundary' : ''}`}
                  onClick={() => onJumpToStep(idx)}
                  title={`Step ${idx + 1}${st.zoneId ? ` (Zone ${st.zoneId})` : ''} — クリックでジャンプ`}
                >
                  {/* Step number & zone color strip */}
                  <div
                    className="tl-cell tl-step-num mono"
                    style={
                      st.zoneColor
                        ? { borderTop: `2px solid ${st.zoneColor}` }
                        : undefined
                    }
                  >
                    {idx + 1}
                  </div>

                  {/* + Trigger rows */}
                  {TRACK_ROWS.map((tr) => {
                    const ts = st.tracks[tr.id];
                    return (
                      <div key={tr.id} className="tl-cell">
                        {ts.status === 'hit' && (
                          <span
                            className="step-symbol sym-hit"
                            style={{ color: tr.color }}
                          >
                            ●
                          </span>
                        )}
                        {ts.status === 'ghost' && (
                          <span
                            className="step-symbol sym-ghost mono"
                            style={{
                              color: tr.color,
                              opacity: Math.max(0.35, ts.velocity),
                            }}
                            title={`Ghost velocity: ${Math.round(ts.velocity * 100)}%`}
                          >
                            g
                          </span>
                        )}
                        {ts.status === 'muted' && (
                          <span className="step-symbol sym-muted mono">×</span>
                        )}
                        {ts.status === 'rest' && (
                          <span className="step-symbol sym-rest">·</span>
                        )}
                      </div>
                    );
                  })}

                  {/* −A Inhibit row */}
                  <div className={`tl-cell ${st.inhibitAHit ? 'cell-inh-active' : ''}`}>
                    {st.inhibitAHit ? (
                      <span className="step-symbol sym-inh mono">−</span>
                    ) : (
                      <span className="step-symbol sym-rest">·</span>
                    )}
                  </div>

                  {/* −B Break row */}
                  {showInhibitB && (
                    <div className={`tl-cell ${st.inhibitBHit ? 'cell-inh-active' : ''}`}>
                      {st.inhibitBHit ? (
                        <span className="step-symbol sym-inh mono">−</span>
                      ) : (
                        <span className="step-symbol sym-rest">·</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
