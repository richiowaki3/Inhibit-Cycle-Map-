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
  AccentConfig,
  EvaluatedStep,
  FormTemplateId,
  GenreId,
  LiveInhibitConfig,
  MacroAutoMode,
  MidiConfig,
  MidiLogEntry,
  MusicalArcStage,
  PhaseMode,
  PlaybackMode,
  RhythmPattern,
  StepDivision,
  SwitchMode,
  TrackId,
  ZoneBank,
  ZoneLetter,
} from './types/rhythm';
import {
  createPatternFromParams,
  evaluateSinglePatternCycle,
  generateAllPatterns,
} from './math/rhythmGenerator';
import { buildAdjacentChain } from './math/genreClusters';
import {
  ARC_STAGE_META,
  ARC_STAGE_ORDER,
  findBestNonCollidingAccentPhase,
  FORM_TEMPLATE_BY_ID,
  pickMusicalAdjacentNeighbor,
  unrollFormTemplate,
  ZONE_COLORS,
} from './math/formTemplates';
import { analyzeMacroCycle } from './math/parentCycle';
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

function createInitialBank(): ZoneBank {
  const patA = createPatternFromParams(
    { period: 4, phase: 0 },
    { period: 2, phase: 1 },
    { period: 1, phase: 0 },
    { enabled: true, period: 5, phase: 2 }
  );
  const patB = createPatternFromParams(
    { period: 3, phase: 0 },
    { period: 4, phase: 2 },
    { period: 2, phase: 0 },
    { enabled: true, period: 5, phase: 1 }
  );
  const patC = createPatternFromParams(
    { period: 5, phase: 0 },
    { period: 3, phase: 1 },
    { period: 2, phase: 1 },
    { enabled: true, period: 7, phase: 3 }
  );
  const patD = createPatternFromParams(
    { period: 4, phase: 0 },
    { period: 5, phase: 2 },
    { period: 3, phase: 0 },
    { enabled: true, period: 3, phase: 1 }
  );

  return {
    A: { letter: 'A', color: ZONE_COLORS.A, length: 8, anchor: patA, live: patA },
    B: { letter: 'B', color: ZONE_COLORS.B, length: 8, anchor: patB, live: patB },
    C: { letter: 'C', color: ZONE_COLORS.C, length: 6, anchor: patC, live: patC },
    D: { letter: 'D', color: ZONE_COLORS.D, length: 6, anchor: patD, live: patD },
  };
}

export const App: React.FC = () => {
  // --- Enumeration Controls (N=7 default covers full Indian Tala & Rite of Spring) ---
  const [maxN, setMaxN] = useState<number>(7);
  const [includeRest, setIncludeRest] = useState<boolean>(true);
  const [dedupePermutations, setDedupePermutations] = useState<boolean>(false);
  const [phaseMode, setPhaseMode] = useState<PhaseMode>('backbeat');
  const [showGenreClusters, setShowGenreClusters] = useState<boolean>(true);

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

  // --- Active Pattern & Child Turntables (+3 / −A / ★Accent / −B) ---
  const [activePattern, setActivePattern] = useState<RhythmPattern>(() =>
    createPatternFromParams(
      { period: 4, phase: 0 },
      { period: 3, phase: 1 },
      { period: 2, phase: 0 },
      { enabled: true, period: 7, phase: 2 }
    )
  );
  const [inhibitAStrength, setInhibitAStrength] = useState<number>(100);
  const [inhibitB, setInhibitB] = useState<LiveInhibitConfig>({
    enabled: false,
    period: 16,
    phase: 15,
    strength: 100,
  });
  const [accentConfig, setAccentConfig] = useState<AccentConfig>({
    enabled: true,
    period: 3,
    phase: 0,
    strength: 70,
    autoAvoidRest: true,
  });
  const [trackMutes, setTrackMutes] = useState<Record<TrackId, boolean>>({
    kick: false,
    snare: false,
    hat: false,
  });

  // --- Genre Selection & Single-Genre Auto-Play ---
  const [selectedGenre, setSelectedGenre] = useState<GenreId | null>(null);
  const [autoPlayGenre, setAutoPlayGenre] = useState<boolean>(false);

  // --- Parent Meta-Turntable: Form Templates + Musical Arc + Repeat Lock (4 repeats default) ---
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('single');
  const [formTemplateId, setFormTemplateId] = useState<FormTemplateId>('abcba');
  const [zoneBank, setZoneBank] = useState<ZoneBank>(() => createInitialBank());
  const [switchMode, setSwitchMode] = useState<SwitchMode>('free-run');
  const [macroAutoMode, setMacroAutoMode] = useState<MacroAutoMode>('musical-arc');
  const [repeatsPerStage, setRepeatsPerStage] = useState<number>(4);
  const [repeatProgress, setRepeatProgress] = useState<number>(0);
  const [arcStage, setArcStage] = useState<MusicalArcStage>('establish');
  const [arcDynamicsSync, setArcDynamicsSync] = useState<boolean>(true);
  const [mapPickTarget, setMapPickTarget] = useState<ZoneLetter | null>(null);
  const [isSequentialPick, setIsSequentialPick] = useState<boolean>(false);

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
    baseVelocity: 110,
    gateMs: 60,
    clockEnabled: false,
  });

  // Effective dynamics when Musical Arc dynamics sync is active in Macro mode
  const effectiveInhibitStrength = useMemo(() => {
    if (playbackMode !== 'macro' || !arcDynamicsSync || macroAutoMode !== 'musical-arc') {
      return inhibitAStrength;
    }
    const delta = ARC_STAGE_META[arcStage].inhibitDelta;
    return Math.max(0, Math.min(100, inhibitAStrength + delta));
  }, [playbackMode, arcDynamicsSync, macroAutoMode, arcStage, inhibitAStrength]);

  const effectiveAccentConfig = useMemo<AccentConfig>(() => {
    const base = accentConfig;
    let phase = base.phase;
    if (base.enabled && base.autoAvoidRest) {
      phase = findBestNonCollidingAccentPhase(
        base.period,
        base.phase,
        activePattern.inhibitA
      ).phase;
    }
    let strength = base.strength;
    if (playbackMode === 'macro' && arcDynamicsSync && macroAutoMode === 'musical-arc') {
      strength = Math.max(15, Math.min(100, base.strength + ARC_STAGE_META[arcStage].accentBoost));
    }
    return { ...base, phase, strength };
  }, [accentConfig, activePattern.inhibitA, playbackMode, arcDynamicsSync, macroAutoMode, arcStage]);

  // --- Unrolled Parent Form Slots & Evaluated Sequences ---
  const unrolledSlots = useMemo(
    () => unrollFormTemplate(formTemplateId, zoneBank),
    [formTemplateId, zoneBank]
  );

  const singleSteps = useMemo(
    () =>
      evaluateSinglePatternCycle(
        activePattern,
        inhibitAStrength,
        inhibitB,
        128,
        effectiveAccentConfig
      ),
    [activePattern, inhibitAStrength, inhibitB, effectiveAccentConfig]
  );

  const macroAnalysis = useMemo(
    () =>
      analyzeMacroCycle(
        unrolledSlots,
        switchMode,
        effectiveInhibitStrength,
        inhibitB,
        effectiveAccentConfig,
        256
      ),
    [unrolledSlots, switchMode, effectiveInhibitStrength, inhibitB, effectiveAccentConfig]
  );

  const activeSequenceSteps =
    playbackMode === 'macro' ? macroAnalysis.steps : singleSteps;

  const currentStepSafe =
    activeSequenceSteps[currentStepIndex % Math.max(1, activeSequenceSteps.length)];

  const activeZoneLetter = (currentStepSafe?.zoneId as ZoneLetter | undefined) ?? 'A';

  const displayedPattern = useMemo(() => {
    if (playbackMode === 'single') return activePattern;
    return zoneBank[activeZoneLetter]?.live ?? activePattern;
  }, [playbackMode, activePattern, zoneBank, activeZoneLetter]);

  // --- Musical Arc / Gentle Drift Evolution (1 slot mutated at a time around its anchor!) ---
  const driftCursorRef = useRef(0);
  const allPatternsRef = useRef(allPatterns);
  allPatternsRef.current = allPatterns;

  const applyStageToBank = useCallback(
    (stage: MusicalArcStage, templateId: FormTemplateId) => {
      const letters = FORM_TEMPLATE_BY_ID[templateId].requiredLetters;
      const pool = allPatternsRef.current;

      setZoneBank((prev) => {
        if (stage === 'establish') {
          // Cleanly resolve back to the user's anchor points
          const next: ZoneBank = { ...prev };
          for (const l of letters) {
            next[l] = { ...prev[l], live: prev[l].anchor };
          }
          return next;
        }

        // Mutate ONE non-home slot (or rotate carefully) so 2/3 of the motif stays stable!
        const nonHome = letters.filter((l) => l !== 'A');
        let targetLetter: ZoneLetter = nonHome[0] ?? 'A';
        if (stage === 'tension') {
          targetLetter = nonHome[nonHome.length - 1] ?? 'B';
        } else if (stage === 'climax') {
          targetLetter = nonHome[0] ?? 'B';
        } else if (stage === 'break') {
          // For Break/Ma, thin out the turnaround or home subtly
          targetLetter = nonHome.length >= 2 ? nonHome[1] : 'A';
        }

        const slot = prev[targetLetter];
        const neighbor = pickMusicalAdjacentNeighbor(
          slot.anchor,
          slot.live,
          pool,
          stage,
          0.22
        );
        return {
          ...prev,
          [targetLetter]: { ...slot, live: neighbor },
        };
      });
    },
    []
  );

  const applyGentleDriftToBank = useCallback((templateId: FormTemplateId) => {
    const letters = FORM_TEMPLATE_BY_ID[templateId].requiredLetters;
    const targetLetter = letters[driftCursorRef.current % letters.length];
    driftCursorRef.current += 1;
    const pool = allPatternsRef.current;

    setZoneBank((prev) => {
      const slot = prev[targetLetter];
      const nextStage: MusicalArcStage =
        driftCursorRef.current % 3 === 0 ? 'climax' : driftCursorRef.current % 3 === 1 ? 'tension' : 'break';
      const neighbor = pickMusicalAdjacentNeighbor(
        slot.anchor,
        slot.live,
        pool,
        nextStage,
        0.18
      );
      return {
        ...prev,
        [targetLetter]: { ...slot, live: neighbor },
      };
    });
  }, []);

  const advanceMusicalArc = useCallback(
    (mode: MacroAutoMode, currentStage: MusicalArcStage, templateId: FormTemplateId) => {
      if (mode === 'off') return;
      if (mode === 'gentle-drift') {
        applyGentleDriftToBank(templateId);
        return;
      }
      const nextIdx = (ARC_STAGE_ORDER.indexOf(currentStage) + 1) % ARC_STAGE_ORDER.length;
      const nextStage = ARC_STAGE_ORDER[nextIdx];
      setArcStage(nextStage);
      applyStageToBank(nextStage, templateId);
    },
    [applyGentleDriftToBank, applyStageToBank]
  );

  // --- Audio & MIDI Singletons ---
  const synthRef = useRef<PercussionSynthEngine | null>(null);
  const midiRef = useRef<WebMidiEngine | null>(null);
  const schedulerRef = useRef<RhythmScheduler | null>(null);

  if (!synthRef.current) synthRef.current = new PercussionSynthEngine();
  if (!midiRef.current) midiRef.current = new WebMidiEngine();

  const repeatCounterRef = useRef(0);
  const prevVisualStepRef = useRef(-1);

  const liveStateRef = useRef({
    steps: activeSequenceSteps,
    bpm,
    division,
    trackMutes,
    midiConfig,
    playbackMode,
    macroAutoMode,
    repeatsPerStage,
    arcStage,
    formTemplateId,
    totalZoneLength: macroAnalysis.totalZoneLength,
  });
  liveStateRef.current = {
    steps: activeSequenceSteps,
    bpm,
    division,
    trackMutes,
    midiConfig,
    playbackMode,
    macroAutoMode,
    repeatsPerStage,
    arcStage,
    formTemplateId,
    totalZoneLength: macroAnalysis.totalZoneLength,
  };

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

        // Strict downbeat boundary counting (e.g. 4 full repeats of the Form Template before moving!)
        const s = liveStateRef.current;
        const prev = prevVisualStepRef.current;
        prevVisualStepRef.current = stepIdx;

        if (
          s.playbackMode === 'macro' &&
          s.macroAutoMode !== 'off' &&
          prev >= 0 &&
          stepIdx !== prev &&
          stepIdx % Math.max(1, s.totalZoneLength) === 0
        ) {
          repeatCounterRef.current += 1;
          if (repeatCounterRef.current >= s.repeatsPerStage) {
            repeatCounterRef.current = 0;
            setRepeatProgress(0);
            advanceMusicalArc(s.macroAutoMode, s.arcStage, s.formTemplateId);
          } else {
            setRepeatProgress(repeatCounterRef.current);
          }
        }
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
  }, [advanceMusicalArc]);

  useEffect(() => {
    synthRef.current?.setEnabled(synthEnabled);
  }, [synthEnabled]);

  // Single-genre Auto-Play timer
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
    const intervalMs = Math.max(1800, Math.round((60 / bpm) * 4 * 1000));
    const timer = window.setInterval(advance, intervalMs);
    return () => window.clearInterval(timer);
  }, [autoPlayGenre, selectedGenre, allPatterns, bpm]);

  // --- Handlers ---
  const ensurePlaying = useCallback(() => {
    if (schedulerRef.current && !schedulerRef.current.getIsPlaying()) {
      schedulerRef.current.start(0);
      setIsPlaying(true);
    }
  }, []);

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

  const handleSelectPattern = useCallback(
    (pattern: RhythmPattern) => {
      setAutoPlayGenre(false);
      setActivePattern(pattern);
      setPlaybackMode('single');
      ensurePlaying();
    },
    [ensurePlaying]
  );

  const handlePickPatternForLetter = useCallback(
    (letter: ZoneLetter, pattern: RhythmPattern) => {
      setZoneBank((prev) => ({
        ...prev,
        [letter]: { ...prev[letter], anchor: pattern, live: pattern },
      }));
      setActivePattern(pattern);

      if (isSequentialPick) {
        const req = FORM_TEMPLATE_BY_ID[formTemplateId].requiredLetters;
        const idx = req.indexOf(letter);
        if (idx >= 0 && idx + 1 < req.length) {
          setMapPickTarget(req[idx + 1]);
        } else {
          // Finished picking all required anchors!
          setMapPickTarget(null);
          setIsSequentialPick(false);
          setArcStage('establish');
          repeatCounterRef.current = 0;
          setRepeatProgress(0);
          setPlaybackMode('macro');
          ensurePlaying();
        }
      } else {
        setMapPickTarget(null);
        setPlaybackMode('macro');
        ensurePlaying();
      }
    },
    [isSequentialPick, formTemplateId, ensurePlaying]
  );

  const handleStartPickSequence = useCallback(() => {
    const req = FORM_TEMPLATE_BY_ID[formTemplateId].requiredLetters;
    setIsSequentialPick(true);
    setMapPickTarget(req[0]);
  }, [formTemplateId]);

  const handleAutoPickMusicalAnchors = useCallback(() => {
    if (allPatterns.length === 0) return;
    const pickFromGenre = (gid: GenreId): RhythmPattern => {
      const m = allPatterns.filter((p) => p.genres.includes(gid));
      const src = m.length > 0 ? m : allPatterns;
      return src[Math.floor(Math.random() * src.length)];
    };

    const startGenres: GenreId[] = [
      'techno-house',
      'funk',
      'flamenco',
      'latin',
      'indian',
      'hiphop',
    ];
    const seed = startGenres[Math.floor(Math.random() * startGenres.length)];
    const chain = buildAdjacentChain(seed, 4);
    const [pA, pB, pC, pD] = chain.map(pickFromGenre);

    setZoneBank((prev) => ({
      A: { ...prev.A, anchor: pA, live: pA },
      B: { ...prev.B, anchor: pB, live: pB },
      C: { ...prev.C, anchor: pC, live: pC },
      D: { ...prev.D, anchor: pD, live: pD },
    }));
    setArcStage('establish');
    repeatCounterRef.current = 0;
    setRepeatProgress(0);
    setPlaybackMode('macro');
    ensurePlaying();
  }, [allPatterns, ensurePlaying]);

  const handleStartAdjacentFromGenre = useCallback(
    (startGenre: GenreId) => {
      setAutoPlayGenre(false);
      const chain = buildAdjacentChain(startGenre, 4);
      const pickOne = (gid: GenreId): RhythmPattern => {
        const m = allPatterns.filter((p) => p.genres.includes(gid));
        const src = m.length > 0 ? m : allPatterns;
        return src[Math.floor(Math.random() * src.length)];
      };
      const [pA, pB, pC, pD] = chain.map(pickOne);
      setZoneBank((prev) => ({
        A: { ...prev.A, anchor: pA, live: pA },
        B: { ...prev.B, anchor: pB, live: pB },
        C: { ...prev.C, anchor: pC, live: pC },
        D: { ...prev.D, anchor: pD, live: pD },
      }));
      setArcStage('establish');
      repeatCounterRef.current = 0;
      setRepeatProgress(0);
      setMacroAutoMode('musical-arc');
      setPlaybackMode('macro');
      setSelectedGenre(null);
      ensurePlaying();
    },
    [allPatterns, ensurePlaying]
  );

  const handleAssignGenreToLetterIndex = useCallback(
    (idx: number, genreId: GenreId) => {
      const letters: ZoneLetter[] = ['A', 'B', 'C', 'D'];
      const letter = letters[idx] ?? 'A';
      const matching = allPatterns.filter((p) => p.genres.includes(genreId));
      const pat =
        matching.length > 0
          ? matching[Math.floor(Math.random() * matching.length)]
          : activePattern;
      setZoneBank((prev) => ({
        ...prev,
        [letter]: { ...prev[letter], anchor: pat, live: pat },
      }));
      setPlaybackMode('macro');
    },
    [allPatterns, activePattern]
  );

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
        ? `InhibitCycle_${formTemplateId.toUpperCase()}_${switchMode}_LCM${macroAnalysis.macroLcm}`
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
        ? `inhibit-${formTemplateId}-${switchMode}-${macroAnalysis.macroLcm}st-${bpm}bpm.mid`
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

          <a
            className="btn-stereo-link"
            href="./stereo/"
            title="ステレオ版 Convergence Turn Matrix (L×R 12×12 LCMマトリクス) を開く"
          >
            <span>STEREO ↗</span>
          </a>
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
                {[3, 4, 5, 6, 7].map((n) => (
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
            formTemplateId={formTemplateId}
            zoneBank={zoneBank}
            playbackMode={playbackMode}
            activeZoneLetter={activeZoneLetter}
            mapPickTarget={mapPickTarget}
            showGenreClusters={showGenreClusters}
            onSelectPattern={handleSelectPattern}
            onPickPatternForLetter={handlePickPatternForLetter}
          />

          <GenreClusterPanel
            patterns={allPatterns}
            maxN={maxN}
            selectedGenre={selectedGenre}
            autoPlayGenre={autoPlayGenre}
            onSelectGenre={(gid) => {
              setSelectedGenre(gid);
              if (!gid) setAutoPlayGenre(false);
            }}
            onAutoUpgradeN={(neededN) => setMaxN((prev) => Math.max(prev, neededN))}
            onToggleAutoPlay={() => setAutoPlayGenre((v) => !v)}
            onStartAdjacentAutoChain={handleStartAdjacentFromGenre}
            onAssignGenreToZone={handleAssignGenreToLetterIndex}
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
            <TurntableVisualizer
              pattern={displayedPattern}
              inhibitAStrength={effectiveInhibitStrength}
              inhibitB={inhibitB}
              accent={effectiveAccentConfig}
              currentStep={liveStep ?? activeSequenceSteps[0] ?? null}
              isPlaying={isPlaying}
            />

            {rightTab === 'turntable' ? (
              <>
                <ParentTurntablePanel
                  playbackMode={playbackMode}
                  onChangePlaybackMode={setPlaybackMode}
                  formTemplateId={formTemplateId}
                  onChangeFormTemplate={(id) => {
                    setFormTemplateId(id);
                    repeatCounterRef.current = 0;
                    setRepeatProgress(0);
                    setPlaybackMode('macro');
                  }}
                  zoneBank={zoneBank}
                  unrolledSlots={unrolledSlots}
                  switchMode={switchMode}
                  onChangeSwitchMode={setSwitchMode}
                  macroAutoMode={macroAutoMode}
                  onChangeMacroAutoMode={(mode) => {
                    setMacroAutoMode(mode);
                    repeatCounterRef.current = 0;
                    setRepeatProgress(0);
                  }}
                  repeatsPerStage={repeatsPerStage}
                  onChangeRepeatsPerStage={(n) => {
                    setRepeatsPerStage(n);
                    repeatCounterRef.current = 0;
                    setRepeatProgress(0);
                  }}
                  repeatProgress={repeatProgress}
                  arcStage={arcStage}
                  onSelectArcStage={(stage) => {
                    setArcStage(stage);
                    repeatCounterRef.current = 0;
                    setRepeatProgress(0);
                    applyStageToBank(stage, formTemplateId);
                    setPlaybackMode('macro');
                  }}
                  arcDynamicsSync={arcDynamicsSync}
                  onToggleArcDynamicsSync={setArcDynamicsSync}
                  macroAnalysis={macroAnalysis}
                  currentStepIndex={currentStepIndex}
                  mapPickTarget={mapPickTarget}
                  onStartPickSequence={handleStartPickSequence}
                  onPickSingleLetter={(letter) => {
                    setIsSequentialPick(false);
                    setMapPickTarget(letter);
                  }}
                  onAutoPickMusicalAnchors={handleAutoPickMusicalAnchors}
                  onUpdateSlotLength={(letter, length) =>
                    setZoneBank((prev) => ({
                      ...prev,
                      [letter]: { ...prev[letter], length },
                    }))
                  }
                  onAssignActiveToLetter={(letter) => {
                    setZoneBank((prev) => ({
                      ...prev,
                      [letter]: {
                        ...prev[letter],
                        anchor: activePattern,
                        live: activePattern,
                      },
                    }));
                    setPlaybackMode('macro');
                  }}
                  onSwapLetterAdjacent={(letter) => {
                    setZoneBank((prev) => {
                      const slot = prev[letter];
                      const nextPat = pickMusicalAdjacentNeighbor(
                        slot.anchor,
                        slot.live,
                        allPatterns,
                        arcStage === 'establish' ? 'tension' : arcStage,
                        0.22
                      );
                      return {
                        ...prev,
                        [letter]: { ...slot, live: nextPat },
                      };
                    });
                    setPlaybackMode('macro');
                  }}
                  onResetAllToAnchors={() => {
                    setArcStage('establish');
                    repeatCounterRef.current = 0;
                    setRepeatProgress(0);
                    applyStageToBank('establish', formTemplateId);
                  }}
                  onAdvanceStageNow={() => {
                    repeatCounterRef.current = 0;
                    setRepeatProgress(0);
                    advanceMusicalArc(
                      macroAutoMode === 'off' ? 'musical-arc' : macroAutoMode,
                      arcStage,
                      formTemplateId
                    );
                    setPlaybackMode('macro');
                  }}
                />

                <ChildTurntableControls
                  pattern={activePattern}
                  inhibitAStrength={inhibitAStrength}
                  inhibitB={inhibitB}
                  accent={effectiveAccentConfig}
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
                  onChangeAccent={(patch) =>
                    setAccentConfig((prev) => ({ ...prev, ...patch }))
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
        showAccent={effectiveAccentConfig.enabled}
        truncated={playbackMode === 'macro' && macroAnalysis.truncatedForDisplay}
        totalMacroLcm={macroAnalysis.macroLcm}
        onJumpToStep={handleJumpToStep}
      />
    </div>
  );
};

export default App;
