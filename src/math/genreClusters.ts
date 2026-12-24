import type { GenreDefinition, GenreId, RhythmPattern } from '../types/rhythm';

export const GENRE_DEFINITIONS: GenreDefinition[] = [
  {
    id: 'techno-house',
    nameJa: 'テクノ・ハウス',
    nameEn: 'Techno / House',
    shortLabel: 'Techno',
    color: '#22d3ee',
    description: '対称・4つ打ち・短LCM・低休符の直線的パルス',
    recommendedBpm: 126,
    cx: 0.14,
    cy: 0.14,
    rx: 0.14,
    ry: 0.13,
  },
  {
    id: 'rock',
    nameJa: 'ロック',
    nameEn: 'Rock',
    shortLabel: 'Rock',
    color: '#38bdf8',
    description: '8ビート・2/4/8中心と適度な抜けのある駆動感',
    recommendedBpm: 118,
    cx: 0.22,
    cy: 0.34,
    rx: 0.14,
    ry: 0.13,
  },
  {
    id: 'hiphop',
    nameJa: 'ヒップホップ',
    nameEn: 'Hip-Hop',
    shortLabel: 'Hip-Hop',
    color: '#f43f5e',
    description: 'ハウスと明確に分離された重い休符・シンコペーション・溜め',
    recommendedBpm: 90,
    cx: 0.22,
    cy: 0.72,
    rx: 0.16,
    ry: 0.16,
  },
  {
    id: 'funk',
    nameJa: 'ファンク',
    nameEn: 'Funk',
    shortLabel: 'Funk',
    color: '#fb923c',
    description: '高密度な16分パルスを休符テーブルで彫刻的に削り出す',
    recommendedBpm: 108,
    cx: 0.36,
    cy: 0.56,
    rx: 0.14,
    ry: 0.14,
  },
  {
    id: 'jazz',
    nameJa: 'ジャズ',
    nameEn: 'Jazz',
    shortLabel: 'Jazz',
    color: '#fbbf24',
    description: '3連系（3/6/12）と位相の揺らぎが生むスウィング構造',
    recommendedBpm: 132,
    cx: 0.46,
    cy: 0.36,
    rx: 0.13,
    ry: 0.14,
  },
  {
    id: 'latin',
    nameJa: 'ラテン',
    nameEn: 'Latin',
    shortLabel: 'Latin',
    color: '#a3e635',
    description: 'ソン・クラーベ3-2のような2のべき乗と3の干渉構造',
    recommendedBpm: 116,
    cx: 0.52,
    cy: 0.54,
    rx: 0.13,
    ry: 0.14,
  },
  {
    id: 'flamenco',
    nameJa: 'フラメンコ',
    nameEn: 'Flamenco',
    shortLabel: 'Flamenco',
    color: '#f97316',
    description: '12拍コンパスの非対称アクセント（3・4・6の複合周期）',
    recommendedBpm: 124,
    cx: 0.62,
    cy: 0.42,
    rx: 0.13,
    ry: 0.14,
  },
  {
    id: 'african',
    nameJa: 'アフリカン',
    nameEn: 'African Polyrhythm',
    shortLabel: 'African',
    color: '#34d399',
    description: '3対4・5対4・5対6などの多層ポリリズム',
    recommendedBpm: 122,
    cx: 0.72,
    cy: 0.25,
    rx: 0.15,
    ry: 0.15,
  },
  {
    id: 'indian',
    nameJa: 'インド（ターラ）',
    nameEn: 'Indian Tala',
    shortLabel: 'Indian',
    color: '#c084fc',
    description: '5拍・7拍など奇数周期が織りなすターラ循環構造',
    recommendedBpm: 112,
    cx: 0.79,
    cy: 0.54,
    rx: 0.14,
    ry: 0.15,
  },
  {
    id: 'japanese',
    nameJa: '日本の伝統音楽',
    nameEn: 'Japanese Ma',
    shortLabel: 'JP Ma',
    color: '#e879f9',
    description: '雅楽・能・祭太鼓に宿る休符＝「間（ま）」の極端な活用',
    recommendedBpm: 84,
    cx: 0.56,
    cy: 0.82,
    rx: 0.18,
    ry: 0.14,
  },
  {
    id: 'dnb',
    nameJa: 'ドラムンベース',
    nameEn: 'Drum & Bass',
    shortLabel: 'DnB',
    color: '#60a5fa',
    description: '高速BPM・変則スネア・細かいブレイクと鋭い休符',
    recommendedBpm: 170,
    cx: 0.44,
    cy: 0.70,
    rx: 0.14,
    ry: 0.13,
  },
  {
    id: 'rite-of-spring',
    nameJa: '春の祭典',
    nameEn: 'Rite of Spring',
    shortLabel: 'Rite',
    color: '#ef4444',
    description: '不規則アクセント・異質周期の衝突・巨大LCM',
    recommendedBpm: 136,
    cx: 0.87,
    cy: 0.70,
    rx: 0.13,
    ry: 0.18,
  },
];

export const GENRE_BY_ID: Record<GenreId, GenreDefinition> = Object.fromEntries(
  GENRE_DEFINITIONS.map((g) => [g.id, g])
) as Record<GenreId, GenreDefinition>;

function isPow2(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Scores a pattern against each of the 12 genres using both mathematical cycle properties
 * and 2D feature-space proximity. Returns all matched genres plus the best primary genre.
 */
export function assignPatternGenres(pattern: RhythmPattern): {
  genres: GenreId[];
  primaryGenre: GenreId;
} {
  const { kick, snare, hat, inhibitA, lcm, features } = pattern;
  const periods = [kick.period, snare.period, hat.period];
  const allPeriods = inhibitA.enabled ? [...periods, inhibitA.period] : periods;

  const allPow2 = periods.every(isPow2);
  const has3 = allPeriods.some((p) => p % 3 === 0);
  const has5 = allPeriods.some((p) => p % 5 === 0);
  const has2or4 = periods.some((p) => p === 2 || p === 4);
  const hasFastPulse = periods.some((p) => p === 1 || p === 2);

  const scores: Record<GenreId, number> = {} as Record<GenreId, number>;

  for (const g of GENRE_DEFINITIONS) {
    const dx = (features.x - g.cx) / g.rx;
    const dy = (features.y - g.cy) / g.ry;
    const dist = Math.sqrt(dx * dx + dy * dy);
    // Base proximity score: 1.0 at center, drops smoothly outside ellipse
    let score = Math.max(0, 1.15 - dist * 0.65);

    // Musical / mathematical domain boosts & guards
    switch (g.id) {
      case 'techno-house':
        if (allPow2 && lcm <= 8 && features.inhibitRate < 0.25) score += 0.45;
        if (features.y > 0.42) score -= 0.6; // Strict separation from Hip-Hop
        break;
      case 'rock':
        if (allPow2 && lcm <= 12 && features.y >= 0.15 && features.y <= 0.55) score += 0.35;
        if (kick.period <= 4 && snare.period >= 2) score += 0.1;
        break;
      case 'hiphop':
        if (features.y >= 0.45 && features.x <= 0.48) score += 0.4;
        if (features.inhibitRate >= 0.25 || features.sparsity >= 0.35) score += 0.25;
        if (features.y < 0.32) score -= 0.7; // Strictly separate from House
        break;
      case 'funk':
        if (hasFastPulse && inhibitA.enabled && features.inhibitRate >= 0.18 && features.inhibitRate <= 0.65) {
          score += 0.42;
        }
        break;
      case 'jazz':
        if (has3 && lcm % 3 === 0 && features.x >= 0.28 && features.x <= 0.65) score += 0.38;
        break;
      case 'latin':
        if (has3 && has2or4 && features.syncopation >= 0.22) score += 0.38;
        break;
      case 'flamenco':
        if (lcm === 12 || (has3 && has2or4 && allPeriods.some((p) => p === 6 || p === 4))) {
          score += 0.35;
        }
        break;
      case 'african':
        if (features.coprimeScore >= 0.55 && features.x >= 0.5) score += 0.42;
        if (periods.includes(3) && periods.includes(4)) score += 0.25;
        if (periods.includes(5) && (periods.includes(3) || periods.includes(4))) score += 0.25;
        break;
      case 'indian':
        if (has5 || allPeriods.some((p) => p === 7)) score += 0.48;
        break;
      case 'japanese':
        if (features.sparsity >= 0.35 || features.inhibitRate >= 0.38) score += 0.45;
        if (features.y >= 0.65) score += 0.35;
        break;
      case 'dnb':
        if (hasFastPulse && features.syncopation >= 0.32 && features.y >= 0.42) score += 0.35;
        if (snare.period >= 3 && hat.period <= 2) score += 0.2;
        break;
      case 'rite-of-spring':
        if (lcm >= 20 || (has5 && has3 && has2or4)) score += 0.55;
        if (features.x >= 0.72) score += 0.28;
        break;
    }

    scores[g.id] = score;
  }

  const sorted = (Object.entries(scores) as [GenreId, number][]).sort(
    (a, b) => b[1] - a[1]
  );
  const primaryGenre = sorted[0][0];

  // Collect genres that exceed membership threshold (up to 3 overlapping genres)
  const genres = sorted
    .filter(([, s], idx) => idx === 0 || s >= 0.62)
    .slice(0, 3)
    .map(([id]) => id);

  return { genres, primaryGenre };
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Andrew's monotone chain convex hull in 2D for drawing smooth genre cluster boundaries.
 */
export function computeConvexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 2) return points.slice();
  const pts = points
    .slice()
    .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

  const cross = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point2D[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}
