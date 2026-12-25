export type TrackId = 'kick' | 'snare' | 'hat';

export type GenreId =
  | 'techno-house'
  | 'rock'
  | 'hiphop'
  | 'funk'
  | 'jazz'
  | 'latin'
  | 'flamenco'
  | 'african'
  | 'indian'
  | 'japanese'
  | 'dnb'
  | 'rite-of-spring';

export type PhaseMode = 'zero' | 'backbeat' | 'poly';

export type SwitchMode = 'hard-reset' | 'free-run';

export type PlaybackMode = 'single' | 'macro';

export type MacroAutoMode = 'off' | 'musical-arc' | 'gentle-drift';

export type MusicalArcStage = 'establish' | 'tension' | 'climax' | 'break';

export type ZoneLetter = 'A' | 'B' | 'C' | 'D';

export type FormTemplateId =
  | 'aba'
  | 'aab'
  | 'ababc'
  | 'abacada'
  | 'abcba'
  | 'abcdcba';

export interface FormTemplateDefinition {
  id: FormTemplateId;
  category: 'ternary' | 'odd' | 'palindrome';
  categoryLabel: string;
  name: string;
  sequence: ZoneLetter[];
  requiredLetters: ZoneLetter[];
  description: string;
}

export type StepDivision = '16th' | '8th' | 'triplet';

export interface TrackTurntable {
  period: number;
  phase: number;
}

export interface InhibitTurntable {
  enabled: boolean;
  period: number;
  phase: number;
}

export interface LiveInhibitConfig extends InhibitTurntable {
  /** 0 = pass-through, 1..99 = ghost attenuation, 100 = full mute */
  strength: number;
}

export interface AccentConfig {
  enabled: boolean;
  period: number;
  phase: number;
  /** 0..100: dynamic contrast between accented (100%) and normal hits */
  strength: number;
  /** Automatically avoids colliding phase with −A when possible */
  autoAvoidRest: boolean;
}

export interface PatternFeatures {
  /** Normalized 2D X coordinate [0..1]: Asymmetry & Polyrhythm */
  x: number;
  /** Normalized 2D Y coordinate [0..1]: Rest (Ma) & Syncopation */
  y: number;
  oddFactorScore: number;
  coprimeScore: number;
  logLcm: number;
  inhibitRate: number;
  syncopation: number;
  sparsity: number;
  density: number;
  ioiVariance: number;
}

export interface RhythmPattern {
  id: string;
  kick: TrackTurntable;
  snare: TrackTurntable;
  hat: TrackTurntable;
  inhibitA: InhibitTurntable;
  lcm: number;
  features: PatternFeatures;
  genres: GenreId[];
  primaryGenre: GenreId;
}

export interface GeneratorOptions {
  maxN: number;
  includeRest: boolean;
  dedupePermutations: boolean;
  phaseMode: PhaseMode;
}

export interface GenreDefinition {
  id: GenreId;
  nameJa: string;
  nameEn: string;
  shortLabel: string;
  color: string;
  description: string;
  recommendedBpm: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface TrackStepState {
  rawHit: boolean;
  inhibited: boolean;
  accented: boolean;
  velocity: number; // 0..1 (accented hits reach 1.0; normal hits have headroom when accent is enabled)
  status: 'accent' | 'hit' | 'ghost' | 'muted' | 'rest';
}

export interface EvaluatedStep {
  stepIndex: number;
  zoneId?: string;
  zoneSlotIndex?: number;
  zoneName?: string;
  zoneColor?: string;
  zoneStep?: number;
  isZoneBoundary?: boolean;
  tracks: Record<TrackId, TrackStepState>;
  inhibitAHit: boolean;
  inhibitBHit: boolean;
  /** True ONLY when Accent fires AND does NOT collide with −A or −B */
  accentHit: boolean;
  /** True if Accent raw trigger collided with −A/−B and was suppressed */
  accentSuppressedByRest?: boolean;
  /** Normalized turntable needle angles [0..1) */
  angles: {
    kick: number;
    snare: number;
    hat: number;
    inhibitA: number;
    inhibitB: number;
    accent: number;
  };
}

/**
 * One reusable musical slot (A, B, C, or D) referenced by Form Templates.
 * Holds an immutable `anchor` point on the 2D map plus the current `live` adjacent neighbor.
 */
export interface ZoneSlotConfig {
  letter: ZoneLetter;
  color: string;
  length: number;
  anchor: RhythmPattern;
  live: RhythmPattern;
}

export type ZoneBank = Record<ZoneLetter, ZoneSlotConfig>;

/**
 * Unrolled concrete slot in the Parent Turntable sequence (e.g. A, B, A, C, A, D, A).
 */
export interface UnrolledParentSlot {
  slotIndex: number;
  letter: ZoneLetter;
  color: string;
  length: number;
  pattern: RhythmPattern;
}

export interface MacroCycleAnalysis {
  totalZoneLength: number;
  macroLcm: number;
  macroRepeats: number;
  angleModulus: number;
  switchMode: SwitchMode;
  trackRepeats: {
    kick: number;
    snare: number;
    hat: number;
    inhibitA: number;
    accent: number;
  };
  steps: EvaluatedStep[];
  truncatedForDisplay: boolean;
}

export interface MidiConfig {
  enabled: boolean;
  outputId: string | null;
  channel: number; // 1..16
  notes: Record<TrackId, number>;
  inhibitNoteEnabled: boolean;
  inhibitNote: number;
  baseVelocity: number; // 1..127
  gateMs: number; // 15..250
  clockEnabled: boolean;
}

export interface MidiLogEntry {
  id: number;
  timestamp: number;
  type: 'note' | 'clock' | 'system';
  summary: string;
  channel?: number;
  note?: number;
  velocity?: number;
}
