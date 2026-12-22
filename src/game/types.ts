export type GamePhase =
  | 'TITLE'
  | 'SELECT'
  | 'ROUND_INTRO'
  | 'FIGHTING'
  | 'ROUND_END'
  | 'MATCH_END'
  | 'PAUSED';

export type GameMode = 'duel' | 'training' | 'online' | 'local2p';

export type AiDifficulty = 'rookie' | 'fighter' | 'master';

export type TrainingDummy = 'stand' | 'guard' | 'crouch' | 'sparring';

export type StageId =
  | 'spire'
  | 'courtyard'
  | 'twilight'
  | 'dojo'
  | 'glacier'
  | 'foundry'
  | 'oasis'
  | 'harbor';

export type StageTheme =
  | 'city'
  | 'courtyard'
  | 'twilight'
  | 'torii'
  | 'ice'
  | 'foundry'
  | 'desert'
  | 'harbor';

export type HitHeight = 'HIGH' | 'MID' | 'LOW' | 'THROW';

export type HeadgearStyle =
  | 'headband'
  | 'spiky'
  | 'visor'
  | 'bun'
  | 'hood'
  | 'crown'
  | 'helmet'
  | 'mask'
  | 'mohawk'
  | 'cap';

export type GauntletStyle = 'standard' | 'heavy' | 'twin' | 'slim';

export type PoseStyle =
  | 'jab'
  | 'cross'
  | 'hook'
  | 'straight_heavy'
  | 'high_kick'
  | 'roundhouse'
  | 'low_sweep'
  | 'low_poke'
  | 'uppercut'
  | 'backfist'
  | 'spin_kick'
  | 'throw_grab'
  | 'knee_strike';

export type MoveSlot =
  | 'lp'          // J (1)
  | 'lp_chain'    // J -> J (1,1)
  | 'lp_rp'       // J -> K (1,2)
  | 'rp'          // K (2)
  | 'rp_chain'    // K -> J (2,1)
  | 'lk'          // U (3)
  | 'lk_chain'    // U -> I (3,4)
  | 'rk'          // I (4)
  | 'fwd_rp'      // D + K (f+2 Launcher / Power Mid)
  | 'back_rp'     // A + K (b+2 Counter Hook / Armor Blow)
  | 'crouch_lk'   // Space + U (d+3 Low Sweep)
  | 'crouch_rk'   // Space + I (d+4 Low Poke)
  | 'throw_12'    // J + K (1+2 Throw!)
  | 'special_34'; // U + I (3+4 Homing / Signature Special!)

export interface MoveDefinition {
  slot: MoveSlot;
  name: string;
  input: string;
  height: HitHeight;
  startup: number; // frames at 60fps
  active: number;
  recovery: number;
  onHit: number;
  onBlock: number;
  onCounterHit?: number;
  damage: number;
  range: number;
  trackingWidth: number;
  homing?: boolean;
  launches?: boolean;
  launchVelY?: number;
  knockdown?: boolean;
  pushbackHit: number;
  pushbackBlock: number;
  stepForward: number;
  chainFrom?: MoveSlot[];
  chainWindowStart?: number;
  hitstop: number;
  isSteelHand?: boolean;
  pose: PoseStyle;
  note?: string;
}

export interface StageConfig {
  id: StageId;
  name: string;
  shortName: string;
  theme: StageTheme;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  floorBase: string;
  floorLine: string;
  trimColor: string;
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  pillarColor: string;
  accentGlow: string;
}

export interface FighterPalette {
  bodyMatte: string;
  bodyAccent: string;
  trimColor: string;
  skinTone: string;
  steelColor: string;
  sashColor: string;
  hairColor: string;
  headgear: HeadgearStyle;
  gauntlet: GauntletStyle;
  scale?: number;
}

export interface CharacterProfile {
  id: string;
  name: string;
  title: string;
  style: string;
  archetype: 'All-Rounder' | 'Rushdown' | 'Grappler' | 'Striker' | 'Counter' | 'Mixup' | 'Heavy' | 'Evasive';
  origin: string;
  maxHp: number;
  walkSpeed: number;
  sidestepSpeed: number;
  dashSpeed: number;
  palette: FighterPalette;
  moves: Record<MoveSlot, MoveDefinition>;
  moveListOrder: MoveSlot[];
}

export interface FrameReadout {
  moveName: string;
  input: string;
  height: HitHeight;
  startup: number;
  advantage: number;
  outcome: 'HIT' | 'BLOCK' | 'COUNTER' | 'PUNISH' | 'EVADE' | 'DUCK' | 'THROW' | 'TECH';
  damage: number;
}

export interface HudState {
  phase: GamePhase;
  mode: GameMode;
  stageId: StageId;
  difficulty: AiDifficulty;
  trainingDummy: TrainingDummy;
  p1CharId: string;
  p2CharId: string;
  roundNumber: number;
  p1Rounds: number;
  p2Rounds: number;
  p1Hp: number;
  p1MaxHp: number;
  p1TrailHp: number;
  p2Hp: number;
  p2MaxHp: number;
  p2TrailHp: number;
  timer: number;
  bannerText: string;
  bannerSub: string;
  p1Combo: number;
  p1ComboDmg: number;
  p2Combo: number;
  p2ComboDmg: number;
  calloutText: string;
  calloutSide: 'p1' | 'p2' | null;
  calloutTone: 'gold' | 'crimson' | 'sky' | 'emerald';
  calloutKey: number;
  p1Frame: FrameReadout | null;
  p2Frame: FrameReadout | null;
  p1MoveName: string;
  p1Ducking: boolean;
  p1Guarding: boolean;
  throwTechPrompt: boolean;
  throwTechDefender: 'p1' | 'p2' | null;
  winner: 'p1' | 'p2' | 'draw' | null;
  distance: number;
  onlineRole: OnlineRole | null;
  onlinePingMs: number | null;
}

export type OnlineRole = 'p1' | 'p2';
export type OnlineRoomPhase = 'waiting' | 'lobby' | 'in_match';

export interface OnlineLobbyState {
  roomCode: string;
  phase: OnlineRoomPhase;
  you: OnlineRole;
  p1Connected: boolean;
  p2Connected: boolean;
  p1Name: string;
  p2Name: string;
  p1CharId: string;
  p2CharId: string;
  stageId: StageId;
  p1Ready: boolean;
  p2Ready: boolean;
  p1Rematch: boolean;
  p2Rematch: boolean;
}

export interface OnlineInputState {
  moveAxisX: number;
  moveAxisZ: number;
  holdingBack: boolean;
  holdingFwd: boolean;
  holdingCrouch: boolean;
  wantDashBack?: boolean;
  wantDashFwd?: boolean;
  moveSlot?: MoveSlot | null;
  throwBreak?: boolean;
}

export interface OnlineFighterSnapshot {
  x: number;
  y: number;
  z: number;
  facingYaw: number;
  hp: number;
  trailHp: number;
  vy: number;
  airborne: boolean;
  airSpin: number;
  knockdownFrames: number;
  wakeupFrames: number;
  juggleHits: number;
  moveSlot: MoveSlot | null;
  moveFrame: number;
  hitstunFrames: number;
  blockstunFrames: number;
  dashFrames: number;
  sidestepFrames: number;
  sidestepSign: 1 | -1;
  moveAxisX: number;
  holdingBack: boolean;
  holdingCrouch: boolean;
  comboCount: number;
  comboDamage: number;
  lastFrameReadout: FrameReadout | null;
}

export interface OnlineMatchSnapshot {
  phase: GamePhase;
  roundNumber: number;
  p1Rounds: number;
  p2Rounds: number;
  timerFrames: number;
  bannerText: string;
  bannerSub: string;
  winner: 'p1' | 'p2' | 'draw' | null;
  calloutText: string;
  calloutSide: 'p1' | 'p2' | null;
  calloutTone: 'gold' | 'crimson' | 'sky' | 'emerald';
  calloutKey: number;
  pendingThrowDefender: 'p1' | 'p2' | null;
  p1: OnlineFighterSnapshot;
  p2: OnlineFighterSnapshot;
  fx?: {
    x: number;
    y: number;
    z: number;
    color: string;
    count: number;
  } | null;
}

