import type {
  FormTemplateDefinition,
  FormTemplateId,
  InhibitTurntable,
  MusicalArcStage,
  RhythmPattern,
  UnrolledParentSlot,
  ZoneBank,
  ZoneLetter,
} from '../types/rhythm';
import { doesTurntableFire, lcm } from './rhythmGenerator';

export const ZONE_COLORS: Record<ZoneLetter, string> = {
  A: '#22d3ee', // Cyan — Home / Anchor
  B: '#f59e0b', // Amber — Contrast
  C: '#a78bfa', // Violet — Tension / Peak
  D: '#34d399', // Emerald — Rondo / Arch Episode
};

export const FORM_TEMPLATES: FormTemplateDefinition[] = [
  {
    id: 'aba',
    category: 'ternary',
    categoryLabel: '3部構成・三拍子系',
    name: 'A - B - A',
    sequence: ['A', 'B', 'A'],
    requiredLetters: ['A', 'B'],
    description: '三部形式 / ダ・カーポ：最もシンプルで完結感のある構造（3スロット）',
  },
  {
    id: 'aab',
    category: 'ternary',
    categoryLabel: '3部構成・三拍子系',
    name: 'A - A - B',
    sequence: ['A', 'A', 'B'],
    requiredLetters: ['A', 'B'],
    description: 'バー形式：Aを2回刷り込んでからBへ展開。ジャズ/ブルースの骨格（3スロット）',
  },
  {
    id: 'ababc',
    category: 'odd',
    categoryLabel: '奇数長構成 (5, 7)',
    name: 'A - B - A - B - C',
    sequence: ['A', 'B', 'A', 'B', 'C'],
    requiredLetters: ['A', 'B', 'C'],
    description: '5スロット：AとBの往復に慣れた5回目でCが割り込んでズレを生む',
  },
  {
    id: 'abacada',
    category: 'odd',
    categoryLabel: '奇数長構成 (5, 7)',
    name: 'A - B - A - C - A - D - A',
    sequence: ['A', 'B', 'A', 'C', 'A', 'D', 'A'],
    requiredLetters: ['A', 'B', 'C', 'D'],
    description: '7スロット / ロンド変種：毎回ホームAに戻りながらB, C, Dを挟む',
  },
  {
    id: 'abcba',
    category: 'palindrome',
    categoryLabel: '対称・回文（アーチ形式）',
    name: 'A - B - C - B - A',
    sequence: ['A', 'B', 'C', 'B', 'A'],
    requiredLetters: ['A', 'B', 'C'],
    description: '5スロット回文アーチ：Cを頂点に前後へ折り返す対称構造',
  },
  {
    id: 'abcdcba',
    category: 'palindrome',
    categoryLabel: '対称・回文（アーチ形式）',
    name: 'A - B - C - D - C - B - A',
    sequence: ['A', 'B', 'C', 'D', 'C', 'B', 'A'],
    requiredLetters: ['A', 'B', 'C', 'D'],
    description: '7スロット完全回文アーチ：逆再生のような空間・時間シンメトリー',
  },
];

export const FORM_TEMPLATE_BY_ID: Record<FormTemplateId, FormTemplateDefinition> =
  Object.fromEntries(FORM_TEMPLATES.map((t) => [t.id, t])) as Record<
    FormTemplateId,
    FormTemplateDefinition
  >;

export const ARC_STAGE_META: Record<
  MusicalArcStage,
  { label: string; short: string; color: string; hint: string; inhibitDelta: number; accentBoost: number }
> = {
  establish: {
    label: '① 導入・定着',
    short: '導入',
    color: '#22d3ee',
    hint: 'アンカー点そのままを鳴らしてグルーヴを定着',
    inhibitDelta: 0,
    accentBoost: 0,
  },
  tension: {
    label: '② 展開・緊張',
    short: '展開',
    color: '#a78bfa',
    hint: '1点をポリリズム寄り（X↑）の隣接リズムへ入替',
    inhibitDelta: 0,
    accentBoost: 10,
  },
  climax: {
    label: '③ 盛り上がり',
    short: '盛上',
    color: '#f59e0b',
    hint: '音数が多い（高密度・Y↓）隣接リズムへ入替＋ダイナミクス開放',
    inhibitDelta: -30,
    accentBoost: 25,
  },
  break: {
    label: '④ 引き・間',
    short: '引き',
    color: '#f43f5e',
    hint: '音数が少ない（高休符・Y↑）隣接リズムへ入替して余白を作る',
    inhibitDelta: 20,
    accentBoost: -15,
  },
};

export const ARC_STAGE_ORDER: MusicalArcStage[] = [
  'establish',
  'tension',
  'climax',
  'break',
];

export function unrollFormTemplate(
  templateId: FormTemplateId,
  bank: ZoneBank
): UnrolledParentSlot[] {
  const tpl = FORM_TEMPLATE_BY_ID[templateId];
  return tpl.sequence.map((letter, slotIndex) => {
    const cfg = bank[letter];
    return {
      slotIndex,
      letter,
      color: cfg.color,
      length: cfg.length,
      pattern: cfg.live,
    };
  });
}

/**
 * Finds the best non-colliding phase for the Accent turntable against −A Inhibit.
 * Minimizes step collisions over lcm(accentPeriod, inhibitA.period).
 */
export function findBestNonCollidingAccentPhase(
  accentPeriod: number,
  preferredPhase: number,
  inhibitA: InhibitTurntable
): { phase: number; collisions: number; cycleLen: number } {
  const p = Math.max(2, Math.round(accentPeriod));
  const pref = ((Math.round(preferredPhase) % p) + p) % p;

  if (!inhibitA.enabled || inhibitA.period <= 0) {
    return { phase: pref, collisions: 0, cycleLen: p };
  }

  const cycleLen = Math.min(60, lcm(p, inhibitA.period));
  const countCollisions = (ph: number) => {
    let c = 0;
    for (let s = 0; s < cycleLen; s++) {
      if (
        doesTurntableFire(s, p, ph) &&
        doesTurntableFire(s, inhibitA.period, inhibitA.phase)
      ) {
        c++;
      }
    }
    return c;
  };

  let bestPhase = pref;
  let bestCollisions = countCollisions(pref);
  if (bestCollisions === 0) {
    return { phase: pref, collisions: 0, cycleLen };
  }

  // Search other phases starting closest to preferredPhase
  for (let offset = 1; offset < p; offset++) {
    const cand = (pref + offset) % p;
    const cols = countCollisions(cand);
    if (cols < bestCollisions) {
      bestCollisions = cols;
      bestPhase = cand;
      if (cols === 0) break;
    }
  }

  return { phase: bestPhase, collisions: bestCollisions, cycleLen };
}

/**
 * Selects a musically coherent 2D-adjacent neighbor around `anchor` (and near `current`)
 * steered by the requested MusicalArcStage (higher density for Climax, sparser for Break,
 * more polyrhythmic for Tension, returning to anchor for Establish).
 */
export function pickMusicalAdjacentNeighbor(
  anchor: RhythmPattern,
  current: RhythmPattern,
  allPatterns: RhythmPattern[],
  stage: MusicalArcStage,
  maxRadius = 0.24
): RhythmPattern {
  if (stage === 'establish' || allPatterns.length === 0) {
    return anchor;
  }

  // Gather candidate points within an elastic tether radius of the anchor
  const candidates = allPatterns
    .filter((p) => p.id !== current.id)
    .map((p) => {
      const distAnchor = Math.hypot(
        p.features.x - anchor.features.x,
        p.features.y - anchor.features.y
      );
      const distCurrent = Math.hypot(
        p.features.x - current.features.x,
        p.features.y - current.features.y
      );
      return { p, distAnchor, distCurrent };
    })
    .filter((c) => c.distAnchor <= maxRadius);

  const pool =
    candidates.length >= 6
      ? candidates
      : allPatterns
          .filter((p) => p.id !== current.id)
          .map((p) => ({
            p,
            distAnchor: Math.hypot(
              p.features.x - anchor.features.x,
              p.features.y - anchor.features.y
            ),
            distCurrent: Math.hypot(
              p.features.x - current.features.x,
              p.features.y - current.features.y
            ),
          }))
          .sort((a, b) => a.distAnchor - b.distAnchor)
          .slice(0, 24);

  if (pool.length === 0) return anchor;

  // Score each local neighbor according to the musical stage
  const scored = pool.map(({ p, distAnchor, distCurrent }) => {
    const dx = p.features.x - anchor.features.x;
    const dy = p.features.y - anchor.features.y;
    const densityGain = p.features.density - anchor.features.density;
    const sparsityGain = p.features.sparsity - anchor.features.sparsity;
    const proximityBonus = -distCurrent * 1.4 - distAnchor * 0.8;

    let stageScore = 0;
    switch (stage) {
      case 'tension':
        // Slightly more polyrhythmic / asymmetric (X+) while keeping similar Y
        stageScore = dx * 2.6 - Math.abs(dy) * 0.9;
        break;
      case 'climax':
        // Higher note density / lower Y (fewer inhibits, more energetic drive!)
        stageScore = -dy * 2.8 + densityGain * 2.5 + dx * 0.4;
        break;
      case 'break':
        // Sparser / higher Y (more rest "Ma" & syncopated dropout!)
        stageScore = dy * 2.8 + sparsityGain * 2.5 - densityGain * 1.5;
        break;
    }

    return {
      p,
      score: stageScore + proximityBonus + (Math.random() - 0.5) * 0.12,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const topK = scored.slice(0, Math.min(4, scored.length));
  return topK[Math.floor(Math.random() * topK.length)].p;
}
