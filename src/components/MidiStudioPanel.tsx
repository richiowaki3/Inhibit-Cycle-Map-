import React, { useState } from 'react';
import {
  Cable,
  Download,
  RefreshCw,
  AlertTriangle,
  Radio,
  Sparkles,
} from 'lucide-react';
import type {
  MidiConfig,
  MidiLogEntry,
  PlaybackMode,
  TrackId,
} from '../types/rhythm';
import {
  MIDI_NOTE_PRESETS,
  midiNoteToName,
  type MidiOutputPortInfo,
  type MidiStatus,
} from '../midi/webMidiEngine';

interface MidiStudioPanelProps {
  midiStatus: MidiStatus;
  midiPorts: MidiOutputPortInfo[];
  midiConfig: MidiConfig;
  midiLogs: MidiLogEntry[];
  midiPulse: boolean;
  playbackMode: PlaybackMode;
  activeStepCount: number;
  bpm: number;
  onConnectMidi: () => void;
  onChangeMidiConfig: (patch: Partial<MidiConfig>) => void;
  onChangeTrackNote: (track: TrackId, note: number) => void;
  onApplyPreset: (presetId: string) => void;
  onPanic: () => void;
  onExportMidi: (repeats: number, scope: 'single' | 'macro') => void;
}

export const MidiStudioPanel: React.FC<MidiStudioPanelProps> = ({
  midiStatus,
  midiPorts,
  midiConfig,
  midiLogs,
  midiPulse,
  playbackMode,
  activeStepCount,
  bpm,
  onConnectMidi,
  onChangeMidiConfig,
  onChangeTrackNote,
  onApplyPreset,
  onPanic,
  onExportMidi,
}) => {
  const [exportRepeats, setExportRepeats] = useState(4);
  const [exportScope, setExportScope] = useState<'single' | 'macro'>(playbackMode);

  const trackLabels: { id: TrackId; label: string; color: string }[] = [
    { id: 'kick', label: 'Kick (+)', color: '#22d3ee' },
    { id: 'snare', label: 'Snare (+)', color: '#f59e0b' },
    { id: 'hat', label: 'Hi-Hat (+)', color: '#a78bfa' },
  ];

  return (
    <div className="panel-section midi-studio-panel">
      <div className="section-header">
        <div className="section-title-group">
          <Cable size={15} className="text-emerald" />
          <h3>MIDI アプリ出力 &amp; SMF (.mid) エクスポート</h3>
        </div>
        <div className="midi-status-row">
          <span className={`tx-led ${midiPulse ? 'lit' : ''}`} title="MIDI TX" />
          <span className={`status-pill status-${midiStatus}`}>
            {midiStatus === 'ready'
              ? `READY (${midiPorts.length})`
              : midiStatus === 'unsupported'
                ? 'WEB MIDI非対応'
                : midiStatus === 'denied'
                  ? 'アクセス拒否'
                  : '未接続'}
          </span>
        </div>
      </div>

      {/* Real-time Web MIDI Output */}
      <div className="midi-card">
        <div className="midi-card-row">
          <button className="btn-midi-connect" onClick={onConnectMidi}>
            <RefreshCw size={13} />
            {midiStatus === 'ready' ? 'ポート再スキャン' : 'Web MIDI 接続'}
          </button>

          <label className="toggle-inline">
            <input
              type="checkbox"
              checked={midiConfig.enabled}
              onChange={(e) => onChangeMidiConfig({ enabled: e.target.checked })}
            />
            <span>MIDI OUT 有効</span>
          </label>

          <button className="btn-xs btn-warn" onClick={onPanic} title="All Notes Off (CC 123)">
            <AlertTriangle size={12} /> PANIC
          </button>
        </div>

        <div className="midi-port-row">
          <label className="field-label">出力デバイス</label>
          <select
            className="select-dark"
            value={midiConfig.outputId ?? ''}
            onChange={(e) =>
              onChangeMidiConfig({
                outputId: e.target.value || null,
                enabled: Boolean(e.target.value),
              })
            }
          >
            <option value="">
              {midiPorts.length === 0
                ? '— MIDI出力ポートが見つかりません (loopMIDI / IAC等を使用) —'
                : '— ポートを選択 —'}
            </option>
            {midiPorts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.manufacturer ? `(${p.manufacturer})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Presets */}
        <div className="midi-presets-row">
          <span className="field-label">
            <Sparkles size={11} /> ノートマップ:
          </span>
          <div className="preset-chips">
            {MIDI_NOTE_PRESETS.map((pr) => (
              <button
                key={pr.id}
                className="btn-xs"
                onClick={() => onApplyPreset(pr.id)}
              >
                {pr.name.split(' (')[0]}
              </button>
            ))}
          </div>
        </div>

        {/* Channel, Velocity, Gate, Clock */}
        <div className="midi-params-grid">
          <label className="mini-field">
            <span>Channel</span>
            <input
              type="number"
              min={1}
              max={16}
              value={midiConfig.channel}
              onChange={(e) =>
                onChangeMidiConfig({
                  channel: Math.max(1, Math.min(16, Number(e.target.value) || 10)),
                })
              }
            />
          </label>
          <label className="mini-field">
            <span>Velocity</span>
            <input
              type="number"
              min={1}
              max={127}
              value={midiConfig.baseVelocity}
              onChange={(e) =>
                onChangeMidiConfig({
                  baseVelocity: Math.max(1, Math.min(127, Number(e.target.value) || 110)),
                })
              }
            />
          </label>
          <label className="mini-field">
            <span>Gate (ms)</span>
            <input
              type="number"
              min={15}
              max={250}
              step={5}
              value={midiConfig.gateMs}
              onChange={(e) =>
                onChangeMidiConfig({
                  gateMs: Math.max(15, Math.min(250, Number(e.target.value) || 60)),
                })
              }
            />
          </label>
          <label className="toggle-inline clock-toggle">
            <input
              type="checkbox"
              checked={midiConfig.clockEnabled}
              onChange={(e) => onChangeMidiConfig({ clockEnabled: e.target.checked })}
            />
            <span>
              <Radio size={11} /> Clock (24PPQN)
            </span>
          </label>
        </div>

        {/* Per-track MIDI Note Mapping */}
        <div className="midi-notes-grid">
          {trackLabels.map((tr) => (
            <div key={tr.id} className="midi-note-cell">
              <span className="note-track-label" style={{ color: tr.color }}>
                {tr.label}
              </span>
              <div className="note-input-wrap">
                <input
                  type="number"
                  min={0}
                  max={127}
                  value={midiConfig.notes[tr.id]}
                  onChange={(e) =>
                    onChangeTrackNote(
                      tr.id,
                      Math.max(0, Math.min(127, Number(e.target.value) || 0))
                    )
                  }
                />
                <span className="mono note-name">{midiNoteToName(midiConfig.notes[tr.id])}</span>
              </div>
            </div>
          ))}

          <div className="midi-note-cell">
            <label className="toggle-inline-xs" style={{ color: '#f43f5e' }}>
              <input
                type="checkbox"
                checked={midiConfig.inhibitNoteEnabled}
                onChange={(e) =>
                  onChangeMidiConfig({ inhibitNoteEnabled: e.target.checked })
                }
              />
              <span>−Inhibit送信</span>
            </label>
            <div className="note-input-wrap">
              <input
                type="number"
                min={0}
                max={127}
                disabled={!midiConfig.inhibitNoteEnabled}
                value={midiConfig.inhibitNote}
                onChange={(e) =>
                  onChangeMidiConfig({
                    inhibitNote: Math.max(0, Math.min(127, Number(e.target.value) || 37)),
                  })
                }
              />
              <span className="mono note-name">{midiNoteToName(midiConfig.inhibitNote)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Standard MIDI File (.mid) Export */}
      <div className="midi-export-card">
        <div className="export-header">
          <strong>Standard MIDI File (.mid) 書出し</strong>
          <span className="mono muted">480 TPQN / {bpm} BPM / Ghost Velocity対応</span>
        </div>
        <div className="export-controls">
          <div className="segmented-sm">
            <button
              className={exportScope === 'single' ? 'active' : ''}
              onClick={() => setExportScope('single')}
            >
              単体LCM
            </button>
            <button
              className={exportScope === 'macro' ? 'active' : ''}
              onClick={() => setExportScope('macro')}
            >
              親大周期
            </button>
          </div>
          <label className="mini-field inline-repeat">
            <span>ループ数</span>
            <select
              className="select-dark-sm"
              value={exportRepeats}
              onChange={(e) => setExportRepeats(Number(e.target.value))}
            >
              <option value={1}>1×</option>
              <option value={2}>2×</option>
              <option value={4}>4×</option>
              <option value={8}>8×</option>
            </select>
          </label>
          <button
            className="btn-export-mid"
            onClick={() => onExportMidi(exportRepeats, exportScope)}
          >
            <Download size={14} /> .mid ダウンロード
          </button>
        </div>
        <div className="export-meta mono">
          現在のシーケンス長: {activeStepCount} steps × {exportRepeats} = {activeStepCount * exportRepeats} steps
        </div>
      </div>

      {/* Live MIDI Monitor */}
      <div className="midi-monitor">
        <div className="monitor-title mono">MIDI TX MONITOR</div>
        <div className="monitor-log mono">
          {midiLogs.length === 0 ? (
            <div className="muted">MIDI出力イベント待機中...</div>
          ) : (
            midiLogs.slice(0, 8).map((entry) => (
              <div key={entry.id} className={`log-line log-${entry.type}`}>
                {entry.summary}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
