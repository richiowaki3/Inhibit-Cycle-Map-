import type { EvaluatedStep, MidiConfig, StepDivision, TrackId } from '../types/rhythm';
import type { PercussionSynthEngine } from './synthEngine';
import type { WebMidiEngine } from '../midi/webMidiEngine';

export interface SchedulerCallbacks {
  getStepData: (stepIndex: number) => {
    step: EvaluatedStep;
    totalSteps: number;
    bpm: number;
    division: StepDivision;
    trackMutes: Record<TrackId, boolean>;
    midiConfig: MidiConfig;
  };
  onVisualStep: (stepIndex: number, step: EvaluatedStep) => void;
  onMidiPulse: () => void;
}

function getStepDurationSeconds(bpm: number, division: StepDivision): number {
  const quarterSec = 60 / Math.max(30, Math.min(300, bpm));
  switch (division) {
    case '16th':
      return quarterSec / 4;
    case '8th':
      return quarterSec / 2;
    case 'triplet':
      return quarterSec / 3;
  }
}

function getPulsesPerStep(division: StepDivision): number {
  switch (division) {
    case '16th':
      return 6; // 24 PPQN / 4
    case '8th':
      return 12; // 24 PPQN / 2
    case 'triplet':
      return 8; // 24 PPQN / 3
  }
}

/**
 * Lookahead Web Audio + Web MIDI Scheduler (25ms tick, 100ms lookahead window).
 * Ensures rock-solid audio timing and hardware-timestamped MIDI output.
 */
export class RhythmScheduler {
  private synth: PercussionSynthEngine;
  private midi: WebMidiEngine;
  private callbacks: SchedulerCallbacks;

  private isPlaying = false;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStepIndex = 0;
  private visualTimers: number[] = [];

  private readonly lookaheadMs = 25;
  private readonly scheduleAheadSec = 0.1;

  constructor(
    synth: PercussionSynthEngine,
    midi: WebMidiEngine,
    callbacks: SchedulerCallbacks
  ) {
    this.synth = synth;
    this.midi = midi;
    this.callbacks = callbacks;
  }

  public start(startStep = 0): void {
    if (this.isPlaying) return;
    const ctx = this.synth.ensureContext();
    this.isPlaying = true;
    this.currentStepIndex = Math.max(0, startStep);
    this.nextStepTime = ctx.currentTime + 0.04;

    const { midiConfig } = this.callbacks.getStepData(this.currentStepIndex);
    this.midi.sendClockStart(midiConfig);

    this.timerId = window.setInterval(() => this.tick(), this.lookaheadMs);
    this.tick();
  }

  public stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    for (const id of this.visualTimers) {
      window.clearTimeout(id);
    }
    this.visualTimers = [];

    const { midiConfig } = this.callbacks.getStepData(this.currentStepIndex);
    this.midi.sendClockStop(midiConfig);
    this.midi.panic(midiConfig);
  }

  public jumpToStep(stepIndex: number): void {
    this.currentStepIndex = Math.max(0, Math.round(stepIndex));
    if (!this.isPlaying) {
      const { step } = this.callbacks.getStepData(this.currentStepIndex);
      this.callbacks.onVisualStep(this.currentStepIndex, step);
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private tick(): void {
    if (!this.isPlaying) return;
    const now = this.synth.getCurrentTime();

    while (this.nextStepTime < now + this.scheduleAheadSec) {
      this.scheduleCurrentStep(this.nextStepTime, now);
    }
  }

  private scheduleCurrentStep(audioTime: number, audioNow: number): void {
    const data = this.callbacks.getStepData(this.currentStepIndex);
    const { step, totalSteps, bpm, division, trackMutes, midiConfig } = data;
    const safeTotal = Math.max(1, totalSteps);
    const stepIdx = ((this.currentStepIndex % safeTotal) + safeTotal) % safeTotal;

    const stepDurationSec = getStepDurationSeconds(bpm, division);
    const delayMs = Math.max(0, (audioTime - audioNow) * 1000);

    // 1. Schedule Web Audio Percussion Synth + Web MIDI Notes
    const tracks: TrackId[] = ['kick', 'snare', 'hat'];
    let sentAnyMidi = false;

    for (const tid of tracks) {
      if (trackMutes[tid]) continue;
      const tr = step.tracks[tid];
      if (tr.status === 'accent' || tr.status === 'hit' || tr.status === 'ghost') {
        const isAcc = tr.status === 'accent';
        this.synth.trigger(tid, audioTime, tr.velocity, isAcc);
        const midiVelNorm = isAcc ? Math.min(1.15, tr.velocity * 1.14) : tr.velocity;
        const sent = this.midi.sendNote(
          midiConfig,
          midiConfig.notes[tid],
          midiVelNorm,
          delayMs,
          isAcc ? `${tid.toUpperCase()}★` : tid.toUpperCase()
        );
        if (sent) sentAnyMidi = true;
      }
    }

    if (midiConfig.inhibitNoteEnabled && (step.inhibitAHit || step.inhibitBHit)) {
      const sent = this.midi.sendNote(
        midiConfig,
        midiConfig.inhibitNote,
        0.75,
        delayMs,
        'INHIB'
      );
      if (sent) sentAnyMidi = true;
    }

    // 2. Schedule 24 PPQN MIDI Clock Pulses
    if (midiConfig.enabled && midiConfig.clockEnabled) {
      this.midi.scheduleStepClocks(
        midiConfig,
        stepDurationSec * 1000,
        delayMs,
        getPulsesPerStep(division)
      );
    }

    // 3. Schedule UI visual update synced to exact audio time
    const tid = window.setTimeout(() => {
      this.visualTimers = this.visualTimers.filter((id) => id !== tid);
      if (!this.isPlaying) return;
      this.callbacks.onVisualStep(stepIdx, step);
      if (sentAnyMidi) this.callbacks.onMidiPulse();
    }, delayMs);
    this.visualTimers.push(tid);

    // Advance cursor
    this.nextStepTime += stepDurationSec;
    this.currentStepIndex = (stepIdx + 1) % safeTotal;
  }
}
