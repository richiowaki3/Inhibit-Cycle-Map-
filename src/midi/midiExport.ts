import type { EvaluatedStep, MidiConfig, StepDivision, TrackId } from '../types/rhythm';

const TPQN = 480;

function writeUint32BE(val: number): number[] {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

function writeUint16BE(val: number): number[] {
  return [(val >>> 8) & 0xff, val & 0xff];
}

function writeVLQ(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes: number[] = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

function asciiBytes(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    out.push(str.charCodeAt(i) & 0x7f);
  }
  return out;
}

export function getStepTicks(division: StepDivision): number {
  switch (division) {
    case '16th':
      return TPQN / 4; // 120 ticks
    case '8th':
      return TPQN / 2; // 240 ticks
    case 'triplet':
      return TPQN / 3; // 160 ticks
  }
}

interface RawMidiEvent {
  tick: number;
  order: number; // ensure Note Off sorts before Note On at identical tick
  bytes: number[];
}

export interface MidiExportOptions {
  steps: EvaluatedStep[];
  repeats: number;
  bpm: number;
  division: StepDivision;
  midiConfig: MidiConfig;
  trackName: string;
}

/**
 * Pure TypeScript Standard MIDI File (SMF Type 0) binary encoder.
 * Encodes all active drum triggers with exact ghost-note velocities and tempo metadata.
 */
export function buildStandardMidiFile(options: MidiExportOptions): Uint8Array {
  const { steps, repeats, bpm, division, midiConfig, trackName } = options;
  const stepTicks = getStepTicks(division);
  const gateTicks = Math.max(12, Math.round(stepTicks * 0.55));
  const channel = Math.max(0, Math.min(15, Math.round(midiConfig.channel) - 1));
  const safeRepeats = Math.max(1, Math.min(32, Math.round(repeats)));

  const events: RawMidiEvent[] = [];

  // Track Name Meta Event (tick 0)
  const nameBytes = asciiBytes(trackName.slice(0, 64));
  events.push({
    tick: 0,
    order: 0,
    bytes: [0xff, 0x03, ...writeVLQ(nameBytes.length), ...nameBytes],
  });

  // Set Tempo Meta Event (microseconds per quarter note)
  const usPerQuarter = Math.max(100000, Math.round(60_000_000 / Math.max(30, bpm)));
  events.push({
    tick: 0,
    order: 1,
    bytes: [
      0xff,
      0x51,
      0x03,
      (usPerQuarter >>> 16) & 0xff,
      (usPerQuarter >>> 8) & 0xff,
      usPerQuarter & 0xff,
    ],
  });

  const tracks: TrackId[] = ['kick', 'snare', 'hat'];
  let totalStepCursor = 0;

  for (let rep = 0; rep < safeRepeats; rep++) {
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const tickOn = totalStepCursor * stepTicks;
      const tickOff = tickOn + gateTicks;

      for (const tid of tracks) {
        const ts = st.tracks[tid];
        if (ts.status === 'accent' || ts.status === 'hit' || ts.status === 'ghost') {
          const note = Math.max(0, Math.min(127, Math.round(midiConfig.notes[tid])));
          const velBoost = ts.status === 'accent' ? 1.15 : 1.0;
          const vel = Math.max(
            1,
            Math.min(127, Math.round(midiConfig.baseVelocity * ts.velocity * velBoost))
          );
          events.push({
            tick: tickOn,
            order: 2,
            bytes: [0x90 | channel, note, vel],
          });
          events.push({
            tick: tickOff,
            order: 1,
            bytes: [0x80 | channel, note, 0],
          });
        }
      }

      if (midiConfig.inhibitNoteEnabled && (st.inhibitAHit || st.inhibitBHit)) {
        const inhNote = Math.max(0, Math.min(127, Math.round(midiConfig.inhibitNote)));
        events.push({
          tick: tickOn,
          order: 2,
          bytes: [0x90 | channel, inhNote, Math.max(1, Math.round(midiConfig.baseVelocity * 0.7))],
        });
        events.push({
          tick: tickOff,
          order: 1,
          bytes: [0x80 | channel, inhNote, 0],
        });
      }

      totalStepCursor++;
    }
  }

  // Sort by tick, then Note Off before Note On
  events.sort((a, b) => (a.tick !== b.tick ? a.tick - b.tick : a.order - b.order));

  const trackData: number[] = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    trackData.push(...writeVLQ(delta), ...ev.bytes);
  }

  // End of Track Meta Event
  const endTick = Math.max(prevTick, totalStepCursor * stepTicks);
  trackData.push(...writeVLQ(Math.max(0, endTick - prevTick)), 0xff, 0x2f, 0x00);

  // Header Chunk: MThd + length 6 + format 0 + 1 track + TPQN
  const header = [
    ...asciiBytes('MThd'),
    ...writeUint32BE(6),
    ...writeUint16BE(0),
    ...writeUint16BE(1),
    ...writeUint16BE(TPQN),
  ];

  // Track Chunk: MTrk + byteLength + trackData
  const trackChunk = [
    ...asciiBytes('MTrk'),
    ...writeUint32BE(trackData.length),
    ...trackData,
  ];

  return new Uint8Array([...header, ...trackChunk]);
}

export function downloadMidiFile(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.mid') ? filename : `${filename}.mid`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
