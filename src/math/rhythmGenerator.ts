import type {
  AccentConfig,
  EvaluatedStep,
  GeneratorOptions,
  InhibitTurntable,
  LiveInhibitConfig,
  PatternFeatures,
  PhaseMode,
  RhythmPattern,
  TrackId,
  TrackStepState,
  TrackTurntable,
} from '../types/rhythm';
import { assignPatternGenres } from './genreClusters';

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function gcdAll(values: number[]): number {
  const valid = values.filter((v) => v > 0);
  if (valid.length === 0) return 1;
  return valid.reduce((acc, v) => gcd(acc, v));
}

export function lcm(a: number, b: number): number {
  if (a <= 0 || b <= 0) return Math.max(a, b, 1);
  return Math.round((a * b) / gcd(a, b));
}

export function lcmAll(values: number[]): number {
  const valid = values.filter((v) => v > 0);
  if (valid.length === 0) return 1;
  return valid.reduce((acc, v) => lcm(acc, v), 1);
}

/**
 * Check if a turntable with given integer period and phase triggers at `step`.
 */
export function doesTurntableFire(step: number, period: number, phase: number): boolean {
  if (period <= 0) return false;
  const p = Math.max(1, Math.round(period));
  const ph = ((Math.round(phase) % p) + p) % p;
  return (((step - ph) % p) + p) % p === 0;
}

/**
 * Normalized needle angle [0, 1) at the beginning of `step`.
 */
export function getTurntableAngle(step: number, period: number, phase: number): number {
  if (period <= 0) return 0;
  const p = Math.max(1, Math.round(period));
  const ph = ((Math.round(phase) % p) + p) % p;
  const pos = (((step - ph) % p) + p) % p;
  return pos / p;
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function oddWeightOfPeriod(p: number): number {
  if (p <= 1) return 0.02;
  if (isPowerOfTwo(p)) return 0.05 + (p >= 8 ? 0.08 : 0);
  if (p === 3 || p === 6 || p === 12) return 0.56;
  if (p === 5 || p === 10) return 0.85;
  if (p === 7 || p === 9 || p === 11) return 0.96;
  return 0.78;
}

/**
 * Deterministic tiny hash offset in [-1, 1] so mathematically distinct patterns
 * with identical macro features remain individually clickable on the 2D canvas.
 */
function deterministicJitter(key: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function clamp01(v: number): number {
  return Math.max(0.025, Math.min(0.975, v));
}

export function computePatternLcm(
  kick: TrackTurntable,
  snare: TrackTurntable,
  hat: TrackTurntable,
  inhibitA: InhibitTurntable
): number {
  const periods = [kick.period, snare.period, hat.period];
  if (inhibitA.enabled && inhibitA.period > 0) {
    periods.push(inhibitA.period);
  }
  return lcmAll(periods);
}

/**
 * Compute 2D feature projection (X: Asymmetry/Polyrhythm, Y: Rest/Syncopation)
 * on stable physical scales so genre clusters stay spatially anchored.
 */
export function computePatternFeatures(
  kick: TrackTurntable,
  snare: TrackTurntable,
  hat: TrackTurntable,
  inhibitA: InhibitTurntable,
  inhibitStrength = 100
): PatternFeatures {
  const activePeriods = [kick.period, snare.period, hat.period];
  if (inhibitA.enabled && inhibitA.period > 0) {
    activePeriods.push(inhibitA.period);
  }
  const cycleLcm = lcmAll(activePeriods);
  const simLen = Math.min(cycleLcm, 60);

  // --- X-Axis components: Asymmetry & Polyrhythm ---
  const triggerPeriods = [kick.period, snare.period, hat.period];
  const oddScores = activePeriods.map(oddWeightOfPeriod);
  const oddFactorScore = oddScores.reduce((a, b) => a + b, 0) / oddScores.length;

  // Pairwise coprimality & period diversity among trigger turntables
  const pairs: [number, number][] = [
    [kick.period, snare.period],
    [kick.period, hat.period],
    [snare.period, hat.period],
  ];
  let coprimeSum = 0;
  for (const [a, b] of pairs) {
    if (a === b) {
      coprimeSum += 0;
    } else if (gcd(a, b) === 1 && a > 1 && b > 1) {
      // True polyrhythm (e.g., 3:4, 5:4, 3:5, 5:6)
      coprimeSum += 1.0;
    } else if (a > 1 && b > 1 && Math.max(a, b) % Math.min(a, b) !== 0) {
      // Non-divisible ratio like 4:6
      coprimeSum += 0.65;
    } else {
      // Harmonic subdivision like 1:4 or 2:4
      coprimeSum += 0.16;
    }
  }
  if (inhibitA.enabled && inhibitA.period > 1) {
    let inhCoprime = 0;
    for (const tp of triggerPeriods) {
      if (tp > 1 && gcd(tp, inhibitA.period) === 1) inhCoprime += 1;
    }
    coprimeSum += (inhCoprime / 3) * 0.45;
  }
  const coprimeScore = Math.min(1, coprimeSum / 3.0);

  const logLcm = Math.log2(Math.max(1, cycleLcm));
  const logLcmNorm = Math.min(1, logLcm / Math.log2(60));

  const meanP = triggerPeriods.reduce((a, b) => a + b, 0) / 3;
  const spreadP =
    Math.sqrt(
      triggerPeriods.reduce((acc, p) => acc + (p - meanP) ** 2, 0) / 3
    ) / 2.2;

  // --- Y-Axis components: Rest (Ma) & Syncopation ---
  let rawHits = 0;
  let inhibitedHits = 0;
  let survivingHits = 0;
  let silentSteps = 0;
  let offbeatSurviving = 0;
  const onsetSteps: number[] = [];

  const effStrength = inhibitA.enabled ? inhibitStrength / 100 : 0;

  for (let s = 0; s < simLen; s++) {
    const kHit = doesTurntableFire(s, kick.period, kick.phase);
    const sHit = doesTurntableFire(s, snare.period, snare.phase);
    const hHit = doesTurntableFire(s, hat.period, hat.phase);
    const inhHit =
      inhibitA.enabled && doesTurntableFire(s, inhibitA.period, inhibitA.phase);

    const stepRaw = (kHit ? 1 : 0) + (sHit ? 1 : 0) + (hHit ? 1 : 0);
    rawHits += stepRaw;

    if (stepRaw > 0 && inhHit) {
      inhibitedHits += stepRaw * effStrength;
    }

    const stepSurv = inhHit ? stepRaw * (1 - effStrength) : stepRaw;
    survivingHits += stepSurv;

    if (stepSurv <= 0.05) {
      silentSteps++;
    } else {
      onsetSteps.push(s);
      // Off-beat weight: odd steps or steps where kick didn't anchor
      if (s % 2 === 1) {
        offbeatSurviving += stepSurv;
      } else if (!kHit && (sHit || hHit)) {
        offbeatSurviving += stepSurv * 0.45;
      }
    }
  }

  const inhibitRate = rawHits > 0 ? inhibitedHits / rawHits : 0;
  const sparsity = simLen > 0 ? silentSteps / simLen : 0;
  const density = simLen > 0 ? survivingHits / (simLen * 3) : 0;
  const offbeatRatio = survivingHits > 0 ? offbeatSurviving / survivingHits : 0;

  // Inter-Onset Interval (IOI) variance -> measures irregular "Ma" / syncopation
  let ioiVariance = 0;
  if (onsetSteps.length >= 2) {
    const iois: number[] = [];
    for (let i = 0; i < onsetSteps.length; i++) {
      const next =
        i + 1 < onsetSteps.length
          ? onsetSteps[i + 1]
          : onsetSteps[0] + simLen;
      iois.push(next - onsetSteps[i]);
    }
    const meanIoi = iois.reduce((a, b) => a + b, 0) / iois.length;
    const variance =
      iois.reduce((acc, d) => acc + (d - meanIoi) ** 2, 0) / iois.length;
    const cv = meanIoi > 0 ? Math.sqrt(variance) / meanIoi : 0;
    ioiVariance = Math.min(1, cv / 0.85);
  } else if (onsetSteps.length <= 1) {
    ioiVariance = 0.65;
  }

  // Phase deviation from downbeat 0
  const phaseOffsets = [
    kick.period > 1 ? kick.phase / kick.period : 0,
    snare.period > 1 ? snare.phase / snare.period : 0,
    hat.period > 1 ? hat.phase / hat.period : 0,
    inhibitA.enabled && inhibitA.period > 1 ? inhibitA.phase / inhibitA.period : 0,
  ];
  const phaseDeviation =
    phaseOffsets.reduce((a, b) => a + (b > 0 ? 0.4 + 0.6 * Math.sin(Math.PI * b) : 0), 0) /
    (inhibitA.enabled ? 4 : 3);

  const syncopation = Math.min(
    1,
    offbeatRatio * 0.45 + ioiVariance * 0.35 + phaseDeviation * 0.25
  );

  // Combine into stable 2D coordinates [0..1]
  const rawX =
    oddFactorScore * 0.42 +
    coprimeScore * 0.28 +
    logLcmNorm * 0.22 +
    Math.min(1, spreadP) * 0.08;

  const rawY =
    inhibitRate * 0.50 +
    sparsity * 0.26 +
    syncopation * 0.24;

  // Deterministic micro-offset so coincident projections stay selectable
  const key = `${kick.period}:${kick.phase}|${snare.period}:${snare.phase}|${hat.period}:${hat.phase}|${inhibitA.enabled ? inhibitA.period : 0}:${inhibitA.phase}`;
  const jx = deterministicJitter(key, 17) * 0.016;
  const jy = deterministicJitter(key, 53) * 0.016;

  // Stretch smoothly across [0.04, 0.96] while keeping physical landmarks intact
  const x = clamp01(rawX * 1.06 + 0.01 + jx);
  const y = clamp01(rawY * 1.18 + 0.01 + jy);

  return {
    x,
    y,
    oddFactorScore,
    coprimeScore,
    logLcm,
    inhibitRate,
    syncopation,
    sparsity,
    density,
    ioiVariance,
  };
}

export function buildPatternId(
  kick: TrackTurntable,
  snare: TrackTurntable,
  hat: TrackTurntable,
  inhibitA: InhibitTurntable
): string {
  const inh = inhibitA.enabled ? `I${inhibitA.period}@${inhibitA.phase}` : 'I0';
  return `K${kick.period}@${kick.phase}-S${snare.period}@${snare.phase}-H${hat.period}@${hat.phase}-${inh}`;
}

function getTriggerPhases(
  _pk: number,
  ps: number,
  ph: number,
  phaseMode: PhaseMode
): [number, number, number] {
  if (phaseMode === 'zero') {
    return [0, 0, 0];
  }
  if (phaseMode === 'backbeat') {
    // Classic musical backbeat: Snare offset to half-period, Hat slightly shifted on odd/large periods
    const snarePhase = ps >= 2 ? Math.floor(ps / 2) : 0;
    const hatPhase = ph >= 4 ? 1 : 0;
    return [0, snarePhase, hatPhase];
  }
  // Polyrhythmic staggered phases
  const kickPhase = 0;
  const snarePhase = ps >= 2 ? Math.floor(ps / 2) : 0;
  const hatPhase = ph >= 3 ? ph - 1 : ph === 2 ? 1 : 0;
  return [kickPhase, snarePhase, hatPhase];
}

export function createPatternFromParams(
  kick: TrackTurntable,
  snare: TrackTurntable,
  hat: TrackTurntable,
  inhibitA: InhibitTurntable,
  inhibitStrength = 100
): RhythmPattern {
  const cycleLcm = computePatternLcm(kick, snare, hat, inhibitA);
  const features = computePatternFeatures(kick, snare, hat, inhibitA, inhibitStrength);
  const id = buildPatternId(kick, snare, hat, inhibitA);

  const partial: RhythmPattern = {
    id,
    kick,
    snare,
    hat,
    inhibitA,
    lcm: cycleLcm,
    features,
    genres: [],
    primaryGenre: 'techno-house',
  };

  const { genres, primaryGenre } = assignPatternGenres(partial);
  partial.genres = genres;
  partial.primaryGenre = primaryGenre;
  return partial;
}

/**
 * Exhaustively enumerates ALL GCD = 1 combinations for maxN (3..6),
 * with optional −A Inhibit turntable and optional permutation deduplication.
 */
export function generateAllPatterns(options: GeneratorOptions): RhythmPattern[] {
  const { maxN, includeRest, dedupePermutations, phaseMode } = options;
  const patterns: RhythmPattern[] = [];

  for (let pk = 1; pk <= maxN; pk++) {
    const sStart = dedupePermutations ? pk : 1;
    for (let ps = sStart; ps <= maxN; ps++) {
      const hStart = dedupePermutations ? ps : 1;
      for (let ph = hStart; ph <= maxN; ph++) {
        const [phiK, phiS, phiH] = getTriggerPhases(pk, ps, ph, phaseMode);

        if (!includeRest) {
          if (gcdAll([pk, ps, ph]) !== 1) continue;
          patterns.push(
            createPatternFromParams(
              { period: pk, phase: phiK },
              { period: ps, phase: phiS },
              { period: ph, phase: phiH },
              { enabled: false, period: 3, phase: 0 }
            )
          );
        } else {
          // Enumerate −A with period pA in 2..maxN and phase in 0..pA-1
          // (pA = 1 would inhibit every single step unconditionally)
          for (let pA = 2; pA <= maxN; pA++) {
            if (gcdAll([pk, ps, ph, pA]) !== 1) continue;
            for (let phiA = 0; phiA < pA; phiA++) {
              patterns.push(
                createPatternFromParams(
                  { period: pk, phase: phiK },
                  { period: ps, phase: phiS },
                  { period: ph, phase: phiH },
                  { enabled: true, period: pA, phase: phiA }
                )
              );
            }
          }
        }
      }
    }
  }

  return patterns;
}

/**
 * Evaluates a single step for a pattern with continuous −A strength, optional −B break,
 * and optional ★ Accent child turntable (strictly non-colliding with −A/−B).
 */
export function evaluateSinglePatternStep(
  pattern: RhythmPattern,
  step: number,
  inhibitAStrength: number,
  inhibitB?: LiveInhibitConfig,
  accent?: AccentConfig
): EvaluatedStep {
  const kRaw = doesTurntableFire(step, pattern.kick.period, pattern.kick.phase);
  const sRaw = doesTurntableFire(step, pattern.snare.period, pattern.snare.phase);
  const hRaw = doesTurntableFire(step, pattern.hat.period, pattern.hat.phase);

  const inhAHit =
    pattern.inhibitA.enabled &&
    doesTurntableFire(step, pattern.inhibitA.period, pattern.inhibitA.phase);
  const inhBHit =
    Boolean(inhibitB?.enabled) &&
    doesTurntableFire(step, inhibitB!.period, inhibitB!.phase);

  const rawAccentHit =
    Boolean(accent?.enabled) &&
    doesTurntableFire(step, accent!.period, accent!.phase);
  // Strict non-collision guarantee: Accent NEVER fires on a rest/inhibit step
  const accentSuppressedByRest = rawAccentHit && (inhAHit || inhBHit);
  const accentHit = rawAccentHit && !inhAHit && !inhBHit;

  // Dynamic headroom when Accent turntable is enabled so accented hits stand out clearly
  const accentContrast = accent?.enabled
    ? Math.max(0.1, Math.min(1, accent.strength / 100))
    : 0;
  const normalVel = accent?.enabled ? Math.max(0.52, 1.0 - accentContrast * 0.34) : 1.0;

  let velMult = 1.0;
  if (inhAHit) {
    velMult *= Math.max(0, 1 - inhibitAStrength / 100);
  }
  if (inhBHit && inhibitB) {
    velMult *= Math.max(0, 1 - inhibitB.strength / 100);
  }

  const makeTrack = (rawHit: boolean): TrackStepState => {
    if (!rawHit) {
      return {
        rawHit: false,
        inhibited: false,
        accented: false,
        velocity: 0,
        status: 'rest',
      };
    }
    const inhibited = inhAHit || inhBHit;
    if (inhibited) {
      if (velMult >= 0.999) {
        return {
          rawHit: true,
          inhibited: false,
          accented: false,
          velocity: normalVel,
          status: 'hit',
        };
      }
      if (velMult <= 0.001) {
        return {
          rawHit: true,
          inhibited: true,
          accented: false,
          velocity: 0,
          status: 'muted',
        };
      }
      return {
        rawHit: true,
        inhibited: true,
        accented: false,
        velocity: velMult * normalVel,
        status: 'ghost',
      };
    }
    if (accentHit) {
      return {
        rawHit: true,
        inhibited: false,
        accented: true,
        velocity: 1.0,
        status: 'accent',
      };
    }
    return {
      rawHit: true,
      inhibited: false,
      accented: false,
      velocity: normalVel,
      status: 'hit',
    };
  };

  const tracks: Record<TrackId, TrackStepState> = {
    kick: makeTrack(kRaw),
    snare: makeTrack(sRaw),
    hat: makeTrack(hRaw),
  };

  return {
    stepIndex: step,
    tracks,
    inhibitAHit: inhAHit,
    inhibitBHit: inhBHit,
    accentHit,
    accentSuppressedByRest,
    angles: {
      kick: getTurntableAngle(step, pattern.kick.period, pattern.kick.phase),
      snare: getTurntableAngle(step, pattern.snare.period, pattern.snare.phase),
      hat: getTurntableAngle(step, pattern.hat.period, pattern.hat.phase),
      inhibitA: pattern.inhibitA.enabled
        ? getTurntableAngle(step, pattern.inhibitA.period, pattern.inhibitA.phase)
        : 0,
      inhibitB: inhibitB?.enabled
        ? getTurntableAngle(step, inhibitB.period, inhibitB.phase)
        : 0,
      accent: accent?.enabled
        ? getTurntableAngle(step, accent.period, accent.phase)
        : 0,
    },
  };
}

export function evaluateSinglePatternCycle(
  pattern: RhythmPattern,
  inhibitAStrength: number,
  inhibitB?: LiveInhibitConfig,
  maxSteps = 64,
  accent?: AccentConfig
): EvaluatedStep[] {
  const activePeriods = [pattern.kick.period, pattern.snare.period, pattern.hat.period];
  if (pattern.inhibitA.enabled) activePeriods.push(pattern.inhibitA.period);
  if (inhibitB?.enabled) activePeriods.push(inhibitB.period);
  if (accent?.enabled) activePeriods.push(accent.period);

  const cycleLen = Math.min(lcmAll(activePeriods), maxSteps);
  const steps: EvaluatedStep[] = [];
  for (let i = 0; i < cycleLen; i++) {
    steps.push(
      evaluateSinglePatternStep(pattern, i, inhibitAStrength, inhibitB, accent)
    );
  }
  return steps;
}
