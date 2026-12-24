import type {
  EvaluatedStep,
  LiveInhibitConfig,
  MacroCycleAnalysis,
  ParentZone,
  RhythmPattern,
  SwitchMode,
  TrackId,
  TrackStepState,
} from '../types/rhythm';
import { gcd, lcmAll } from './rhythmGenerator';

export interface ResolvedZone {
  zone: ParentZone;
  pattern: RhythmPattern;
}

/**
 * Resolves a zone's assignment (single pattern or genre cluster) to an actual RhythmPattern.
 */
export function resolveZonePattern(
  zone: ParentZone,
  allPatterns: RhythmPattern[],
  fallbackPattern: RhythmPattern
): RhythmPattern {
  if (zone.assignment.type === 'pattern') {
    return zone.assignment.pattern;
  }
  const genreId = zone.assignment.genreId;
  const matching = allPatterns.filter((p) => p.genres.includes(genreId));
  if (matching.length === 0) return fallbackPattern;
  const idx =
    ((zone.assignment.patternIndex % matching.length) + matching.length) %
    matching.length;
  return matching[idx];
}

/**
 * Checks if a discrete needle on ring Z_M moving from `angle` by `delta` hits or crosses `target`.
 */
function crossesTarget(angle: number, delta: number, target: number, mod: number): boolean {
  const dist = (((target - angle) % mod) + mod) % mod;
  return dist < delta;
}

/**
 * Computes exact state-space Macro-LCM and step-by-step evaluation for the Parent Meta-Turntable.
 *
 * - Hard Reset: At every zone boundary, all child needles snap back to 0° (angle = 0).
 *   Macro-LCM = sum(zone.length).
 * - Free-run: Child needles preserve exact rational angle a_i / M across zone boundaries,
 *   changing only their angular velocity (M / p_i per step).
 *   Because the state space (macroStep, a_k, a_s, a_h, a_A) is finite on Z_M,
 *   we compute the EXACT number of macro-cycles until all needles simultaneously return
 *   to angle 0 at step 0 of Zone A!
 */
export function analyzeMacroCycle(
  zones: ParentZone[],
  allPatterns: RhythmPattern[],
  fallbackPattern: RhythmPattern,
  switchMode: SwitchMode,
  inhibitAStrength: number,
  inhibitB?: LiveInhibitConfig,
  maxDisplaySteps = 256
): MacroCycleAnalysis {
  const resolved: ResolvedZone[] = zones.map((zone) => ({
    zone,
    pattern: resolveZonePattern(zone, allPatterns, fallbackPattern),
  }));

  const totalZoneLength = Math.max(
    1,
    resolved.reduce((acc, z) => acc + Math.max(1, Math.round(z.zone.length)), 0)
  );

  // Collect all periods across all zones to build exact rational angle modulus M
  const allPeriods: number[] = [];
  for (const { pattern } of resolved) {
    allPeriods.push(pattern.kick.period, pattern.snare.period, pattern.hat.period);
    if (pattern.inhibitA.enabled && pattern.inhibitA.period > 0) {
      allPeriods.push(pattern.inhibitA.period);
    }
  }
  if (inhibitB?.enabled && inhibitB.period > 0) {
    allPeriods.push(inhibitB.period);
  }

  const M = Math.max(1, lcmAll(allPeriods));

  // Compute exact macro-cycle repeats in Free-run mode using affine orbit order on Z_M
  let trackRepeats = { kick: 1, snare: 1, hat: 1, inhibitA: 1 };
  let macroRepeats = 1;

  if (switchMode === 'free-run') {
    let shiftK = 0;
    let shiftS = 0;
    let shiftH = 0;
    let shiftA = 0;
    let anyInhA = false;

    for (const { zone, pattern } of resolved) {
      const len = Math.max(1, Math.round(zone.length));
      shiftK = (shiftK + len * Math.round(M / pattern.kick.period)) % M;
      shiftS = (shiftS + len * Math.round(M / pattern.snare.period)) % M;
      shiftH = (shiftH + len * Math.round(M / pattern.hat.period)) % M;
      if (pattern.inhibitA.enabled && pattern.inhibitA.period > 0) {
        anyInhA = true;
        shiftA = (shiftA + len * Math.round(M / pattern.inhibitA.period)) % M;
      }
    }

    const orderOf = (shift: number) => (shift === 0 ? 1 : Math.round(M / gcd(M, shift)));
    const repK = orderOf(shiftK);
    const repS = orderOf(shiftS);
    const repH = orderOf(shiftH);
    const repA = anyInhA ? orderOf(shiftA) : 1;

    let repB = 1;
    if (inhibitB?.enabled && inhibitB.period > 0) {
      const shiftB = (totalZoneLength * Math.round(M / inhibitB.period)) % M;
      repB = orderOf(shiftB);
    }

    trackRepeats = { kick: repK, snare: repS, hat: repH, inhibitA: repA };
    macroRepeats = lcmAll([repK, repS, repH, repA, repB]);
  }

  const macroLcm = totalZoneLength * macroRepeats;
  const stepsToGenerate = Math.min(macroLcm, maxDisplaySteps);
  const truncatedForDisplay = macroLcm > maxDisplaySteps;

  // Step-by-step state simulation (also verifies state return)
  let angK = 0;
  let angS = 0;
  let angH = 0;
  let angA = 0;
  let angB = 0;

  const steps: EvaluatedStep[] = [];
  const deltaB =
    inhibitB?.enabled && inhibitB.period > 0 ? Math.round(M / inhibitB.period) : 0;
  const targetB =
    inhibitB?.enabled && inhibitB.period > 0
      ? (((inhibitB.phase % inhibitB.period) + inhibitB.period) % inhibitB.period) *
        deltaB
      : 0;

  // Precompute lookup table for macro step -> (zoneIdx, stepInZone)
  const zoneMap: { zoneIdx: number; stepInZone: number }[] = [];
  for (let zi = 0; zi < resolved.length; zi++) {
    const len = Math.max(1, Math.round(resolved[zi].zone.length));
    for (let s = 0; s < len; s++) {
      zoneMap.push({ zoneIdx: zi, stepInZone: s });
    }
  }

  for (let stepIdx = 0; stepIdx < stepsToGenerate; stepIdx++) {
    const posInMacro = stepIdx % totalZoneLength;
    const { zoneIdx, stepInZone } = zoneMap[posInMacro];
    const { zone, pattern } = resolved[zoneIdx];
    const isZoneBoundary = stepInZone === 0;

    if (switchMode === 'hard-reset' && isZoneBoundary) {
      angK = 0;
      angS = 0;
      angH = 0;
      angA = 0;
    }

    const dK = Math.round(M / pattern.kick.period);
    const dS = Math.round(M / pattern.snare.period);
    const dH = Math.round(M / pattern.hat.period);
    const dA =
      pattern.inhibitA.enabled && pattern.inhibitA.period > 0
        ? Math.round(M / pattern.inhibitA.period)
        : 0;

    const tK =
      ((((pattern.kick.phase % pattern.kick.period) + pattern.kick.period) %
        pattern.kick.period) *
        dK) %
      M;
    const tS =
      ((((pattern.snare.phase % pattern.snare.period) + pattern.snare.period) %
        pattern.snare.period) *
        dS) %
      M;
    const tH =
      ((((pattern.hat.phase % pattern.hat.period) + pattern.hat.period) %
        pattern.hat.period) *
        dH) %
      M;
    const tA =
      dA > 0
        ? ((((pattern.inhibitA.phase % pattern.inhibitA.period) +
            pattern.inhibitA.period) %
            pattern.inhibitA.period) *
            dA) %
          M
        : 0;

    const kRaw = crossesTarget(angK, dK, tK, M);
    const sRaw = crossesTarget(angS, dS, tS, M);
    const hRaw = crossesTarget(angH, dH, tH, M);
    const inhAHit = dA > 0 && crossesTarget(angA, dA, tA, M);
    const inhBHit = deltaB > 0 && crossesTarget(angB, deltaB, targetB, M);

    let velMult = 1.0;
    if (inhAHit) velMult *= Math.max(0, 1 - inhibitAStrength / 100);
    if (inhBHit && inhibitB) velMult *= Math.max(0, 1 - inhibitB.strength / 100);

    const makeTrack = (rawHit: boolean): TrackStepState => {
      if (!rawHit) {
        return { rawHit: false, inhibited: false, velocity: 0, status: 'rest' };
      }
      const inhibited = inhAHit || inhBHit;
      if (!inhibited || velMult >= 0.999) {
        return { rawHit: true, inhibited: false, velocity: 1, status: 'hit' };
      }
      if (velMult <= 0.001) {
        return { rawHit: true, inhibited: true, velocity: 0, status: 'muted' };
      }
      return { rawHit: true, inhibited: true, velocity: velMult, status: 'ghost' };
    };

    const tracks: Record<TrackId, TrackStepState> = {
      kick: makeTrack(kRaw),
      snare: makeTrack(sRaw),
      hat: makeTrack(hRaw),
    };

    steps.push({
      stepIndex: stepIdx,
      zoneId: zone.id,
      zoneName: zone.name,
      zoneColor: zone.color,
      zoneStep: stepInZone,
      isZoneBoundary,
      tracks,
      inhibitAHit: inhAHit,
      inhibitBHit: inhBHit,
      angles: {
        kick: angK / M,
        snare: angS / M,
        hat: angH / M,
        inhibitA: dA > 0 ? angA / M : 0,
        inhibitB: deltaB > 0 ? angB / M : 0,
      },
    });

    // Advance needles
    angK = (angK + dK) % M;
    angS = (angS + dS) % M;
    angH = (angH + dH) % M;
    if (dA > 0) angA = (angA + dA) % M;
    if (deltaB > 0) angB = (angB + deltaB) % M;
  }

  return {
    totalZoneLength,
    macroLcm,
    macroRepeats,
    angleModulus: M,
    switchMode,
    trackRepeats,
    steps,
    truncatedForDisplay,
  };
}
