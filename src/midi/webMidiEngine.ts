import type { MidiConfig, MidiLogEntry, TrackId } from '../types/rhythm';

export interface MidiOutputPortInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface MidiNotePreset {
  id: string;
  name: string;
  channel: number;
  notes: Record<TrackId, number>;
  inhibitNote: number;
}

export const MIDI_NOTE_PRESETS: MidiNotePreset[] = [
  {
    id: 'gm-drums',
    name: 'GM Standard Drums (Ch 10)',
    channel: 10,
    notes: { kick: 36, snare: 38, hat: 42 },
    inhibitNote: 37,
  },
  {
    id: 'roland-p6',
    name: 'Roland P-6 / AIRA Compact (Ch 10)',
    channel: 10,
    notes: { kick: 60, snare: 62, hat: 64 },
    inhibitNote: 65,
  },
  {
    id: 'elektron-tr',
    name: 'TR / Elektron Standard (Ch 10)',
    channel: 10,
    notes: { kick: 36, snare: 40, hat: 42 },
    inhibitNote: 39,
  },
  {
    id: 'melodic-synth',
    name: 'Melodic Triads (Ch 1: C3/G3/D4)',
    channel: 1,
    notes: { kick: 48, snare: 55, hat: 62 },
    inhibitNote: 51,
  },
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNoteToName(note: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(note)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[clamped % 12]}${octave}`;
}

export type MidiStatus = 'unsupported' | 'idle' | 'ready' | 'denied';

/**
 * Real-time Web MIDI API Output Engine with hardware-accurate timestamps,
 * MIDI Clock Sync (24 PPQN), hot-plug port detection, and activity logging.
 */
export class WebMidiEngine {
  private access: MIDIAccess | null = null;
  private status: MidiStatus = 'idle';
  private logCounter = 0;
  private onPortsChange?: (ports: MidiOutputPortInfo[]) => void;
  private onLog?: (entry: MidiLogEntry) => void;

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  public getStatus(): MidiStatus {
    if (!this.isSupported()) return 'unsupported';
    return this.status;
  }

  public setCallbacks(callbacks: {
    onPortsChange?: (ports: MidiOutputPortInfo[]) => void;
    onLog?: (entry: MidiLogEntry) => void;
  }): void {
    this.onPortsChange = callbacks.onPortsChange;
    this.onLog = callbacks.onLog;
  }

  public async connect(): Promise<{ status: MidiStatus; ports: MidiOutputPortInfo[] }> {
    if (!this.isSupported()) {
      this.status = 'unsupported';
      return { status: 'unsupported', ports: [] };
    }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.status = 'ready';
      this.access.onstatechange = () => {
        const ports = this.getOutputs();
        this.onPortsChange?.(ports);
      };
      const ports = this.getOutputs();
      this.emitLog('system', `Web MIDI connected (${ports.length} output port${ports.length === 1 ? '' : 's'})`);
      this.onPortsChange?.(ports);
      return { status: 'ready', ports };
    } catch (err) {
      this.status = 'denied';
      this.emitLog('system', `Web MIDI access denied: ${String(err)}`);
      return { status: 'denied', ports: [] };
    }
  }

  public getOutputs(): MidiOutputPortInfo[] {
    if (!this.access) return [];
    const ports: MidiOutputPortInfo[] = [];
    this.access.outputs.forEach((output) => {
      ports.push({
        id: output.id,
        name: output.name || 'Unnamed MIDI Output',
        manufacturer: output.manufacturer || '',
        state: output.state,
      });
    });
    return ports;
  }

  private getOutputById(id: string | null): MIDIOutput | null {
    if (!this.access || !id) return null;
    return this.access.outputs.get(id) ?? null;
  }

  public sendNote(
    config: MidiConfig,
    note: number,
    velocityNorm: number,
    delayMs = 0,
    label?: string
  ): boolean {
    if (!config.enabled || velocityNorm <= 0.001) return false;
    const output = this.getOutputById(config.outputId);
    if (!output) return false;

    const ch = Math.max(0, Math.min(15, Math.round(config.channel) - 1));
    const clampedNote = Math.max(0, Math.min(127, Math.round(note)));
    const vel = Math.max(
      1,
      Math.min(127, Math.round(config.baseVelocity * Math.max(0, Math.min(1.25, velocityNorm))))
    );

    const now = performance.now();
    const tOn = now + Math.max(0, delayMs);
    const tOff = tOn + Math.max(15, config.gateMs);

    try {
      output.send([0x90 | ch, clampedNote, vel], tOn);
      output.send([0x80 | ch, clampedNote, 0], tOff);
      this.emitLog(
        'note',
        `${label ?? 'NOTE'} ${midiNoteToName(clampedNote)} (#${clampedNote}) vel:${vel} ch:${ch + 1}`,
        ch + 1,
        clampedNote,
        vel
      );
      return true;
    } catch {
      return false;
    }
  }

  public sendClockStart(config: MidiConfig): void {
    if (!config.enabled || !config.clockEnabled) return;
    const output = this.getOutputById(config.outputId);
    if (!output) return;
    try {
      output.send([0xfa]);
      this.emitLog('clock', 'MIDI Clock START (0xFA)');
    } catch {
      // ignore
    }
  }

  public sendClockStop(config: MidiConfig): void {
    if (!config.enabled || !config.clockEnabled) return;
    const output = this.getOutputById(config.outputId);
    if (!output) return;
    try {
      output.send([0xfc]);
      this.emitLog('clock', 'MIDI Clock STOP (0xFC)');
    } catch {
      // ignore
    }
  }

  /**
   * Schedules 24 PPQN MIDI clock pulses across one sequencer step.
   */
  public scheduleStepClocks(
    config: MidiConfig,
    stepDurationMs: number,
    delayMs: number,
    pulsesPerStep: number
  ): void {
    if (!config.enabled || !config.clockEnabled) return;
    const output = this.getOutputById(config.outputId);
    if (!output) return;
    const startTs = performance.now() + Math.max(0, delayMs);
    const interval = stepDurationMs / pulsesPerStep;
    try {
      for (let i = 0; i < pulsesPerStep; i++) {
        output.send([0xf8], startTs + i * interval);
      }
    } catch {
      // ignore
    }
  }

  public panic(config: MidiConfig): void {
    const output = this.getOutputById(config.outputId);
    if (!output) return;
    const ch = Math.max(0, Math.min(15, Math.round(config.channel) - 1));
    try {
      output.send([0xb0 | ch, 123, 0]);
      output.send([0xb0 | ch, 120, 0]);
      this.emitLog('system', `All Notes Off (Ch ${ch + 1})`);
    } catch {
      // ignore
    }
  }

  private emitLog(
    type: MidiLogEntry['type'],
    summary: string,
    channel?: number,
    note?: number,
    velocity?: number
  ): void {
    this.onLog?.({
      id: ++this.logCounter,
      timestamp: Date.now(),
      type,
      summary,
      channel,
      note,
      velocity,
    });
  }
}
