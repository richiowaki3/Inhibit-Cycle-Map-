import { describe, expect, it } from 'vitest';
import {
  createPatternFromParams,
  evaluateSinglePatternStep,
  gcdAll,
  generateAllPatterns,
  lcmAll,
} from '../rhythmGenerator';
import {
  buildAdjacentChain,
  GENRE_DEFINITIONS,
  getAdjacentGenres,
} from '../genreClusters';
import { analyzeMacroCycle } from '../parentCycle';
import { buildStandardMidiFile } from '../../midi/midiExport';
import type { MidiConfig, ParentZone } from '../../types/rhythm';

describe('rhythmGenerator — GCD=1 exact enumeration & inhibit logic', () => {
  it('enumerates exactly 55 unique GCD=1 patterns for N=4 without rest table', () => {
    const patterns = generateAllPatterns({
      maxN: 4,
      includeRest: false,
      dedupePermutations: false,
      phaseMode: 'zero',
    });
    // 4^3 = 64 minus 8 multiples of 2 and 1 multiple of 3 (3,3,3) = 55
    expect(patterns.length).toBe(55);
    for (const p of patterns) {
      expect(gcdAll([p.kick.period, p.snare.period, p.hat.period])).toBe(1);
      expect(p.features.x).toBeGreaterThanOrEqual(0);
      expect(p.features.x).toBeLessThanOrEqual(1);
      expect(p.features.y).toBeGreaterThanOrEqual(0);
      expect(p.features.y).toBeLessThanOrEqual(1);
    }
  });

  it('expands combinations with −A rest table and still enforces GCD=1', () => {
    const patterns = generateAllPatterns({
      maxN: 4,
      includeRest: true,
      dedupePermutations: false,
      phaseMode: 'backbeat',
    });
    expect(patterns.length).toBeGreaterThan(400);
    for (const p of patterns) {
      expect(
        gcdAll([p.kick.period, p.snare.period, p.hat.period, p.inhibitA.period])
      ).toBe(1);
    }
  });

  it('applies AND NOT inhibition at 0%, 60% ghost, and 100% mute', () => {
    const pat = createPatternFromParams(
      { period: 2, phase: 0 },
      { period: 4, phase: 0 },
      { period: 1, phase: 0 },
      { enabled: true, period: 2, phase: 0 }
    );
    // At step 0, Kick/Snare/Hat and −A all fire
    const pass = evaluateSinglePatternStep(pat, 0, 0);
    expect(pass.tracks.kick.status).toBe('hit');
    expect(pass.tracks.kick.velocity).toBe(1);

    const ghost = evaluateSinglePatternStep(pat, 0, 60);
    expect(ghost.tracks.kick.status).toBe('ghost');
    expect(ghost.tracks.kick.velocity).toBeCloseTo(0.4, 5);

    const muted = evaluateSinglePatternStep(pat, 0, 100);
    expect(muted.tracks.kick.status).toBe('muted');
    expect(muted.tracks.kick.velocity).toBe(0);
  });
});

describe('parentCycle — Hard Reset & Free-run exact Macro-LCM', () => {
  const patA = createPatternFromParams(
    { period: 4, phase: 0 },
    { period: 2, phase: 1 },
    { period: 1, phase: 0 },
    { enabled: false, period: 3, phase: 0 }
  );
  const patB = createPatternFromParams(
    { period: 3, phase: 0 },
    { period: 5, phase: 0 },
    { period: 2, phase: 0 },
    { enabled: false, period: 3, phase: 0 }
  );
  const zones: ParentZone[] = [
    {
      id: 'A',
      name: 'Zone A',
      length: 5,
      color: '#22d3ee',
      assignment: { type: 'pattern', pattern: patA, label: 'A' },
    },
    {
      id: 'B',
      name: 'Zone B',
      length: 4,
      color: '#f59e0b',
      assignment: { type: 'pattern', pattern: patB, label: 'B' },
    },
  ];

  it('computes Macro-LCM = totalZoneLength in Hard Reset mode', () => {
    const res = analyzeMacroCycle(zones, [patA, patB], patA, 'hard-reset', 100);
    expect(res.totalZoneLength).toBe(9);
    expect(res.macroRepeats).toBe(1);
    expect(res.macroLcm).toBe(9);
    // At step 5 (boundary into Zone B), needles must reset to 0
    expect(res.steps[5].angles.kick).toBe(0);
    expect(res.steps[5].angles.snare).toBe(0);
  });

  it('computes exact state-space Macro-LCM in Free-run mode', () => {
    const res = analyzeMacroCycle(zones, [patA, patB], patA, 'free-run', 100, undefined, 2000);
    expect(res.totalZoneLength).toBe(9);
    // Zone A (len 5): K shifts 5/4, Zone B (len 4): K shifts 4/3 -> sum = 31/12 -> order 12
    // S shifts 5/2 + 4/5 = 33/10 -> order 10
    // H shifts 5/1 + 4/2 = 7 -> order 1
    // lcm(12, 10, 1) = 60 macro repeats -> 540 steps
    expect(res.trackRepeats.kick).toBe(12);
    expect(res.trackRepeats.snare).toBe(10);
    expect(res.trackRepeats.hat).toBe(1);
    expect(res.macroRepeats).toBe(lcmAll([12, 10, 1]));
    expect(res.macroLcm).toBe(9 * 60);
    // At step 5 (boundary into Zone B), kick needle angle preserved: (5 % 4)/4 = 0.25
    expect(res.steps[5].angles.kick).toBeCloseTo(0.25, 5);
  });
});

describe('midiExport — Standard MIDI File binary format', () => {
  it('writes valid MThd and MTrk chunks with ghost note velocities', () => {
    const pat = createPatternFromParams(
      { period: 2, phase: 0 },
      { period: 3, phase: 1 },
      { period: 1, phase: 0 },
      { enabled: true, period: 3, phase: 0 }
    );
    const steps = Array.from({ length: 6 }, (_, i) =>
      evaluateSinglePatternStep(pat, i, 50)
    );
    const midiConfig: MidiConfig = {
      enabled: true,
      outputId: null,
      channel: 10,
      notes: { kick: 36, snare: 38, hat: 42 },
      inhibitNoteEnabled: false,
      inhibitNote: 37,
      baseVelocity: 100,
      gateMs: 60,
      clockEnabled: false,
    };
    const bytes = buildStandardMidiFile({
      steps,
      repeats: 2,
      bpm: 120,
      division: '16th',
      midiConfig,
      trackName: 'TestCycle',
    });

    // Header magic "MThd"
    expect(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])).toBe('MThd');
    // Track magic "MTrk" at offset 14
    expect(String.fromCharCode(bytes[14], bytes[15], bytes[16], bytes[17])).toBe('MTrk');
    // Track declared length matches remaining bytes
    const declaredLen =
      (bytes[18] << 24) | (bytes[19] << 16) | (bytes[20] << 8) | bytes[21];
    expect(declaredLen).toBe(bytes.length - 22);
    // Ends with FF 2F 00 (End of Track)
    expect(bytes[bytes.length - 3]).toBe(0xff);
    expect(bytes[bytes.length - 2]).toBe(0x2f);
    expect(bytes[bytes.length - 1]).toBe(0x00);
  });
});

describe('N=7 Indian Tala coverage & adjacent genre chains', () => {
  it('populates all 12 genres including Indian (7-beat) and Rite of Spring at N=7', () => {
    const patterns = generateAllPatterns({
      maxN: 7,
      includeRest: true,
      dedupePermutations: false,
      phaseMode: 'backbeat',
    });
    expect(patterns.length).toBeGreaterThan(8000);
    for (const g of GENRE_DEFINITIONS) {
      const count = patterns.filter((p) => p.genres.includes(g.id)).length;
      expect(count).toBeGreaterThan(0);
    }
  });

  it('builds distinct neighboring genre chains on the 2D map', () => {
    const neighbors = getAdjacentGenres('indian', 4);
    expect(neighbors.length).toBe(4);
    expect(neighbors.some((n) => n.id === 'indian')).toBe(false);

    const chain = buildAdjacentChain('flamenco', 3);
    expect(chain.length).toBe(3);
    expect(new Set(chain).size).toBe(3);
    expect(chain[0]).toBe('flamenco');
  });
});
