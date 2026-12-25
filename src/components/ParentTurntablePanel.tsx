import React from 'react';
import {
  Disc,
  Crosshair,
  RotateCcw,
  SkipForward,
  Shuffle,
  Sparkles,
  Activity,
} from 'lucide-react';
import type {
  FormTemplateId,
  MacroAutoMode,
  MacroCycleAnalysis,
  MusicalArcStage,
  PlaybackMode,
  SwitchMode,
  UnrolledParentSlot,
  ZoneBank,
  ZoneLetter,
} from '../types/rhythm';
import {
  ARC_STAGE_META,
  ARC_STAGE_ORDER,
  FORM_TEMPLATE_BY_ID,
  FORM_TEMPLATES,
} from '../math/formTemplates';
import { GENRE_BY_ID } from '../math/genreClusters';

interface ParentTurntablePanelProps {
  playbackMode: PlaybackMode;
  onChangePlaybackMode: (mode: PlaybackMode) => void;
  formTemplateId: FormTemplateId;
  onChangeFormTemplate: (id: FormTemplateId) => void;
  zoneBank: ZoneBank;
  unrolledSlots: UnrolledParentSlot[];
  switchMode: SwitchMode;
  onChangeSwitchMode: (mode: SwitchMode) => void;
  macroAutoMode: MacroAutoMode;
  onChangeMacroAutoMode: (mode: MacroAutoMode) => void;
  repeatsPerStage: number;
  onChangeRepeatsPerStage: (n: number) => void;
  repeatProgress: number;
  arcStage: MusicalArcStage;
  onSelectArcStage: (stage: MusicalArcStage) => void;
  arcDynamicsSync: boolean;
  onToggleArcDynamicsSync: (v: boolean) => void;
  macroAnalysis: MacroCycleAnalysis;
  currentStepIndex: number;
  mapPickTarget: ZoneLetter | null;
  onStartPickSequence: () => void;
  onPickSingleLetter: (letter: ZoneLetter | null) => void;
  onAutoPickMusicalAnchors: () => void;
  onUpdateSlotLength: (letter: ZoneLetter, length: number) => void;
  onAssignActiveToLetter: (letter: ZoneLetter) => void;
  onSwapLetterAdjacent: (letter: ZoneLetter) => void;
  onResetAllToAnchors: () => void;
  onAdvanceStageNow: () => void;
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
  formTemplateId,
  onChangeFormTemplate,
  zoneBank,
  unrolledSlots,
  switchMode,
  onChangeSwitchMode,
  macroAutoMode,
  onChangeMacroAutoMode,
  repeatsPerStage,
  onChangeRepeatsPerStage,
  repeatProgress,
  arcStage,
  onSelectArcStage,
  arcDynamicsSync,
  onToggleArcDynamicsSync,
  macroAnalysis,
  currentStepIndex,
  mapPickTarget,
  onStartPickSequence,
  onPickSingleLetter,
  onAutoPickMusicalAnchors,
  onUpdateSlotLength,
  onAssignActiveToLetter,
  onSwapLetterAdjacent,
  onResetAllToAnchors,
  onAdvanceStageNow,
}) => {
  const tpl = FORM_TEMPLATE_BY_ID[formTemplateId];
  const totalLen = macroAnalysis.totalZoneLength;
  const macroPos = currentStepIndex % totalLen;
  const playheadAngle = (macroPos / totalLen) * 360;
  const playheadTip = polarToCartesian(62, 62, 43, playheadAngle);

  const stageMeta = ARC_STAGE_META[arcStage];
  let angleCursor = 0;

  const groupedTemplates = [
    {
      cat: 'ternary',
      title: '3部構成・三拍子系 (3スロット)',
      items: FORM_TEMPLATES.filter((t) => t.category === 'ternary'),
    },
    {
      cat: 'odd',
      title: '奇数長構成 (5 / 7スロット)',
      items: FORM_TEMPLATES.filter((t) => t.category === 'odd'),
    },
    {
      cat: 'palindrome',
      title: '対称・回文アーチ (5 / 7スロット)',
      items: FORM_TEMPLATES.filter((t) => t.category === 'palindrome'),
    },
  ];

  return (
    <div className="panel-section parent-panel">
      <div className="section-header">
        <div className="section-title-group">
          <Disc size={15} className="text-cyan" />
          <h3>大ターンテーブル（形式テンプレート × 音楽的アーク）</h3>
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

      {/* 1. MUSICAL FORM TEMPLATES (6 Templates in 3 Categories) */}
      <div className="form-template-box">
        {groupedTemplates.map((group) => (
          <div key={group.cat} className="form-group-row">
            <span className="form-cat-label">{group.title}</span>
            <div className="form-btn-pair">
              {group.items.map((item) => (
                <button
                  key={item.id}
                  className={`form-tpl-btn ${formTemplateId === item.id ? 'active' : ''}`}
                  onClick={() => onChangeFormTemplate(item.id)}
                  title={item.description}
                >
                  <span className="mono">{item.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="form-tpl-desc">{tpl.description}</div>
      </div>

      {/* 2. MUSICAL ARC & REPEAT LOCK (e.g., 4 repeats per stage) */}
      <div className="arc-hub">
        <div className="arc-hub-top">
          <div className="segmented-sm">
            <button
              className={macroAutoMode === 'musical-arc' ? 'active' : ''}
              onClick={() => onChangeMacroAutoMode('musical-arc')}
              title="導入→展開→盛り上がり→引き・間 を繰り返し数ごとに自動移動"
            >
              音楽アーク
            </button>
            <button
              className={macroAutoMode === 'gentle-drift' ? 'active' : ''}
              onClick={() => onChangeMacroAutoMode('gentle-drift')}
              title="アンカーの隣接点へ1ゾーンずつ穏やかに入れ替え"
            >
              隣接ゆらぎ
            </button>
            <button
              className={macroAutoMode === 'off' ? 'active' : ''}
              onClick={() => onChangeMacroAutoMode('off')}
            >
              固定
            </button>
          </div>

          <div className="repeat-lock-group">
            <span className="mono muted">切替間隔:</span>
            <div className="segmented-sm">
              {[2, 4, 8].map((n) => (
                <button
                  key={n}
                  className={repeatsPerStage === n ? 'active' : ''}
                  onClick={() => onChangeRepeatsPerStage(n)}
                >
                  {n}回
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4-Stage Musical Arc Strip */}
        <div className="arc-stages-strip">
          {ARC_STAGE_ORDER.map((st) => {
            const meta = ARC_STAGE_META[st];
            const isCurrent = arcStage === st;
            return (
              <button
                key={st}
                className={`arc-stage-pill ${isCurrent ? 'is-current' : ''}`}
                style={{ '--stage-color': meta.color } as React.CSSProperties}
                onClick={() => onSelectArcStage(st)}
                title={meta.hint}
              >
                {meta.label}
              </button>
            );
          })}
        </div>

        {/* Repeat Progress LEDs + Actions */}
        <div className="arc-progress-row">
          <div className="repeat-dots-wrap">
            <span className="mono muted">進捗:</span>
            <div className="repeat-dots">
              {Array.from({ length: repeatsPerStage }).map((_, idx) => (
                <span
                  key={idx}
                  className={`repeat-dot ${idx <= repeatProgress ? 'lit' : ''}`}
                  style={
                    idx <= repeatProgress
                      ? { backgroundColor: stageMeta.color, boxShadow: `0 0 6px ${stageMeta.color}` }
                      : undefined
                  }
                />
              ))}
            </div>
            <span className="mono" style={{ color: stageMeta.color }}>
              {Math.min(repeatsPerStage, repeatProgress + 1)}/{repeatsPerStage}回
            </span>
          </div>

          <div className="arc-quick-btns">
            <button
              className="btn-xs"
              onClick={onResetAllToAnchors}
              title="全スロットをアンカー（導入）に戻す"
            >
              <RotateCcw size={11} /> 原点
            </button>
            <button
              className="btn-xs"
              onClick={onAdvanceStageNow}
              title="今すぐ次の音楽フェーズ／隣接点へ進める"
            >
              <SkipForward size={11} /> 次へ
            </button>
          </div>
        </div>

        <label className="toggle-inline-xs muted arc-dyn-toggle">
          <input
            type="checkbox"
            checked={arcDynamicsSync}
            onChange={(e) => onToggleArcDynamicsSync(e.target.checked)}
          />
          <Activity size={11} className="text-amber" />
          <span>盛上/引きに連動して −A 休符強度＆アクセント強弱も自動抑揚</span>
        </label>
      </div>

      {/* 3. CIRCULAR PARENT DIAL + SWITCH MODE + MACRO-LCM */}
      <div className="parent-overview">
        <svg width="124" height="124" viewBox="0 0 124 124" className="parent-dial-svg">
          <circle cx="62" cy="62" r="54" fill="#090d14" stroke="rgba(148,163,184,0.18)" />
          {unrolledSlots.map((slot) => {
            const sweep = (slot.length / totalLen) * 360;
            const d = describeArc(62, 62, 42, angleCursor + 1.8, angleCursor + sweep - 1.8);
            const mid = polarToCartesian(62, 62, 42, angleCursor + sweep / 2);
            angleCursor += sweep;
            return (
              <g key={slot.slotIndex}>
                <path
                  d={d}
                  fill="none"
                  stroke={slot.color}
                  strokeWidth="11"
                  strokeLinecap="butt"
                  opacity={playbackMode === 'macro' ? 0.92 : 0.4}
                />
                <text
                  x={mid.x}
                  y={mid.y + 3.2}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill="#080b11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {slot.letter}
                </text>
              </g>
            );
          })}
          <line
            x1="62"
            y1="62"
            x2={playheadTip.x}
            y2={playheadTip.y}
            stroke={playbackMode === 'macro' ? '#ffffff' : '#64748b'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="62" cy="62" r="21" fill="#0d121d" stroke="rgba(148,163,184,0.25)" />
          <text
            x="62"
            y="58"
            textAnchor="middle"
            fontSize="8.5"
            fill="#94a3b8"
            fontFamily="JetBrains Mono, monospace"
          >
            LCM
          </text>
          <text
            x="62"
            y="71"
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
          <div className="anchor-pick-bar">
            <button
              className={`btn-pick-seq ${mapPickTarget ? 'is-active' : ''}`}
              onClick={
                mapPickTarget ? () => onPickSingleLetter(null) : onStartPickSequence
              }
              title="2Dマップ上で順番にクリックしてアンカー点を設定"
            >
              <Crosshair size={12} />
              {mapPickTarget
                ? `ピック中: ${mapPickTarget} (解除)`
                : `マップで${tpl.requiredLetters.join('→')}をピック`}
            </button>
            <button
              className="btn-xs"
              onClick={onAutoPickMusicalAnchors}
              title="マップからバランスの良いアンカー点を自動選出"
            >
              <Sparkles size={11} /> 自動選出
            </button>
          </div>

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
              <span className="muted">1周:</span> {totalLen} st ({unrolledSlots.length}枠) /{' '}
              <strong className="text-cyan">LCM {macroAnalysis.macroLcm}</strong>
            </div>
            {switchMode === 'free-run' && (
              <div className="orbit-breakdown">
                ×{macroAnalysis.macroRepeats}周 (K×{macroAnalysis.trackRepeats.kick} S×
                {macroAnalysis.trackRepeats.snare} H×{macroAnalysis.trackRepeats.hat} ★×
                {macroAnalysis.trackRepeats.accent})
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. REQUIRED LETTER SLOTS (A, B, [C], [D]) */}
      <div className="zone-list">
        {tpl.requiredLetters.map((letter) => {
          const slot = zoneBank[letter];
          const isSwapped = slot.anchor.id !== slot.live.id;
          const liveGenre = GENRE_BY_ID[slot.live.primaryGenre];
          const isPickingThis = mapPickTarget === letter;

          return (
            <div
              key={letter}
              className={`zone-card ${isPickingThis ? 'is-picking-card' : ''}`}
              style={{ borderLeftColor: slot.color }}
            >
              <div className="zone-card-top">
                <span className="zone-badge mono" style={{ backgroundColor: slot.color }}>
                  {letter}
                </span>
                <span className="zone-slot-genre" style={{ color: liveGenre?.color }}>
                  {liveGenre?.shortLabel}
                </span>
                <span className="zone-inline-formula mono">
                  K{slot.live.kick.period}/S{slot.live.snare.period}/H{slot.live.hat.period}
                  {slot.live.inhibitA.enabled ? `/-A${slot.live.inhibitA.period}` : ''}
                </span>
                {isSwapped && <span className="swapped-tag mono">隣接移動中</span>}
              </div>

              <div className="zone-controls-row">
                <label className="slider-inline">
                  <span className="mono">{slot.length} st</span>
                  <input
                    type="range"
                    min={2}
                    max={24}
                    value={slot.length}
                    onChange={(e) => onUpdateSlotLength(letter, Number(e.target.value))}
                  />
                </label>

                <div className="zone-assign-actions">
                  <button
                    className={`btn-xs ${isPickingThis ? 'btn-picking-active' : ''}`}
                    onClick={() => onPickSingleLetter(isPickingThis ? null : letter)}
                    title={`2Dマップ上でクリックして ${letter} を選ぶ`}
                  >
                    <Crosshair size={11} /> 選択
                  </button>
                  <button
                    className="btn-xs"
                    onClick={() => onAssignActiveToLetter(letter)}
                    title="現在試聴中の点をアンカーに設定"
                  >
                    ←現点
                  </button>
                  <button
                    className="btn-xs"
                    onClick={() => onSwapLetterAdjacent(letter)}
                    title={`${letter} を2Dマップ上の隣接リズムへ1回入れ替え`}
                  >
                    <Shuffle size={11} /> 隣接
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
