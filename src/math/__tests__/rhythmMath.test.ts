import { describe, expect, it } from 'vitest';
import {
  createPatternFromParams,
  evaluateSinglePatternCycle,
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
import {
  findBestNonCollidingAccentPhase,
  FORM_TEMPLATES,
  pickMusicalAdjacentNeighbor,
  unrollFormTemplate,
  ZONE_COLORS,
} from '../formTemplates';
import { analyzeMacroCycle } from '../parentCycle';
import { buildStandardMidiFile } from '../../midi/midiExport';
import type {
  AccentConfig,
  MidiConfig,
  UnrolledParentSlot,
  ZoneBank,
} from '../../types/rhythm';

describe('rhythmGenerator — GCD=1 exact enumeration & inhibit logic', () => {
  it('enumerates exactly 55 unique GCD=1 patterns for N=4 without rest table', () => {
    const patterns = generateAllPatterns({
      maxN: 4,
      includeRest: false,
      dedupePermutations: false,
      phaseMode: 'zero',
    });
    expect(patterns.length).toBe(55);
    for (const p of patterns) {
      expect(gcdAll([p.kick.period, p.snare.period, p.hat.period])).toBe(1);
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

describe('★ Accent turntable — strict non-collision with −A rest table', () => {
  it('never fires accentHit on any step where −A inhibit fires', () => {
    const pat = createPatternFromParams(
      { period: 2, phase: 0 },
      { period: 3, phase: 1 },
      { period: 1, phase: 0 },
      { enabled: true, period: 4, phase: 0 }
    );
    // Even if Accent intentionally has same period & phase as −A (worst case!)
    const collidingAccent: AccentConfig = {
      enabled: true,
      period: 4,
      phase: 0,
      strength: 80,
      autoAvoidRest: false,
    };
    const steps = evaluateSinglePatternCycle(pat, 100, undefined, 24, collidingAccent);
    for (const st of steps) {
      expect(st.accentHit && st.inhibitAHit).toBe(false);
      if (st.inhibitAHit) {
        expect(st.tracks.hat.accented).toBe(false);
      }
    }

    // Smart phase finder picks a 0-collision phase (e.g. phase 1 instead of 0)
    const best = findBestNonCollidingAccentPhase(4, 0, pat.inhibitA);
    expect(best.collisions).toBe(0);
    expect(best.phase).not.toBe(0);

    // With non-colliding phase, Accent fires cleanly on non-inhibit steps!
    const cleanAccent: AccentConfig = { ...collidingAccent, phase: best.phase };
    const cleanSteps = evaluateSinglePatternCycle(pat, 100, undefined, 24, cleanAccent);
    expect(cleanSteps.some((s) => s.accentHit && s.tracks.hat.status === 'accent')).toBe(
      true
    );
  });
});

describe('parentCycle & Form Templates — exact sequences & Free-run Macro-LCM', () => {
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
  const slots: UnrolledParentSlot[] = [
    { slotIndex: 0, letter: 'A', color: '#22d3ee', length: 5, pattern: patA },
    { slotIndex: 1, letter: 'B', color: '#f59e0b', length: 4, pattern: patB },
  ];

  it('computes Macro-LCM = totalZoneLength in Hard Reset mode', () => {
    const res = analyzeMacroCycle(slots, 'hard-reset', 100);
    expect(res.totalZoneLength).toBe(9);
    expect(res.macroRepeats).toBe(1);
    expect(res.macroLcm).toBe(9);
    expect(res.steps[5].angles.kick).toBe(0);
    expect(res.steps[5].angles.snare).toBe(0);
  });

  it('computes exact state-space Macro-LCM in Free-run mode', () => {
    const res = analyzeMacroCycle(slots, 'free-run', 100, undefined, undefined, 2000);
    expect(res.totalZoneLength).toBe(9);
    expect(res.trackRepeats.kick).toBe(12);
    expect(res.trackRepeats.snare).toBe(10);
    expect(res.trackRepeats.hat).toBe(1);
    expect(res.macroRepeats).toBe(lcmAll([12, 10, 1]));
    expect(res.macroLcm).toBe(9 * 60);
    expect(res.steps[5].angles.kick).toBeCloseTo(0.25, 5);
  });

  it('unrolls all 6 Musical Form Templates accurately including palindromes & rondo', () => {
    const bank: ZoneBank = {
      A: { letter: 'A', color: ZONE_COLORS.A, length: 4, anchor: patA, live: patA },
      B: { letter: 'B', color: ZONE_COLORS.B, length: 4, anchor: patB, live: patB },
      C: { letter: 'C', color: ZONE_COLORS.C, length: 4, anchor: patA, live: patA },
      D: { letter: 'D', color: ZONE_COLORS.D, length: 4, anchor: patB, live: patB },
    };

    expect(FORM_TEMPLATES.length).toBe(6);
    expect(unrollFormTemplate('aba', bank).map((s) => s.letter)).toEqual(['A', 'B', 'A']);
    expect(unrollFormTemplate('aab', bank).map((s) => s.letter)).toEqual(['A', 'A', 'B']);
    expect(unrollFormTemplate('ababc', bank).map((s) => s.letter)).toEqual([
      'A',
      'B',
      'A',
      'B',
      'C',
    ]);
    expect(unrollFormTemplate('abacada', bank).map((s) => s.letter)).toEqual([
      'A',
      'B',
      'A',
      'C',
      'A',
      'D',
      'A',
    ]);
    expect(unrollFormTemplate('abcba', bank).map((s) => s.letter)).toEqual([
      'A',
      'B',
      'C',
      'B',
      'A',
    ]);
    expect(unrollFormTemplate('abcdcba', bank).map((s) => s.letter)).toEqual([
      'A',
      'B',
      'C',
      'D',
      'C',
      'B',
      'A',
    ]);
  });
});

describe('midiExport — Standard MIDI File binary format', () => {
  it('writes valid MThd and MTrk chunks with accent & ghost velocities', () => {
    const pat = createPatternFromParams(
      { period: 2, phase: 0 },
      { period: 3, phase: 1 },
      { period: 1, phase: 0 },
      { enabled: true, period: 3, phase: 0 }
    );
    const accent: AccentConfig = {
      enabled: true,
      period: 3,
      phase: 1,
      strength: 70,
      autoAvoidRest: true,
    };
    const steps = Array.from({ length: 6 }, (_, i) =>
      evaluateSinglePatternStep(pat, i, 50, undefined, accent)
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

    expect(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])).toBe('MThd');
    expect(String.fromCharCode(bytes[14], bytes[15], bytes[16], bytes[17])).toBe('MTrk');
    const declaredLen =
      (bytes[18] << 24) | (bytes[19] << 16) | (bytes[20] << 8) | bytes[21];
    expect(declaredLen).toBe(bytes.length - 22);
    expect(bytes[bytes.length - 3]).toBe(0xff);
    expect(bytes[bytes.length - 2]).toBe(0x2f);
    expect(bytes[bytes.length - 1]).toBe(0x00);
  });
});

describe('N=7 Indian Tala coverage, adjacency & musical arc neighbors', () => {
  it('populates all 12 genres at N=7 and selects local musical arc neighbors', () => {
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

    const anchor = patterns[Math.floor(patterns.length / 2)];
    const climaxNeighbor = pickMusicalAdjacentNeighbor(anchor, anchor, patterns, 'climax');
    const breakNeighbor = pickMusicalAdjacentNeighbor(anchor, anchor, patterns, 'break');
    expect(climaxNeighbor.id).not.toBe(anchor.id);
    expect(breakNeighbor.id).not.toBe(anchor.id);
    // Climax neighbor should sit lower on Y (more notes) than Break neighbor (more rest/Ma)
    expect(climaxNeighbor.features.y).toBeLessThan(breakNeighbor.features.y);

    const neighbors = getAdjacentGenres('indian', 4);
    expect(neighbors.length).toBe(4);
    const chain = buildAdjacentChain('flamenco', 3);
    expect(new Set(chain).size).toBe(3);
  });
});
