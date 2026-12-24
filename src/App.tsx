import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Volume2,
  VolumeX,
  Cable,
  Download,
  Eye,
  EyeOff,
  Disc3,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  EvaluatedStep,
  GenreId,
  LiveInhibitConfig,
  MidiConfig,
  MidiLogEntry,
  ParentZone,
  PhaseMode,
  PlaybackMode,
  RhythmPattern,
  StepDivision,
  SwitchMode,
  TrackId,
} from './types/rhythm';
import {
  createPatternFromParams,
  evaluateSinglePatternCycle,
  generateAllPatterns,
} from './math/rhythmGenerator';
import { GENRE_BY_ID } from './math/genreClusters';
import { analyzeMacroCycle, resolveZonePattern } from './math/parentCycle';
import { PercussionSynthEngine } from './audio/synthEngine';
import { RhythmScheduler } from './audio/scheduler';
import {
  MIDI_NOTE_PRESETS,
  WebMidiEngine,
  type MidiOutputPortInfo,
  type MidiStatus,
} from './midi/webMidiEngine';
import { buildStandardMidiFile, downloadMidiFile } from './midi/midiExport';
import { CycleMapCanvas } from './components/CycleMapCanvas';
import { GenreClusterPanel } from './components/GenreClusterPanel';
import { TurntableVisualizer } from './components/TurntableVisualizer';
import { ChildTurntableControls } from './components/ChildTurntableControls';
import { ParentTurntablePanel } from './components/ParentTurntablePanel';
import { MidiStudioPanel } from './components/MidiStudioPanel';
import { LiveTimeline } from './components/LiveTimeline';

const ZONE_COLORS = ['#22d3ee', '#f59e0b', '#a78bfa', '#34d399'];
const ZONE_IDS = ['A', 'B', 'C', 'D'];

export const App: React.FC = () => {
  // --- Enumeration Controls ---
  const [maxN, setMaxN] = useState<number>(4);
  const [includeRest, setIncludeRest] = useState<boolean>(true);
  const [dedupePermutations, setDedupePermutations] = useState<boolean>(false);
  const [phaseMode, setPhaseMode] = useState<PhaseMode>('backbeat');
  const [showGenreClusters, setShowGenreClusters] = useState<boolean>(true);

  // Exhaustive GCD=1 pattern enumeration
  const allPatterns = useMemo(
    () =>
      generateAllPatterns({
        maxN,
        includeRest,
        dedupePermutations,
        phaseMode,
      }),
    [maxN, includeRest, dedupePermutations, phaseMode]
  );

  // --- Active Pattern & Live Overrides ---
  const [activePattern, setActivePattern] = useState<RhythmPattern>(() =>
    createPatternFromParams(
      { period: 4, phase: 0 },
      { period: 3, phase: 1 },
      { period: 2, phase: 0 },
      { enabled: true, period: 5, phase: 2 }
    )
  );
  const [inhibitAStrength, setInhibitAStrength] = useState<number>(100);
  const [inhibitB, setInhibitB] = useState<LiveInhibitConfig>({
    enabled: false,
    period: 16,
    phase: 15,
    strength: 100,
  });
  const [trackMutes, setTrackMutes] = useState<Record<TrackId, boolean>>({
    kick: false,
    snare: false,
    hat: false,
  });

  // --- Genre Selection & Auto-Play ---
  const [selectedGenre, setSelectedGenre] = useState<GenreId | null>(null);
  const [autoPlayGenre, setAutoPlayGenre] = useState<boolean>(false);

  // --- Parent Meta-Turntable ---
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('single');
  const [switchMode, setSwitchMode] = useState<SwitchMode>('free-run');
  const [zones, setZones] = useState<ParentZone[]>([
    {
      id: 'A',
      name: 'Zone A',
      length: 8,
      color: ZONE_COLORS[0],
      assignment: {
        type: 'genre',
        genreId: 'techno-house',
        label: 'テクノ・ハウス',
        patternIndex: 0,
      },
    },
    {
      id: 'B',
      name: 'Zone B',
      length: 7,
      color: ZONE_COLORS[1],
      assignment: {
        type: 'genre',
        genreId: 'indian',
        label: 'インド（ターラ）',
        patternIndex: 0,
      },
    },
  ]);

  // --- Transport & Audio ---
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [bpm, setBpm] = useState<number>(122);
  const [division, setDivision] = useState<StepDivision>('16th');
  const [synthEnabled, setSynthEnabled] = useState<boolean>(true);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [liveStep, setLiveStep] = useState<EvaluatedStep | null>(null);
  const [rightTab, setRightTab] = useState<'turntable' | 'midi'>('turntable');

  // --- Web MIDI State ---
  const [midiStatus, setMidiStatus] = useState<MidiStatus>('idle');
  const [midiPorts, setMidiPorts] = useState<MidiOutputPortInfo[]>([]);
  const [midiLogs, setMidiLogs] = useState<MidiLogEntry[]>([]);
  const [midiPulse, setMidiPulse] = useState<boolean>(false);
  const [midiConfig, setMidiConfig] = useState<MidiConfig>({
    enabled: false,
    outputId: null,
    channel: 10,
    notes: { kick: 36, snare: 38, hat: 42 },
    inhibitNoteEnabled: false,
    inhibitNote: 37,
    baseVelocity: 112,
    gateMs: 60,
    clockEnabled: false,
  });

  // --- Evaluated Sequences ---
  const singleSteps = useMemo(
    () => evaluateSinglePatternCycle(activePattern, inhibitAStrength, inhibitB, 128),
    [activePattern, inhibitAStrength, inhibitB]
  );

  const macroAnalysis = useMemo(
    () =>
      analyzeMacroCycle(
        zones,
        allPatterns,
        activePattern,
        switchMode,
        inhibitAStrength,
        inhibitB,
        256
      ),
    [zones, allPatterns, activePattern, switchMode, inhibitAStrength, inhibitB]
  );

  const activeSequenceSteps =
    playbackMode === 'macro' ? macroAnalysis.steps : singleSteps;

  // Live pattern shown in Turntable Visualizer (reflects current zone when in Macro mode!)
  const displayedPattern = useMemo(() => {
    if (playbackMode === 'single') return activePattern;
    const step = activeSequenceSteps[currentStepIndex % Math.max(1, activeSequenceSteps.length)];
    const z = zones.find((zone) => zone.id === step?.zoneId) ?? zones[0];
    return z ? resolveZonePattern(z, allPatterns, activePattern) : activePattern;
  }, [playbackMode, activePattern, activeSequenceSteps, currentStepIndex, zones, allPatterns]);

  // --- Audio & MIDI Singletons ---
  const synthRef = useRef<PercussionSynthEngine | null>(null);
  const midiRef = useRef<WebMidiEngine | null>(null);
  const schedulerRef = useRef<RhythmScheduler | null>(null);

  if (!synthRef.current) synthRef.current = new PercussionSynthEngine();
  if (!midiRef.current) midiRef.current = new WebMidiEngine();

  // Keep fresh state in ref for zero-stutter lookahead scheduler callbacks
  const liveStateRef = useRef({
    steps: activeSequenceSteps,
    bpm,
    division,
    trackMutes,
    midiConfig,
  });
  liveStateRef.current = {
    steps: activeSequenceSteps,
    bpm,
    division,
    trackMutes,
    midiConfig,
  };

  // Initialize MIDI callbacks & Scheduler once
  useEffect(() => {
    const midi = midiRef.current!;
    setMidiStatus(midi.getStatus());
    midi.setCallbacks({
      onPortsChange: (ports) => {
        setMidiPorts(ports);
        setMidiConfig((prev) => {
          if (prev.outputId && ports.some((p) => p.id === prev.outputId)) return prev;
          if (ports.length > 0 && !prev.outputId) {
            return { ...prev, outputId: ports[0].id };
          }
          return prev;
        });
      },
      onLog: (entry) => {
        setMidiLogs((prev) => [entry, ...prev].slice(0, 30));
      },
    });

    let pulseTimer: number | null = null;
    schedulerRef.current = new RhythmScheduler(synthRef.current!, midi, {
      getStepData: (idx) => {
        const s = liveStateRef.current;
        const total = Math.max(1, s.steps.length);
        const wrapped = ((idx % total) + total) % total;
        return {
          step: s.steps[wrapped],
          totalSteps: total,
          bpm: s.bpm,
          division: s.division,
          trackMutes: s.trackMutes,
          midiConfig: s.midiConfig,
        };
      },
      onVisualStep: (stepIdx, step) => {
        setCurrentStepIndex(stepIdx);
        setLiveStep(step);
      },
      onMidiPulse: () => {
        setMidiPulse(true);
        if (pulseTimer !== null) window.clearTimeout(pulseTimer);
        pulseTimer = window.setTimeout(() => setMidiPulse(false), 90);
      },
    });

    return () => {
      schedulerRef.current?.stop();
      if (pulseTimer !== null) window.clearTimeout(pulseTimer);
    };
  }, []);

  // Sync synth enable toggle
  useEffect(() => {
    synthRef.current?.setEnabled(synthEnabled);
  }, [synthEnabled]);

  // Genre Auto-Play timer: cycles smoothly through patterns inside selected genre
  const genreAutoIndexRef = useRef(0);
  useEffect(() => {
    if (!autoPlayGenre || !selectedGenre) return;
    const matching = allPatterns.filter((p) => p.genres.includes(selectedGenre));
    if (matching.length === 0) return;

    const advance = () => {
      const next = matching[genreAutoIndexRef.current % matching.length];
      genreAutoIndexRef.current = (genreAutoIndexRef.current + 1) % matching.length;
      setActivePattern(next);
      setPlaybackMode('single');
      if (!schedulerRef.current?.getIsPlaying()) {
        schedulerRef.current?.start(0);
        setIsPlaying(true);
      }
    };

    advance();
    const intervalMs = Math.max(1800, Math.round((60 / bpm) * 4 * 1000)); // ~1 bar of 4/4
    const timer = window.setInterval(advance, intervalMs);
    return () => window.clearInterval(timer);
  }, [autoPlayGenre, selectedGenre, allPatterns, bpm]);

  // --- Handlers ---
  const handleTogglePlay = useCallback(() => {
    const sched = schedulerRef.current;
    if (!sched) return;
    if (sched.getIsPlaying()) {
      sched.stop();
      setIsPlaying(false);
    } else {
      sched.start(currentStepIndex);
      setIsPlaying(true);
    }
  }, [currentStepIndex]);

  // Keyboard shortcut: Space to Play/Stop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLSelectElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleSelectPattern = useCallback((pattern: RhythmPattern) => {
    setAutoPlayGenre(false);
    setActivePattern(pattern);
    setPlaybackMode('single');
    if (schedulerRef.current && !schedulerRef.current.getIsPlaying()) {
      schedulerRef.current.start(0);
      setIsPlaying(true);
    }
  }, []);

  const handleChangeTrack = (track: TrackId, period: number, phase: number) => {
    setActivePattern((prev) =>
      createPatternFromParams(
        track === 'kick' ? { period, phase } : prev.kick,
        track === 'snare' ? { period, phase } : prev.snare,
        track === 'hat' ? { period, phase } : prev.hat,
        prev.inhibitA,
        inhibitAStrength
      )
    );
  };

  const handleChangeInhibitA = (enabled: boolean, period: number, phase: number) => {
    setActivePattern((prev) =>
      createPatternFromParams(
        prev.kick,
        prev.snare,
        prev.hat,
        { enabled, period, phase },
        inhibitAStrength
      )
    );
  };

  const handleChangeInhibitAStrength = (strength: number) => {
    setInhibitAStrength(strength);
    setActivePattern((prev) =>
      createPatternFromParams(prev.kick, prev.snare, prev.hat, prev.inhibitA, strength)
    );
  };

  const handleAssignPatternToZoneIndex = (zoneIndex: number, pattern: RhythmPattern) => {
    setZones((prev) =>
      prev.map((z, idx) =>
        idx === zoneIndex
          ? {
              ...z,
              assignment: {
                type: 'pattern',
                pattern,
                label: `K${pattern.kick.period}/S${pattern.snare.period}/H${pattern.hat.period}${pattern.inhibitA.enabled ? `/-A${pattern.inhibitA.period}` : ''}`,
              },
            }
          : z
      )
    );
    setPlaybackMode('macro');
  };

  const handleAssignGenreToZoneIndex = (zoneIndex: number, genreId: GenreId) => {
    const g = GENRE_BY_ID[genreId];
    setZones((prev) =>
      prev.map((z, idx) =>
        idx === zoneIndex
          ? {
              ...z,
              assignment: {
                type: 'genre',
                genreId,
                label: g.nameJa,
                patternIndex: 0,
              },
            }
          : z
      )
    );
    setPlaybackMode('macro');
  };

  const handleConnectMidi = async () => {
    const res = await midiRef.current!.connect();
    setMidiStatus(res.status);
    setMidiPorts(res.ports);
    if (res.ports.length > 0) {
      setMidiConfig((prev) => ({
        ...prev,
        outputId: prev.outputId ?? res.ports[0].id,
        enabled: true,
      }));
    }
  };

  const handleApplyMidiPreset = (presetId: string) => {
    const preset = MIDI_NOTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setMidiConfig((prev) => ({
      ...prev,
      channel: preset.channel,
      notes: { ...preset.notes },
      inhibitNote: preset.inhibitNote,
    }));
  };

  const handleExportMidi = (repeats: number, scope: 'single' | 'macro') => {
    const stepsToExport = scope === 'macro' ? macroAnalysis.steps : singleSteps;
    const trackName =
      scope === 'macro'
        ? `InhibitCycle_Macro_${switchMode}_LCM${macroAnalysis.macroLcm}`
        : `InhibitCycle_${activePattern.id}`;
    const bytes = buildStandardMidiFile({
      steps: stepsToExport,
      repeats,
      bpm,
      division,
      midiConfig,
      trackName,
    });
    const filename =
      scope === 'macro'
        ? `inhibit-macro-${switchMode}-${macroAnalysis.macroLcm}st-${bpm}bpm.mid`
        : `inhibit-${activePattern.id}-${bpm}bpm.mid`;
    downloadMidiFile(bytes, filename);
  };

  const handleJumpToStep = (stepIndex: number) => {
    setCurrentStepIndex(stepIndex);
    setLiveStep(activeSequenceSteps[stepIndex] ?? null);
    schedulerRef.current?.jumpToStep(stepIndex);
  };

  return (
    <div className="app-shell">
      {/* TOP INSTRUMENT TRANSPORT & MIDI BAR */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-logo">
            <Disc3 size={20} className={isPlaying ? 'spin-slow text-cyan' : 'text-cyan'} />
          </div>
          <div>
            <h1 className="brand-title">INHIBIT-CYCLE-MAP</h1>
            <div className="brand-sub mono">
              Turntable Polyrhythm Synthesizer &amp; MIDI Sequencer
            </div>
          </div>
        </div>

        <div className="transport-cluster">
          <button
            className={`btn-play ${isPlaying ? 'is-playing' : ''}`}
            onClick={handleTogglePlay}
            title="再生 / 停止 (Space)"
          >
            {isPlaying ? <Square size={15} /> : <Play size={15} />}
            <span>{isPlaying ? 'STOP' : 'PLAY'}</span>
          </button>

          <div className="bpm-control">
            <span className="mono bpm-label">BPM</span>
            <input
              type="range"
              min={45}
              max={220}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
            />
            <input
              type="number"
              className="bpm-num mono"
              min={45}
              max={220}
              value={bpm}
              onChange={(e) =>
                setBpm(Math.max(45, Math.min(220, Number(e.target.value) || 120)))
              }
            />
          </div>

          <div className="segmented-sm" title="ステップ音価">
            {(['16th', '8th', 'triplet'] as StepDivision[]).map((div) => (
              <button
                key={div}
                className={division === div ? 'active' : ''}
                onClick={() => setDivision(div)}
              >
                {div === '16th' ? '1/16' : div === '8th' ? '1/8' : '3連'}
              </button>
            ))}
          </div>

          <div className="segmented-sm" title="再生モード切替">
            <button
              className={playbackMode === 'single' ? 'active' : ''}
              onClick={() => setPlaybackMode('single')}
            >
              単体パターン
            </button>
            <button
              className={playbackMode === 'macro' ? 'active' : ''}
              onClick={() => setPlaybackMode('macro')}
            >
              大テーブル連動
            </button>
          </div>
        </div>

        <div className="io-cluster">
          <button
            className={`btn-io ${synthEnabled ? 'is-on' : ''}`}
            onClick={() => setSynthEnabled((v) => !v)}
            title="内蔵Web Audioシンセ ON/OFF（外部MIDI音源のみ鳴らす場合はOFF）"
          >
            {synthEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>SYNTH</span>
          </button>

          <button
            className={`btn-io ${midiConfig.enabled ? 'is-midi-on' : ''}`}
            onClick={() => {
              setRightTab('midi');
              if (midiStatus === 'idle') void handleConnectMidi();
            }}
            title="MIDI出力設定を開く"
          >
            <span className={`tx-led-sm ${midiPulse ? 'lit' : ''}`} />
            <Cable size={14} />
            <span>MIDI {midiConfig.enabled ? `CH${midiConfig.channel}` : 'STUDIO'}</span>
          </button>

          <button
            className="btn-export-quick"
            onClick={() => handleExportMidi(playbackMode === 'macro' ? 1 : 4, playbackMode)}
            title="現在のシーケンスをStandard MIDI File (.mid)で即ダウンロード"
          >
            <Download size={14} />
            <span>.MID</span>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <main className="workspace-grid">
        {/* LEFT: ALL-POINTS 2D MAP + 12 GENRE CLUSTERS */}
        <section className="map-column">
          <div className="map-toolbar">
            <div className="toolbar-group">
              <span className="toolbar-label mono">Max N:</span>
              <div className="segmented-sm">
                {[3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    className={maxN === n ? 'active' : ''}
                    onClick={() => setMaxN(n)}
                  >
                    N={n}
                  </button>
                ))}
              </div>

              <label className="toggle-pill">
                <input
                  type="checkbox"
                  checked={includeRest}
                  onChange={(e) => setIncludeRest(e.target.checked)}
                />
                <span>−A 休符列挙</span>
              </label>

              <label className="toggle-pill">
                <input
                  type="checkbox"
                  checked={dedupePermutations}
                  onChange={(e) => setDedupePermutations(e.target.checked)}
                />
                <span>順列重複除外</span>
              </label>

              <select
                className="select-dark-sm"
                value={phaseMode}
                onChange={(e) => setPhaseMode(e.target.value as PhaseMode)}
                title="初期位相プリセット"
              >
                <option value="backbeat">位相: Backbeat</option>
                <option value="zero">位相: 0揃い</option>
                <option value="poly">位相: Poly Offset</option>
              </select>
            </div>

            <div className="toolbar-group">
              <button
                className="btn-xs"
                onClick={() => setShowGenreClusters((v) => !v)}
                title="12ジャンル集合オーバーレイの表示/非表示"
              >
                {showGenreClusters ? <Eye size={12} /> : <EyeOff size={12} />}
                集合表示
              </button>
              <span className="point-count-badge mono">
                GCD=1: <strong>{allPatterns.length.toLocaleString()}</strong> pts
              </span>
            </div>
          </div>

          <CycleMapCanvas
            patterns={allPatterns}
            activePattern={displayedPattern}
            selectedGenre={selectedGenre}
            zones={zones}
            showGenreClusters={showGenreClusters}
            onSelectPattern={handleSelectPattern}
            onAssignPatternToZone={handleAssignPatternToZoneIndex}
          />

          <GenreClusterPanel
            patterns={allPatterns}
            selectedGenre={selectedGenre}
            autoPlayGenre={autoPlayGenre}
            onSelectGenre={(gid) => {
              setSelectedGenre(gid);
              if (!gid) setAutoPlayGenre(false);
            }}
            onToggleAutoPlay={() => setAutoPlayGenre((v) => !v)}
            onAssignGenreToZone={handleAssignGenreToZoneIndex}
            onApplyRecommendedBpm={(targetBpm) => setBpm(targetBpm)}
          />
        </section>

        {/* RIGHT: TURNTABLE INSTRUMENT & MIDI STUDIO */}
        <aside className="cockpit-column">
          <div className="cockpit-tabs">
            <button
              className={rightTab === 'turntable' ? 'active' : ''}
              onClick={() => setRightTab('turntable')}
            >
              <SlidersHorizontal size={14} /> ターンテーブル &amp; 親制御
            </button>
            <button
              className={rightTab === 'midi' ? 'active' : ''}
              onClick={() => setRightTab('midi')}
            >
              <Cable size={14} /> MIDI アプリ出力 &amp; 書出し
            </button>
          </div>

          <div className="cockpit-scroll">
            {/* Always show live spinning turntable needles at top of cockpit */}
            <TurntableVisualizer
              pattern={displayedPattern}
              inhibitAStrength={inhibitAStrength}
              inhibitB={inhibitB}
              currentStep={liveStep ?? activeSequenceSteps[0] ?? null}
              isPlaying={isPlaying}
            />

            {rightTab === 'turntable' ? (
              <>
                <ChildTurntableControls
                  pattern={activePattern}
                  inhibitAStrength={inhibitAStrength}
                  inhibitB={inhibitB}
                  trackMutes={trackMutes}
                  onChangeTrack={handleChangeTrack}
                  onToggleTrackMute={(tr) =>
                    setTrackMutes((prev) => ({ ...prev, [tr]: !prev[tr] }))
                  }
                  onChangeInhibitA={handleChangeInhibitA}
                  onChangeInhibitAStrength={handleChangeInhibitAStrength}
                  onChangeInhibitB={(patch) =>
                    setInhibitB((prev) => ({ ...prev, ...patch }))
                  }
                />

                <ParentTurntablePanel
                  playbackMode={playbackMode}
                  onChangePlaybackMode={setPlaybackMode}
                  zones={zones}
                  switchMode={switchMode}
                  onChangeSwitchMode={setSwitchMode}
                  macroAnalysis={macroAnalysis}
                  currentStepIndex={currentStepIndex}
                  allPatterns={allPatterns}
                  activePattern={activePattern}
                  selectedGenre={selectedGenre}
                  onUpdateZoneLength={(zoneId, length) =>
                    setZones((prev) =>
                      prev.map((z) => (z.id === zoneId ? { ...z, length } : z))
                    )
                  }
                  onAssignCurrentPattern={(zoneId) => {
                    const idx = zones.findIndex((z) => z.id === zoneId);
                    if (idx >= 0) handleAssignPatternToZoneIndex(idx, activePattern);
                  }}
                  onAssignSelectedGenre={(zoneId) => {
                    if (!selectedGenre) return;
                    const idx = zones.findIndex((z) => z.id === zoneId);
                    if (idx >= 0) handleAssignGenreToZoneIndex(idx, selectedGenre);
                  }}
                  onStepZoneGenrePattern={(zoneId, delta) =>
                    setZones((prev) =>
                      prev.map((z) =>
                        z.id === zoneId && z.assignment.type === 'genre'
                          ? {
                              ...z,
                              assignment: {
                                ...z.assignment,
                                patternIndex: z.assignment.patternIndex + delta,
                              },
                            }
                          : z
                      )
                    )
                  }
                  onAddZone={() => {
                    if (zones.length >= 4) return;
                    const nextIdx = zones.length;
                    const nextId = ZONE_IDS[nextIdx];
                    setZones((prev) => [
                      ...prev,
                      {
                        id: nextId,
                        name: `Zone ${nextId}`,
                        length: 6,
                        color: ZONE_COLORS[nextIdx],
                        assignment: {
                          type: 'pattern',
                          pattern: activePattern,
                          label: `K${activePattern.kick.period}/S${activePattern.snare.period}/H${activePattern.hat.period}`,
                        },
                      },
                    ]);
                  }}
                  onRemoveZone={(zoneId) =>
                    setZones((prev) => prev.filter((z) => z.id !== zoneId))
                  }
                />
              </>
            ) : (
              <MidiStudioPanel
                midiStatus={midiStatus}
                midiPorts={midiPorts}
                midiConfig={midiConfig}
                midiLogs={midiLogs}
                midiPulse={midiPulse}
                playbackMode={playbackMode}
                activeStepCount={activeSequenceSteps.length}
                bpm={bpm}
                onConnectMidi={handleConnectMidi}
                onChangeMidiConfig={(patch) =>
                  setMidiConfig((prev) => ({ ...prev, ...patch }))
                }
                onChangeTrackNote={(track, note) =>
                  setMidiConfig((prev) => ({
                    ...prev,
                    notes: { ...prev.notes, [track]: note },
                  }))
                }
                onApplyPreset={handleApplyMidiPreset}
                onPanic={() => midiRef.current?.panic(midiConfig)}
                onExportMidi={handleExportMidi}
              />
            )}
          </div>
        </aside>
      </main>

      {/* BOTTOM LIVE STEP TIMELINE */}
      <LiveTimeline
        steps={activeSequenceSteps}
        currentStepIndex={currentStepIndex}
        isPlaying={isPlaying}
        playbackMode={playbackMode}
        showInhibitB={inhibitB.enabled}
        truncated={playbackMode === 'macro' && macroAnalysis.truncatedForDisplay}
        totalMacroLcm={macroAnalysis.macroLcm}
        onJumpToStep={handleJumpToStep}
      />
    </div>
  );
};

export default App;
