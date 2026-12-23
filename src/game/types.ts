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

export type InputDevice = 'keyboard' | 'gamepad';

export type ThrowBreakType = '1' | '2' | '1+2';

export type SetFormat = 'ft2' | 'ft3' | 'ft5' | 'endless';

export type RimFlashKind = 'none' | 'guard' | 'parry' | 'break' | 'counter' | 'just';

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
  | 'lp'          // 1 (J)
  | 'lp_chain'    // 1,1 (J->J)
  | 'lp_rp'       // 1,2 (J->K)
  | 'rp'          // 2 (K)
  | 'rp_chain'    // 2,1 (K->J)
  | 'lk'          // 3 (U)
  | 'lk_chain'    // 3,4 (U->I)
  | 'rk'          // 4 (I)
  | 'fwd_rp'      // f+2 Launcher / Power Mid
  | 'back_rp'     // b+2 Counter Hook / Safe Mid
  | 'crouch_lk'   // d+3 Low Sweep
  | 'crouch_rk'   // d+4 Quick Low Poke
  | 'ws_rp'       // WS+2 While Standing Launcher
  | 'ws_rk'       // WS+4 While Standing Mid Punish
  | 'ff_rk'       // f,f+4 Dash Knee / Mid Approach
  | 'cd_rp'       // f,n,d,df+2 Crouch-Dash Upper (Electric Just-Frame!)
  | 'throw_13'    // 1+3 Left Throw (Break 1)
  | 'throw_24'    // 2+4 Right Throw (Break 2)
  | 'throw_12'    // 1+2 Steel Command Throw (Break 1+2)
  | 'special_34'; // 3+4 Homing / Signature Special

export interface MoveDefinition {
  slot: MoveSlot;
  name: string;
  input: string;
  notation: string; // Authentic Tekken notation (e.g. f,n,d,df+2, WS+4, 1+3)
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
  throwBreak?: ThrowBreakType;
  pose: PoseStyle;
  note?: string;
}

export interface InputHistoryEntry {
  dir: number;     // numpad 1..9 (5 = neutral, 8 = sidestep)
  buttons: number; // bitmask: 1=LP, 2=RP, 4=LK, 8=RK
  frames: number;
  tag?: string;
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
  outcome: 'HIT' | 'BLOCK' | 'COUNTER' | 'PUNISH' | 'EVADE' | 'DUCK' | 'THROW' | 'TECH' | 'LOW PARRY' | 'JUST';
  damage: number;
  isUnsafe?: boolean;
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
  p1CrouchDash: boolean;
  throwTechPrompt: boolean;
  throwTechDefender: 'p1' | 'p2' | null;
  throwBreakRequired: ThrowBreakType;
  winner: 'p1' | 'p2' | 'draw' | null;
  distance: number;
  onlineRole: OnlineRole | null;
  onlinePingMs: number | null;
  p1InputHistory: InputHistoryEntry[];
  p2InputHistory: InputHistoryEntry[];
  p1Device: InputDevice;
  p2Device: InputDevice;
  gamepadCount: number;
  slowMoActive: boolean;
  setFormat: SetFormat;
  p1SetWins: number;
  p2SetWins: number;
}

export type OnlineRole = 'p1' | 'p2';
export type OnlineRoomPhase = 'waiting' | 'lobby' | 'between_games' | 'in_match';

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
  setFormat: SetFormat;
  p1SetWins: number;
  p2SetWins: number;
  gameNumber: number;
  lastWinnerSlot: OnlineRole | null;
  counterpickBy: OnlineRole | null;
  swappedSides: boolean;
}

export interface OnlineInputState {
  moveAxisX: number;
  moveAxisZ: number;
  holdingBack: boolean;
  holdingFwd: boolean;
  holdingCrouch: boolean;
  wantDashBack?: boolean;
  wantDashFwd?: boolean;
  wantCrouchDash?: boolean;
  moveSlot?: MoveSlot | null;
  isJustFrame?: boolean;
  throwBreak?: boolean;
  throwBreakBtn?: ThrowBreakType | 'any';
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
  moveJustFrame: boolean;
  hitstunFrames: number;
  blockstunFrames: number;
  dashFrames: number;
  crouchDashFrames: number;
  sidestepFrames: number;
  sidestepSign: 1 | -1;
  moveAxisX: number;
  holdingBack: boolean;
  holdingCrouch: boolean;
  comboCount: number;
  comboDamage: number;
  lastFrameReadout: FrameReadout | null;
  rimFlashKind: RimFlashKind;
  rimFlashFrames: number;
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
  pendingThrowBreak: ThrowBreakType;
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
