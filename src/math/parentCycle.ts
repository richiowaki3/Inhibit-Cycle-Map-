import type {
  AccentConfig,
  EvaluatedStep,
  LiveInhibitConfig,
  MacroCycleAnalysis,
  SwitchMode,
  TrackId,
  TrackStepState,
  UnrolledParentSlot,
} from '../types/rhythm';
import { gcd, lcmAll } from './rhythmGenerator';

function crossesTarget(angle: number, delta: number, target: number, mod: number): boolean {
  const dist = (((target - angle) % mod) + mod) % mod;
  return dist < delta;
}

/**
 * Computes exact state-space Macro-LCM and step-by-step evaluation for any unrolled
 * Parent Meta-Turntable Form Template (e.g. A-B-A, A-A-B, A-B-A-B-C, A-B-A-C-A-D-A,
 * A-B-C-B-A, A-B-C-D-C-B-A), including the non-colliding ★ Accent child turntable.
 */
export function analyzeMacroCycle(
  slots: UnrolledParentSlot[],
  switchMode: SwitchMode,
  inhibitAStrength: number,
  inhibitB?: LiveInhibitConfig,
  accent?: AccentConfig,
  maxDisplaySteps = 256
): MacroCycleAnalysis {
  const safeSlots = slots.length > 0 ? slots : [];
  const totalZoneLength = Math.max(
    1,
    safeSlots.reduce((acc, s) => acc + Math.max(1, Math.round(s.length)), 0)
  );

  // Collect all periods across all slots to build exact rational angle modulus M
  const allPeriods: number[] = [];
  for (const s of safeSlots) {
    allPeriods.push(s.pattern.kick.period, s.pattern.snare.period, s.pattern.hat.period);
    if (s.pattern.inhibitA.enabled && s.pattern.inhibitA.period > 0) {
      allPeriods.push(s.pattern.inhibitA.period);
    }
  }
  if (inhibitB?.enabled && inhibitB.period > 0) {
    allPeriods.push(inhibitB.period);
  }
  if (accent?.enabled && accent.period > 0) {
    allPeriods.push(accent.period);
  }

  const M = Math.max(1, lcmAll(allPeriods));

  let trackRepeats = { kick: 1, snare: 1, hat: 1, inhibitA: 1, accent: 1 };
  let macroRepeats = 1;

  if (switchMode === 'free-run') {
    let shiftK = 0;
    let shiftS = 0;
    let shiftH = 0;
    let shiftA = 0;
    let anyInhA = false;

    for (const s of safeSlots) {
      const len = Math.max(1, Math.round(s.length));
      shiftK = (shiftK + len * Math.round(M / s.pattern.kick.period)) % M;
      shiftS = (shiftS + len * Math.round(M / s.pattern.snare.period)) % M;
      shiftH = (shiftH + len * Math.round(M / s.pattern.hat.period)) % M;
      if (s.pattern.inhibitA.enabled && s.pattern.inhibitA.period > 0) {
        anyInhA = true;
        shiftA = (shiftA + len * Math.round(M / s.pattern.inhibitA.period)) % M;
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

    let repAcc = 1;
    if (accent?.enabled && accent.period > 0) {
      const shiftAcc = (totalZoneLength * Math.round(M / accent.period)) % M;
      repAcc = orderOf(shiftAcc);
    }

    trackRepeats = { kick: repK, snare: repS, hat: repH, inhibitA: repA, accent: repAcc };
    macroRepeats = lcmAll([repK, repS, repH, repA, repB, repAcc]);
  }

  const macroLcm = totalZoneLength * macroRepeats;
  const stepsToGenerate = Math.min(macroLcm, maxDisplaySteps);
  const truncatedForDisplay = macroLcm > maxDisplaySteps;

  let angK = 0;
  let angS = 0;
  let angH = 0;
  let angA = 0;
  let angB = 0;
  let angAcc = 0;

  const deltaB =
    inhibitB?.enabled && inhibitB.period > 0 ? Math.round(M / inhibitB.period) : 0;
  const targetB =
    inhibitB?.enabled && inhibitB.period > 0
      ? (((inhibitB.phase % inhibitB.period) + inhibitB.period) % inhibitB.period) * deltaB
      : 0;

  const deltaAcc =
    accent?.enabled && accent.period > 0 ? Math.round(M / accent.period) : 0;
  const targetAcc =
    accent?.enabled && accent.period > 0
      ? (((accent.phase % accent.period) + accent.period) % accent.period) * deltaAcc
      : 0;

  const accentContrast = accent?.enabled
    ? Math.max(0.1, Math.min(1, accent.strength / 100))
    : 0;
  const normalVel = accent?.enabled ? Math.max(0.52, 1.0 - accentContrast * 0.34) : 1.0;

  const slotMap: { slotIdx: number; stepInSlot: number }[] = [];
  for (let si = 0; si < safeSlots.length; si++) {
    const len = Math.max(1, Math.round(safeSlots[si].length));
    for (let st = 0; st < len; st++) {
      slotMap.push({ slotIdx: si, stepInSlot: st });
    }
  }

  const steps: EvaluatedStep[] = [];

  for (let stepIdx = 0; stepIdx < stepsToGenerate; stepIdx++) {
    const posInMacro = stepIdx % totalZoneLength;
    const { slotIdx, stepInSlot } = slotMap[posInMacro];
    const slot = safeSlots[slotIdx];
    const { pattern } = slot;
    const isZoneBoundary = stepInSlot === 0;

    if (switchMode === 'hard-reset' && isZoneBoundary) {
      angK = 0;
      angS = 0;
      angH = 0;
      angA = 0;
      angAcc = 0;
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

    const rawAccHit = deltaAcc > 0 && crossesTarget(angAcc, deltaAcc, targetAcc, M);
    const accentSuppressedByRest = rawAccHit && (inhAHit || inhBHit);
    const accentHit = rawAccHit && !inhAHit && !inhBHit;

    let velMult = 1.0;
    if (inhAHit) velMult *= Math.max(0, 1 - inhibitAStrength / 100);
    if (inhBHit && inhibitB) velMult *= Math.max(0, 1 - inhibitB.strength / 100);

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

    steps.push({
      stepIndex: stepIdx,
      zoneId: slot.letter,
      zoneSlotIndex: slot.slotIndex,
      zoneName: `Zone ${slot.letter}`,
      zoneColor: slot.color,
      zoneStep: stepInSlot,
      isZoneBoundary,
      tracks,
      inhibitAHit: inhAHit,
      inhibitBHit: inhBHit,
      accentHit,
      accentSuppressedByRest,
      angles: {
        kick: angK / M,
        snare: angS / M,
        hat: angH / M,
        inhibitA: dA > 0 ? angA / M : 0,
        inhibitB: deltaB > 0 ? angB / M : 0,
        accent: deltaAcc > 0 ? angAcc / M : 0,
      },
    });

    angK = (angK + dK) % M;
    angS = (angS + dS) % M;
    angH = (angH + dH) % M;
    if (dA > 0) angA = (angA + dA) % M;
    if (deltaB > 0) angB = (angB + deltaB) % M;
    if (deltaAcc > 0) angAcc = (angAcc + deltaAcc) % M;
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
