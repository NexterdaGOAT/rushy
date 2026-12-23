import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArenaHandle, createArena } from './arena';
import { applyFighterPose, createFighterRig, FighterRig } from './fighterRig';
import { ARENA_RADIUS, FIXED_DT, STAGES } from './moves';
import { getCharacterById } from './roster';
import { combatSound } from './sound';
import {
  BTN_1,
  BTN_2,
  BTN_3,
  BTN_4,
  composeNumpadDir,
  FighterInputBuffer,
  GamepadRead,
  readGamepads,
} from './inputEngine';
import { LimbTrailPool } from './ribbonTrail';
import {
  AiDifficulty,
  CharacterProfile,
  FrameReadout,
  GameMode,
  GamePhase,
  HudState,
  InputDevice,
  MoveDefinition,
  MoveSlot,
  OnlineFighterSnapshot,
  OnlineInputState,
  OnlineMatchSnapshot,
  OnlineRole,
  RimFlashKind,
  SetFormat,
  StageId,
  ThrowBreakType,
  TrainingDummy,
} from './types';

interface FighterState {
  id: 'p1' | 'p2';
  character: CharacterProfile;
  pos: THREE.Vector3;
  facingYaw: number;
  hp: number;
  trailHp: number;
  vy: number;
  airborne: boolean;
  airSpin: number;
  knockdownFrames: number;
  wakeupFrames: number;
  juggleHits: number;

  move: MoveDefinition | null;
  moveFrame: number;
  moveConnected: boolean;
  moveEvaded: boolean;
  moveDucked: boolean;
  moveWhiffed: boolean;
  moveJustFrame: boolean;
  bufferedSlot: MoveSlot | null;
  bufferTimer: number;

  hitstunFrames: number;
  blockstunFrames: number;
  dashFrames: number;
  crouchDashFrames: number;
  dashDir: THREE.Vector3;
  sidestepFrames: number;
  sidestepSign: 1 | -1;

  rimFlashKind: RimFlashKind;
  rimFlashFrames: number;

  moveAxisX: number;
  moveAxisZ: number;
  holdingBack: boolean;
  holdingFwd: boolean;
  holdingCrouch: boolean;
  wantDashBack: boolean;
  wantDashFwd: boolean;
  wantCrouchDash: boolean;

  comboCount: number;
  comboDamage: number;
  lastFrameReadout: FrameReadout | null;
  rig: FighterRig;
}

interface PendingThrow {
  attackerId: 'p1' | 'p2';
  defenderId: 'p1' | 'p2';
  move: MoveDefinition;
  breakType: ThrowBreakType;
  framesLeft: number;
}

interface HitFx {
  ring: THREE.Mesh;
  sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }>;
  life: number;
  maxLife: number;
}

interface RushEngineCallbacks {
  onHud: (hud: HudState) => void;
  onLocalInput?: (input: OnlineInputState) => void;
  onStateSync?: (snapshot: OnlineMatchSnapshot) => void;
  onMatchEnd?: (winner: 'p1' | 'p2') => void;
}

// Pre-allocated math helpers
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const CHORD_WINDOW_MS = 85; // ~5 frames at 60fps for J+K throw & U+I special!

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class Rush3DEngine {
  private container: HTMLElement;
  private callbacks: RushEngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private arena: ArenaHandle;

  private p1: FighterState;
  private p2: FighterState;
  private p1Trails: LimbTrailPool;
  private p2Trails: LimbTrailPool;
  private fxPool: HitFx[] = [];
  private fxGeoRing: THREE.TorusGeometry;
  private fxGeoSpark: THREE.BoxGeometry;

  private phase: GamePhase = 'TITLE';
  private mode: GameMode = 'duel';
  private stageId: StageId = 'spire';
  private difficulty: AiDifficulty = 'fighter';
  private trainingDummy: TrainingDummy = 'stand';

  private roundNumber = 1;
  private p1Rounds = 0;
  private p2Rounds = 0;
  private setFormat: SetFormat = 'ft3';
  private p1SetWins = 0;
  private p2SetWins = 0;
  private matchEndReported = false;
  private timerFrames = 60 * 60;
  private phaseTimerFrames = 0;
  private bannerText = '';
  private bannerSub = '';
  private winner: 'p1' | 'p2' | 'draw' | null = null;

  private calloutText = '';
  private calloutSide: 'p1' | 'p2' | null = null;
  private calloutTone: 'gold' | 'crimson' | 'sky' | 'emerald' = 'gold';
  private calloutKey = 0;
  private calloutClearFrames = 0;

  private pendingThrow: PendingThrow | null = null;

  private hitstopFrames = 0;
  private screenShake = 0;
  private timeScale = 1.0;
  private slowMoTimer = 0;
  private camZoomPunch = 0;
  private camFovPunch = 0;
  private simTime = 0;
  private accumulator = 0;
  private lastRafTime = 0;
  private frameId = 0;
  private isTimeoutId = false;
  private disposed = false;
  private hudThrottle = 0;

  private camAngle = Math.PI / 2;
  private camDist = 6.2;
  private camCurrentPos = new THREE.Vector3(0, 2.3, 6.2);
  private camCurrentLook = new THREE.Vector3(0, 1.1, 0);

  // Online multiplayer sync state
  private onlineRole: OnlineRole | null = null;
  private onlinePingMs: number | null = null;
  private remoteInput: OnlineInputState = {
    moveAxisX: 0,
    moveAxisZ: 0,
    holdingBack: false,
    holdingFwd: false,
    holdingCrouch: false,
  };
  private pendingRemoteDashBack = false;
  private pendingRemoteDashFwd = false;
  private pendingRemoteCrouchDash = false;
  private pendingRemoteJustFrame = false;
  private pendingFxSync: OnlineMatchSnapshot['fx'] = null;
  private stateSyncTimer = 0;
  private inputSendTimer = 0;
  private lastInputSig = '';
  private remoteTargetP1 = new THREE.Vector3(-1.65, 0, 0);
  private remoteTargetP2 = new THREE.Vector3(1.65, 0, 0);

  // Input + Motion Buffers + Gamepads
  private p1Buffer = new FighterInputBuffer();
  private p2Buffer = new FighterInputBuffer();
  private gamepadCount = 0;
  private lastPad1: GamepadRead | null = null;
  private lastPad2: GamepadRead | null = null;
  private p1Device: InputDevice = 'keyboard';
  private p2Device: InputDevice = 'keyboard';
  private p1PadBtnMask = 0;
  private p2PadBtnMask = 0;
  private p1KbdBtnMask = 0;
  private p2KbdBtnMask = 0;

  private keys = new Set<string>();
  private heldCodes = new Set<string>();
  private touchMoveBack = false;
  private touchMoveFwd = false;
  private touchCrouch = false;
  private touchStepSide: -1 | 0 | 1 = 0;
  private queuedDashBack = false;
  private queuedDashFwd = false;
  private queuedCrouchDash = false;
  private recentButtonTimes = new Map<'lp' | 'rp' | 'lk' | 'rk', number>();
  private chordTimer: number | null = null;
  private pendingSingleBtn: 'lp' | 'rp' | 'lk' | 'rk' | null = null;

  // Independent P2 input state for Local 2P mode
  private p2QueuedDashBack = false;
  private p2QueuedDashFwd = false;
  private p2QueuedCrouchDash = false;
  private p2RecentButtonTimes = new Map<'lp' | 'rp' | 'lk' | 'rk', number>();
  private p2ChordTimer: number | null = null;
  private p2PendingSingleBtn: 'lp' | 'rp' | 'lk' | 'rk' | null = null;

  // AI brain state
  private aiDecisionTimer = 0;
  private aiAction: 'approach' | 'retreat' | 'idle' | 'sidestep' | 'crouch' | 'attack' = 'idle';
  private aiSidestepDir: 1 | -1 = 1;
  private aiIntendedSlot: MoveSlot | null = null;
  private aiChainQueued: MoveSlot | null = null;

  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  constructor(container: HTMLElement, callbacks: RushEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(320, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const initialStage = STAGES[this.stageId];
    this.scene.background = new THREE.Color(initialStage.skyBottom);
    this.fog = new THREE.FogExp2(initialStage.fogColor, initialStage.fogDensity);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 160);
    this.camera.position.copy(this.camCurrentPos);

    this.keyLight = new THREE.DirectionalLight(initialStage.keyColor, initialStage.keyIntensity);
    this.keyLight.position.set(6, 11, 7);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -8;
    this.keyLight.shadow.camera.right = 8;
    this.keyLight.shadow.camera.top = 8;
    this.keyLight.shadow.camera.bottom = -8;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 30;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.hemiLight = new THREE.HemisphereLight(
      initialStage.hemiSky,
      initialStage.hemiGround,
      initialStage.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(initialStage.rimColor, initialStage.rimIntensity);
    this.rimLight.position.set(-6, 5, -7);
    this.scene.add(this.rimLight);

    this.arena = createArena(this.renderer, initialStage);
    this.scene.add(this.arena.group);

    const p1Char = getCharacterById('kai');
    const p2Char = getCharacterById('reno');
    const p1Rig = createFighterRig(p1Char.palette);
    const p2Rig = createFighterRig(p2Char.palette);
    this.scene.add(p1Rig.root);
    this.scene.add(p2Rig.root);

    this.p1 = this.createFighterState('p1', p1Char, -1.65, p1Rig);
    this.p2 = this.createFighterState('p2', p2Char, 1.65, p2Rig);
    this.p1Trails = new LimbTrailPool(this.scene);
    this.p2Trails = new LimbTrailPool(this.scene);

    this.fxGeoRing = new THREE.TorusGeometry(0.28, 0.032, 6, 20);
    this.fxGeoSpark = new THREE.BoxGeometry(0.055, 0.055, 0.24);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.boundResize = () => this.resize();
    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);
    this.boundContextLost = (e) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.boundContextRestored = () => {
      this.startLoop();
    };

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);

    this.syncTransforms();
    this.emitHud();
    this.startLoop();
  }

  private createFighterState(
    id: 'p1' | 'p2',
    character: CharacterProfile,
    x: number,
    rig: FighterRig,
  ): FighterState {
    return {
      id,
      character,
      pos: new THREE.Vector3(x, 0, 0),
      facingYaw: id === 'p1' ? Math.PI / 2 : -Math.PI / 2,
      hp: character.maxHp,
      trailHp: character.maxHp,
      vy: 0,
      airborne: false,
      airSpin: 0,
      knockdownFrames: 0,
      wakeupFrames: 0,
      juggleHits: 0,
      move: null,
      moveFrame: 0,
      moveConnected: false,
      moveEvaded: false,
      moveDucked: false,
      moveWhiffed: false,
      moveJustFrame: false,
      bufferedSlot: null,
      bufferTimer: 0,
      hitstunFrames: 0,
      blockstunFrames: 0,
      dashFrames: 0,
      crouchDashFrames: 0,
      dashDir: new THREE.Vector3(),
      sidestepFrames: 0,
      sidestepSign: 1,
      rimFlashKind: 'none',
      rimFlashFrames: 0,
      moveAxisX: 0,
      moveAxisZ: 0,
      holdingBack: false,
      holdingFwd: false,
      holdingCrouch: false,
      wantDashBack: false,
      wantDashFwd: false,
      wantCrouchDash: false,
      comboCount: 0,
      comboDamage: 0,
      lastFrameReadout: null,
      rig,
    };
  }

  public setCharacters(p1Id: string, p2Id: string): void {
    const nextP1 = getCharacterById(p1Id);
    const nextP2 = getCharacterById(p2Id);

    if (this.p1.character.id !== nextP1.id) {
      this.scene.remove(this.p1.rig.root);
      this.p1.rig.dispose();
      const newRig = createFighterRig(nextP1.palette);
      this.scene.add(newRig.root);
      this.p1.rig = newRig;
      this.p1.character = nextP1;
      this.p1.hp = nextP1.maxHp;
      this.p1.trailHp = nextP1.maxHp;
    }

    if (this.p2.character.id !== nextP2.id) {
      this.scene.remove(this.p2.rig.root);
      this.p2.rig.dispose();
      const newRig = createFighterRig(nextP2.palette);
      this.scene.add(newRig.root);
      this.p2.rig = newRig;
      this.p2.character = nextP2;
      this.p2.hp = nextP2.maxHp;
      this.p2.trailHp = nextP2.maxHp;
    }

    this.syncTransforms();
    this.emitHud();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === 'SELECT' || phase === 'TITLE') {
      this.pendingThrow = null;
      this.resetPositions();
    }
    this.emitHud();
  }

  private resetPositions(): void {
    this.p1.pos.set(-1.65, 0, 0);
    this.p2.pos.set(1.65, 0, 0);
    this.camAngle = Math.PI / 2;
    this.resetFighterCombatState(this.p1);
    this.resetFighterCombatState(this.p2);
    this.p1.hp = this.p1.character.maxHp;
    this.p1.trailHp = this.p1.character.maxHp;
    this.p2.hp = this.p2.character.maxHp;
    this.p2.trailHp = this.p2.character.maxHp;
    this.pendingThrow = null;
    this.calloutText = '';
    this.calloutSide = null;
    this.hitstopFrames = 0;
    this.screenShake = 0;
    this.timeScale = 1.0;
    this.slowMoTimer = 0;
    this.camZoomPunch = 0;
    this.camFovPunch = 0;
    this.p1Buffer.reset();
    this.p2Buffer.reset();
    this.p1Trails.clear();
    this.p2Trails.clear();
  }

  private resetFighterCombatState(f: FighterState): void {
    f.vy = 0;
    f.airborne = false;
    f.airSpin = 0;
    f.knockdownFrames = 0;
    f.wakeupFrames = 0;
    f.juggleHits = 0;
    f.move = null;
    f.moveFrame = 0;
    f.moveConnected = false;
    f.moveEvaded = false;
    f.moveDucked = false;
    f.moveWhiffed = false;
    f.moveJustFrame = false;
    f.bufferedSlot = null;
    f.bufferTimer = 0;
    f.hitstunFrames = 0;
    f.blockstunFrames = 0;
    f.dashFrames = 0;
    f.crouchDashFrames = 0;
    f.sidestepFrames = 0;
    f.rimFlashKind = 'none';
    f.rimFlashFrames = 0;
    f.comboCount = 0;
    f.comboDamage = 0;
  }

  public setSetState(format: SetFormat, p1Wins: number, p2Wins: number): void {
    this.setFormat = format;
    this.p1SetWins = p1Wins;
    this.p2SetWins = p2Wins;
    this.emitHud();
  }

  public swapSidesLocal(): void {
    const tmpP1 = this.p1.character.id;
    const tmpP2 = this.p2.character.id;
    const tmpW = this.p1SetWins;
    this.p1SetWins = this.p2SetWins;
    this.p2SetWins = tmpW;
    this.setCharacters(tmpP2, tmpP1);
  }

  public setStage(stageId: StageId): void {
    this.stageId = stageId;
    const cfg = STAGES[stageId];
    this.scene.background = new THREE.Color(cfg.skyBottom);
    this.fog.color.set(cfg.fogColor);
    this.fog.density = cfg.fogDensity;
    this.keyLight.color.set(cfg.keyColor);
    this.keyLight.intensity = cfg.keyIntensity;
    this.hemiLight.color.set(cfg.hemiSky);
    this.hemiLight.groundColor.set(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.rimLight.color.set(cfg.rimColor);
    this.rimLight.intensity = cfg.rimIntensity;
    this.arena.applyStage(cfg);
    this.emitHud();
  }

  public setDifficulty(diff: AiDifficulty): void {
    this.difficulty = diff;
    this.emitHud();
  }

  public setTrainingDummy(dummy: TrainingDummy): void {
    this.trainingDummy = dummy;
    this.emitHud();
  }

  public startMatch(mode: GameMode): void {
    combatSound.unlock();
    this.mode = mode;
    if (mode !== 'online') {
      this.onlineRole = null;
    }
    this.roundNumber = 1;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.matchEndReported = false;
    this.winner = null;
    this.resetPositions();
    this.timerFrames = 60 * 60;
    this.p1.lastFrameReadout = null;
    this.p2.lastFrameReadout = null;

    if (mode === 'training') {
      this.phase = 'FIGHTING';
      this.bannerText = '';
      this.bannerSub = '';
      combatSound.playRoundGong(false);
    } else {
      this.phase = 'ROUND_INTRO';
      this.phaseTimerFrames = 86;
      this.bannerText = 'ROUND 1';
      this.bannerSub = `${this.p1.character.name} vs ${this.p2.character.name}`;
      combatSound.playRoundGong(false);
    }
    if (this.mode === 'online' && this.onlineRole === 'p1') {
      this.emitStateSnapshot();
    }
    this.emitHud();
  }

  public startOnlineMatch(
    role: OnlineRole,
    p1CharId: string,
    p2CharId: string,
    stageId: StageId,
  ): void {
    this.onlineRole = role;
    this.setStage(stageId);
    this.setCharacters(p1CharId, p2CharId);
    this.remoteInput = {
      moveAxisX: 0,
      moveAxisZ: 0,
      holdingBack: false,
      holdingFwd: false,
      holdingCrouch: false,
    };
    this.pendingRemoteDashBack = false;
    this.pendingRemoteDashFwd = false;
    this.pendingRemoteCrouchDash = false;
    this.pendingRemoteJustFrame = false;
    this.lastInputSig = '';
    this.stateSyncTimer = 0;
    this.inputSendTimer = 0;
    this.startMatch('online');
    this.camAngle = role === 'p2' ? -Math.PI / 2 : Math.PI / 2;
    this.remoteTargetP1.copy(this.p1.pos);
    this.remoteTargetP2.copy(this.p2.pos);
  }

  public setOnlinePing(ms: number | null): void {
    this.onlinePingMs = ms;
  }

  public clearOnlineMode(): void {
    this.onlineRole = null;
    this.onlinePingMs = null;
    if (this.mode === 'online') {
      this.mode = 'duel';
    }
  }

  public applyRemoteInput(input: OnlineInputState): void {
    if (this.mode !== 'online' || this.onlineRole !== 'p1') return;
    this.remoteInput = input;
    if (input.wantDashBack) this.pendingRemoteDashBack = true;
    if (input.wantDashFwd) this.pendingRemoteDashFwd = true;
    if (input.wantCrouchDash) this.pendingRemoteCrouchDash = true;
    if (input.isJustFrame) this.pendingRemoteJustFrame = true;
    if (input.throwBreak && this.pendingThrow && this.pendingThrow.defenderId === 'p2') {
      this.attemptBreakThrow('p2', input.throwBreakBtn ?? 'any');
      return;
    }
    if (input.moveSlot && this.phase === 'FIGHTING') {
      this.queueSlot(this.p2, input.moveSlot, Boolean(input.isJustFrame));
    }
  }

  public applyRemoteSnapshot(snap: OnlineMatchSnapshot): void {
    if (this.mode !== 'online' || this.onlineRole !== 'p2') return;
    const prevCalloutKey = this.calloutKey;
    const prevPhase = this.phase;

    this.phase = snap.phase;
    this.roundNumber = snap.roundNumber;
    this.p1Rounds = snap.p1Rounds;
    this.p2Rounds = snap.p2Rounds;
    this.timerFrames = snap.timerFrames;
    this.bannerText = snap.bannerText;
    this.bannerSub = snap.bannerSub;
    this.winner = snap.winner;
    this.calloutText = snap.calloutText;
    this.calloutSide = snap.calloutSide;
    this.calloutTone = snap.calloutTone;
    this.calloutKey = snap.calloutKey;
    if (snap.calloutKey !== prevCalloutKey) {
      this.calloutClearFrames = 56;
    }

    if (snap.pendingThrowDefender) {
      this.pendingThrow = {
        attackerId: snap.pendingThrowDefender === 'p1' ? 'p2' : 'p1',
        defenderId: snap.pendingThrowDefender,
        move: this.p1.character.moves.throw_12,
        breakType: snap.pendingThrowBreak ?? '1+2',
        framesLeft: 10,
      };
    } else {
      this.pendingThrow = null;
    }

    const applyFighter = (f: FighterState, s: OnlineFighterSnapshot, target: THREE.Vector3) => {
      target.set(s.x, s.y, s.z);
      if (Math.hypot(f.pos.x - s.x, f.pos.z - s.z) > 1.8 || prevPhase !== snap.phase) {
        f.pos.set(s.x, s.y, s.z);
      } else {
        f.pos.y = s.y;
      }
      f.facingYaw = s.facingYaw;
      f.hp = s.hp;
      f.trailHp = s.trailHp;
      f.vy = s.vy;
      f.airborne = s.airborne;
      f.airSpin = s.airSpin;
      f.knockdownFrames = s.knockdownFrames;
      f.wakeupFrames = s.wakeupFrames;
      f.juggleHits = s.juggleHits;
      f.move = s.moveSlot ? f.character.moves[s.moveSlot] : null;
      f.moveFrame = s.moveFrame;
      f.moveJustFrame = Boolean(s.moveJustFrame);
      f.hitstunFrames = s.hitstunFrames;
      f.blockstunFrames = s.blockstunFrames;
      f.dashFrames = s.dashFrames;
      f.crouchDashFrames = s.crouchDashFrames ?? 0;
      f.sidestepFrames = s.sidestepFrames;
      f.sidestepSign = s.sidestepSign;
      f.moveAxisX = s.moveAxisX;
      f.holdingBack = s.holdingBack;
      f.holdingCrouch = s.holdingCrouch;
      f.comboCount = s.comboCount;
      f.comboDamage = s.comboDamage;
      f.lastFrameReadout = s.lastFrameReadout;
      f.rimFlashKind = s.rimFlashKind ?? 'none';
      f.rimFlashFrames = s.rimFlashFrames ?? 0;
    };

    applyFighter(this.p1, snap.p1, this.remoteTargetP1);
    applyFighter(this.p2, snap.p2, this.remoteTargetP2);

    if (snap.fx) {
      const origin = _tmp.set(snap.fx.x, snap.fx.y, snap.fx.z);
      this.spawnHitFx(origin, snap.fx.color, snap.fx.count, false);
      combatSound.playHit(snap.fx.count >= 16, snap.fx.color === '#fbbf24', snap.fx.color === '#38bdf8');
      if (snap.fx.color === '#fde047') combatSound.playElectric();
    }

    if (prevPhase !== snap.phase) {
      if (snap.phase === 'ROUND_END' || snap.phase === 'ROUND_INTRO') {
        combatSound.playRoundGong(snap.phase === 'ROUND_END');
      }
      this.emitHud();
    }
  }

  public togglePause(): void {
    if (this.mode === 'online') return;
    if (this.phase === 'FIGHTING') {
      this.phase = 'PAUSED';
      this.emitHud();
    } else if (this.phase === 'PAUSED') {
      this.phase = 'FIGHTING';
      this.lastRafTime = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.onlineRole = null;
    this.onlinePingMs = null;
    if (this.mode === 'online') this.mode = 'duel';
    this.phase = 'TITLE';
    this.bannerText = '';
    this.bannerSub = '';
    this.resetPositions();
    this.emitHud();
  }

  public triggerMoveSlot(slot: MoveSlot): void {
    if (this.phase !== 'FIGHTING') return;
    combatSound.unlock();

    if (this.mode === 'online' && this.onlineRole === 'p2') {
      if ((slot === 'throw_12' || slot === 'throw_13' || slot === 'throw_24') && this.pendingThrow && this.pendingThrow.defenderId === 'p2') {
        this.sendGuestAction({ throwBreak: true, throwBreakBtn: 'any' });
      } else {
        this.sendGuestAction({ moveSlot: slot });
      }
      return;
    }

    if ((slot === 'throw_12' || slot === 'throw_13' || slot === 'throw_24') && this.pendingThrow && this.pendingThrow.defenderId === 'p1') {
      this.attemptBreakThrow('p1', 'any');
      return;
    }

    this.queueSlot(this.p1, slot);
  }

  public setTouchInput(control: 'back' | 'fwd' | 'crouch' | 'stepUp' | 'stepDown', active: boolean): void {
    if (control === 'back') this.touchMoveBack = active;
    if (control === 'fwd') this.touchMoveFwd = active;
    if (control === 'crouch') this.touchCrouch = active;
    if (control === 'stepUp') this.touchStepSide = active ? -1 : this.touchStepSide === -1 ? 0 : this.touchStepSide;
    if (control === 'stepDown') this.touchStepSide = active ? 1 : this.touchStepSide === 1 ? 0 : this.touchStepSide;
  }

  public resetTrainingPositions(): void {
    if (this.mode !== 'training') return;
    this.resetPositions();
    this.p1.lastFrameReadout = null;
    this.p2.lastFrameReadout = null;
    this.emitHud();
  }

  private clearPendingChord(side?: 'p1' | 'p2'): void {
    if (!side || side === 'p1') {
      if (this.chordTimer !== null) {
        window.clearTimeout(this.chordTimer);
        this.chordTimer = null;
      }
      this.pendingSingleBtn = null;
    }
    if (!side || side === 'p2') {
      if (this.p2ChordTimer !== null) {
        window.clearTimeout(this.p2ChordTimer);
        this.p2ChordTimer = null;
      }
      this.p2PendingSingleBtn = null;
    }
  }

  private resolveDirectionalSlot(
    btn: 'lp' | 'rp' | 'lk' | 'rk',
    side?: 'p1' | 'p2',
  ): { slot: MoveSlot; isJustFrame: boolean } {
    const targetSide = side ?? (this.onlineRole === 'p2' ? 'p2' : 'p1');
    const f = targetSide === 'p2' ? this.p2 : this.p1;
    const buf = targetSide === 'p2' ? this.p2Buffer : this.p1Buffer;
    const isLocalP2 = this.mode === 'local2p' && targetSide === 'p2';
    const isLocalP1In2P = this.mode === 'local2p' && targetSide === 'p1';

    let back = false;
    let fwd = false;
    let crouch = false;

    if (isLocalP2) {
      fwd = this.keys.has('arrowleft') || Boolean(this.lastPad2?.left);
      back = this.keys.has('arrowright') || Boolean(this.lastPad2?.right);
      crouch =
        this.heldCodes.has('ShiftRight') ||
        this.keys.has('/') ||
        this.heldCodes.has('Numpad0') ||
        Boolean(this.lastPad2?.down);
    } else if (isLocalP1In2P) {
      back = this.keys.has('a') || this.touchMoveBack || Boolean(this.lastPad1?.left);
      fwd = this.keys.has('d') || this.touchMoveFwd || Boolean(this.lastPad1?.right);
      crouch = this.keys.has(' ') || this.heldCodes.has('ShiftLeft') || this.touchCrouch || Boolean(this.lastPad1?.down);
    } else {
      back = this.keys.has('a') || this.keys.has('arrowleft') || this.touchMoveBack || Boolean(this.lastPad1?.left);
      fwd = this.keys.has('d') || this.keys.has('arrowright') || this.touchMoveFwd || Boolean(this.lastPad1?.right);
      crouch = this.keys.has(' ') || this.touchCrouch || Boolean(this.lastPad1?.down);
    }

    // Chain checks first (1->1, 1->2, 2->1, 3->4)
    if (f.move) {
      if (f.move.slot === 'lp' && btn === 'lp') return { slot: 'lp_chain', isJustFrame: false };
      if (f.move.slot === 'lp' && btn === 'rp') return { slot: 'lp_rp', isJustFrame: false };
      if (f.move.slot === 'rp' && btn === 'lp') return { slot: 'rp_chain', isJustFrame: false };
      if (f.move.slot === 'lk' && btn === 'rk') return { slot: 'lk_chain', isJustFrame: false };
    }

    // Crouch-Dash (f,n,d,df+2) -> Electric Steel Hand launcher!
    if ((f.crouchDashFrames > 0 || this.queuedCrouchDash) && btn === 'rp') {
      const isJust = buf.isJustFrame();
      if (isJust) buf.annotateLatest('EWGF!');
      return { slot: 'cd_rp', isJustFrame: isJust };
    }

    // Dash Drive (f,f+4)
    if (f.dashFrames > 0 && f.holdingFwd && btn === 'rk') {
      return { slot: 'ff_rk', isJustFrame: false };
    }

    // While Standing (WS+2 Launcher / WS+4 Mid Punish) upon releasing crouch!
    if (!crouch && buf.isWhileStanding()) {
      if (btn === 'rp') {
        buf.consumeWhileStanding();
        buf.annotateLatest('WS+2');
        return { slot: 'ws_rp', isJustFrame: false };
      }
      if (btn === 'rk') {
        buf.consumeWhileStanding();
        buf.annotateLatest('WS+4');
        return { slot: 'ws_rk', isJustFrame: false };
      }
    }

    if (crouch) {
      if (btn === 'lk') return { slot: 'crouch_lk', isJustFrame: false };
      if (btn === 'rk') return { slot: 'crouch_rk', isJustFrame: false };
      if (btn === 'rp') return { slot: 'crouch_lk', isJustFrame: false };
      return { slot: 'lp', isJustFrame: false };
    }

    if (fwd && !back && btn === 'rp') return { slot: 'fwd_rp', isJustFrame: false };
    if (back && !fwd && btn === 'rp') return { slot: 'back_rp', isJustFrame: false };

    return { slot: btn, isJustFrame: false };
  }

  private sendGuestAction(extra: {
    moveSlot?: MoveSlot;
    isJustFrame?: boolean;
    throwBreak?: boolean;
    throwBreakBtn?: ThrowBreakType | 'any';
    wantDashBack?: boolean;
    wantDashFwd?: boolean;
    wantCrouchDash?: boolean;
  }): void {
    if (!this.callbacks.onLocalInput) return;
    const back = this.keys.has('a') || this.keys.has('arrowleft') || this.touchMoveBack || Boolean(this.lastPad1?.left);
    const fwd = this.keys.has('d') || this.keys.has('arrowright') || this.touchMoveFwd || Boolean(this.lastPad1?.right);
    const stepUp = this.keys.has('w') || this.keys.has('arrowup') || this.touchStepSide === -1 || Boolean(this.lastPad1?.up);
    const stepDown = this.keys.has('s') || this.keys.has('arrowdown') || this.touchStepSide === 1;
    const crouch = this.keys.has(' ') || this.touchCrouch || Boolean(this.lastPad1?.down);

    this.callbacks.onLocalInput({
      moveAxisX: (fwd ? 1 : 0) - (back ? 1 : 0),
      moveAxisZ: (stepDown ? 1 : 0) - (stepUp ? 1 : 0),
      holdingBack: back && !fwd,
      holdingFwd: fwd && !back,
      holdingCrouch: crouch,
      wantDashBack: extra.wantDashBack,
      wantDashFwd: extra.wantDashFwd,
      wantCrouchDash: extra.wantCrouchDash,
      moveSlot: extra.moveSlot ?? null,
      isJustFrame: extra.isJustFrame ?? false,
      throwBreak: extra.throwBreak ?? false,
      throwBreakBtn: extra.throwBreakBtn,
    });
  }

  private triggerChordThrow(side: 'p1' | 'p2', slot: 'throw_12' | 'throw_13' | 'throw_24', breakType: ThrowBreakType): void {
    const defenderTarget = this.mode === 'local2p' ? side : this.onlineRole ?? 'p1';
    if (this.pendingThrow && this.pendingThrow.defenderId === defenderTarget) {
      if (this.mode === 'online' && this.onlineRole === 'p2') {
        this.sendGuestAction({ throwBreak: true, throwBreakBtn: breakType });
      } else {
        this.attemptBreakThrow(defenderTarget, breakType);
      }
      return;
    }
    if (this.mode === 'online' && this.onlineRole === 'p2') {
      this.sendGuestAction({ moveSlot: slot });
    } else {
      this.queueSlot(side === 'p2' ? this.p2 : this.p1, slot);
    }
  }

  private handleAttackButtonDown(btn: 'lp' | 'rp' | 'lk' | 'rk', side: 'p1' | 'p2' = 'p1'): void {
    const now = performance.now();
    const isP2Local = this.mode === 'local2p' && side === 'p2';
    const times = isP2Local ? this.p2RecentButtonTimes : this.recentButtonTimes;
    times.set(btn, now);

    const lpTime = times.get('lp') ?? 0;
    const rpTime = times.get('rp') ?? 0;
    const lkTime = times.get('lk') ?? 0;
    const rkTime = times.get('rk') ?? 0;

    // If defending a throw, pressing single 1 or 2 breaks matching throw immediately!
    const defenderTarget = this.mode === 'local2p' ? side : this.onlineRole ?? 'p1';
    if (this.pendingThrow && this.pendingThrow.defenderId === defenderTarget) {
      if ((btn === 'lp' || btn === 'rp') && Math.abs(lpTime - rpTime) <= CHORD_WINDOW_MS) {
        this.clearPendingChord(isP2Local ? 'p2' : 'p1');
        times.delete('lp');
        times.delete('rp');
        if (this.mode === 'online' && this.onlineRole === 'p2') this.sendGuestAction({ throwBreak: true, throwBreakBtn: '1+2' });
        else this.attemptBreakThrow(defenderTarget, '1+2');
        return;
      }
      if (btn === 'lp' && this.pendingThrow.breakType === '1') {
        this.clearPendingChord(isP2Local ? 'p2' : 'p1');
        if (this.mode === 'online' && this.onlineRole === 'p2') this.sendGuestAction({ throwBreak: true, throwBreakBtn: '1' });
        else this.attemptBreakThrow(defenderTarget, '1');
        return;
      }
      if (btn === 'rp' && this.pendingThrow.breakType === '2') {
        this.clearPendingChord(isP2Local ? 'p2' : 'p1');
        if (this.mode === 'online' && this.onlineRole === 'p2') this.sendGuestAction({ throwBreak: true, throwBreakBtn: '2' });
        else this.attemptBreakThrow(defenderTarget, '2');
        return;
      }
    }

    // Check simultaneous 1+2 chord (Command Throw / Throw Break 1+2)
    if ((btn === 'lp' || btn === 'rp') && Math.abs(lpTime - rpTime) <= CHORD_WINDOW_MS) {
      this.clearPendingChord(isP2Local ? 'p2' : 'p1');
      times.delete('lp');
      times.delete('rp');
      this.triggerChordThrow(isP2Local ? 'p2' : 'p1', 'throw_12', '1+2');
      return;
    }

    // Check simultaneous 1+3 chord (Left Throw)
    if ((btn === 'lp' || btn === 'lk') && Math.abs(lpTime - lkTime) <= CHORD_WINDOW_MS) {
      this.clearPendingChord(isP2Local ? 'p2' : 'p1');
      times.delete('lp');
      times.delete('lk');
      this.triggerChordThrow(isP2Local ? 'p2' : 'p1', 'throw_13', '1');
      return;
    }

    // Check simultaneous 2+4 chord (Right Throw)
    if ((btn === 'rp' || btn === 'rk') && Math.abs(rpTime - rkTime) <= CHORD_WINDOW_MS) {
      this.clearPendingChord(isP2Local ? 'p2' : 'p1');
      times.delete('rp');
      times.delete('rk');
      this.triggerChordThrow(isP2Local ? 'p2' : 'p1', 'throw_24', '2');
      return;
    }

    // Check simultaneous 3+4 chord (Homing / Signature Special)
    if ((btn === 'lk' || btn === 'rk') && Math.abs(lkTime - rkTime) <= CHORD_WINDOW_MS) {
      this.clearPendingChord(isP2Local ? 'p2' : 'p1');
      times.delete('lk');
      times.delete('rk');
      if (this.mode === 'online' && this.onlineRole === 'p2') {
        this.sendGuestAction({ moveSlot: 'special_34' });
      } else {
        this.queueSlot(isP2Local ? this.p2 : this.p1, 'special_34');
      }
      return;
    }

    const activeFighter = isP2Local ? this.p2 : this.onlineRole === 'p2' ? this.p2 : this.p1;
    if (activeFighter.move) {
      const resolved = this.resolveDirectionalSlot(btn, isP2Local ? 'p2' : undefined);
      if (this.mode === 'online' && this.onlineRole === 'p2') {
        this.sendGuestAction({ moveSlot: resolved.slot, isJustFrame: resolved.isJustFrame });
      } else {
        this.queueSlot(isP2Local ? this.p2 : this.p1, resolved.slot, resolved.isJustFrame);
      }
      return;
    }

    if (isP2Local) {
      this.clearPendingChord('p2');
      this.p2PendingSingleBtn = btn;
      this.p2ChordTimer = window.setTimeout(() => {
        const fireBtn = this.p2PendingSingleBtn;
        this.p2PendingSingleBtn = null;
        this.p2ChordTimer = null;
        if (fireBtn && this.phase === 'FIGHTING') {
          const resolved = this.resolveDirectionalSlot(fireBtn, 'p2');
          this.queueSlot(this.p2, resolved.slot, resolved.isJustFrame);
        }
      }, 42);
    } else {
      this.clearPendingChord('p1');
      this.pendingSingleBtn = btn;
      this.chordTimer = window.setTimeout(() => {
        const fireBtn = this.pendingSingleBtn;
        this.pendingSingleBtn = null;
        this.chordTimer = null;
        if (fireBtn && this.phase === 'FIGHTING') {
          const resolved = this.resolveDirectionalSlot(fireBtn, this.mode === 'local2p' ? 'p1' : undefined);
          if (this.mode === 'online' && this.onlineRole === 'p2') {
            this.sendGuestAction({ moveSlot: resolved.slot, isJustFrame: resolved.isJustFrame });
          } else {
            this.queueSlot(this.p1, resolved.slot, resolved.isJustFrame);
          }
        }
      }, 42);
    }
  }

  private btnToMask(btn: 'lp' | 'rp' | 'lk' | 'rk'): number {
    return btn === 'lp' ? BTN_1 : btn === 'rp' ? BTN_2 : btn === 'lk' ? BTN_3 : BTN_4;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    const code = e.code;

    if (key === 'escape' || key === 'p') {
      if (this.phase === 'FIGHTING' || this.phase === 'PAUSED') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (this.phase === 'TITLE' && (key === 'enter' || key === ' ')) {
      e.preventDefault();
      this.setPhase('SELECT');
      return;
    }
    if (this.phase === 'MATCH_END' && (key === 'enter' || key === ' ') && this.mode !== 'online') {
      e.preventDefault();
      this.startMatch(this.mode);
      return;
    }

    if (
      key === 'arrowup' ||
      key === 'arrowdown' ||
      key === 'arrowleft' ||
      key === 'arrowright' ||
      key === ' ' ||
      key === '/'
    ) {
      e.preventDefault();
    }

    this.keys.add(key);
    this.heldCodes.add(code);

    if (this.phase !== 'FIGHTING') return;
    combatSound.unlock();

    if (this.mode === 'local2p') {
      // P1 attacks: F(1) G(2) R(3) T(4), F+G/H(Throw), R+T/Y(Special)
      if (key === 'f' || key === 'g' || key === 'r' || key === 't') {
        const b = key === 'f' ? 'lp' : key === 'g' ? 'rp' : key === 'r' ? 'lk' : 'rk';
        this.p1Device = 'keyboard';
        this.p1KbdBtnMask |= this.btnToMask(b);
        this.handleAttackButtonDown(b, 'p1');
      } else if (key === 'h') {
        this.p1Device = 'keyboard';
        if (this.pendingThrow && this.pendingThrow.defenderId === 'p1') this.attemptBreakThrow('p1', 'any');
        else this.queueSlot(this.p1, 'throw_12');
      } else if (key === 'y') {
        this.p1Device = 'keyboard';
        this.queueSlot(this.p1, 'special_34');
      }
      // P2 attacks: J/Num4(1) K/Num5(2) U/Num1(3) I/Num2(4), O/Num6(Throw), L/Num3(Special)
      else if (key === 'j' || code === 'Numpad4') {
        this.p2Device = 'keyboard';
        this.p2KbdBtnMask |= BTN_1;
        this.handleAttackButtonDown('lp', 'p2');
      } else if (key === 'k' || code === 'Numpad5') {
        this.p2Device = 'keyboard';
        this.p2KbdBtnMask |= BTN_2;
        this.handleAttackButtonDown('rp', 'p2');
      } else if (key === 'u' || code === 'Numpad1') {
        this.p2Device = 'keyboard';
        this.p2KbdBtnMask |= BTN_3;
        this.handleAttackButtonDown('lk', 'p2');
      } else if (key === 'i' || code === 'Numpad2') {
        this.p2Device = 'keyboard';
        this.p2KbdBtnMask |= BTN_4;
        this.handleAttackButtonDown('rk', 'p2');
      } else if (key === 'o' || code === 'Numpad6') {
        this.p2Device = 'keyboard';
        if (this.pendingThrow && this.pendingThrow.defenderId === 'p2') this.attemptBreakThrow('p2', 'any');
        else this.queueSlot(this.p2, 'throw_12');
      } else if (key === 'l' || code === 'Numpad3') {
        this.p2Device = 'keyboard';
        this.queueSlot(this.p2, 'special_34');
      }
      return;
    }

    // Single-player / Online 4-button + chords
    this.p1Device = 'keyboard';
    if (key === 'j' || key === 'k' || key === 'u' || key === 'i') {
      const b = key === 'j' ? 'lp' : key === 'k' ? 'rp' : key === 'u' ? 'lk' : 'rk';
      this.p1KbdBtnMask |= this.btnToMask(b);
      this.handleAttackButtonDown(b, 'p1');
    } else if (key === 'l') this.triggerMoveSlot('crouch_lk');
    else if (key === 'o') this.triggerMoveSlot('throw_12');
    else if (key === 'r' && this.mode === 'training') this.resetTrainingPositions();
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    const code = e.code;
    this.keys.delete(key);
    this.heldCodes.delete(code);

    if (this.mode === 'local2p') {
      if (key === 'f') this.p1KbdBtnMask &= ~BTN_1;
      if (key === 'g') this.p1KbdBtnMask &= ~BTN_2;
      if (key === 'r') this.p1KbdBtnMask &= ~BTN_3;
      if (key === 't') this.p1KbdBtnMask &= ~BTN_4;
      if (key === 'j' || code === 'Numpad4') this.p2KbdBtnMask &= ~BTN_1;
      if (key === 'k' || code === 'Numpad5') this.p2KbdBtnMask &= ~BTN_2;
      if (key === 'u' || code === 'Numpad1') this.p2KbdBtnMask &= ~BTN_3;
      if (key === 'i' || code === 'Numpad2') this.p2KbdBtnMask &= ~BTN_4;
    } else {
      if (key === 'j') this.p1KbdBtnMask &= ~BTN_1;
      if (key === 'k') this.p1KbdBtnMask &= ~BTN_2;
      if (key === 'u') this.p1KbdBtnMask &= ~BTN_3;
      if (key === 'i') this.p1KbdBtnMask &= ~BTN_4;
    }
  }

  private queueSlot(f: FighterState, slot: MoveSlot, isJustFrame = false): void {
    if (f.move) {
      f.bufferedSlot = slot;
      f.bufferTimer = 14;
      return;
    }
    this.tryStartSlot(f, slot, isJustFrame);
  }

  private tryStartSlot(f: FighterState, slot: MoveSlot, isJustFrame = false): boolean {
    if (f.hitstunFrames > 0 || f.blockstunFrames > 0 || f.airborne || f.knockdownFrames > 0 || f.wakeupFrames > 0) {
      return false;
    }

    const def = f.character.moves[slot];
    if (!def) return false;

    if (f.move) {
      if (def.chainFrom && def.chainFrom.includes(f.move.slot) && f.moveFrame >= (def.chainWindowStart ?? 8)) {
        f.move = def;
        f.moveFrame = 0;
        f.moveConnected = false;
        f.moveEvaded = false;
        f.moveDucked = false;
        f.moveWhiffed = false;
        f.moveJustFrame = false;
        f.bufferedSlot = null;
        f.bufferTimer = 0;
        combatSound.playWhoosh(Boolean(def.isSteelHand || def.homing));
        return true;
      }
      return false;
    }

    if (def.chainFrom && def.chainFrom.length > 0) return false;

    f.move = def;
    f.moveFrame = 0;
    f.moveConnected = false;
    f.moveEvaded = false;
    f.moveDucked = false;
    f.moveWhiffed = false;
    f.moveJustFrame = isJustFrame && slot === 'cd_rp';
    f.dashFrames = 0;
    f.crouchDashFrames = 0;
    f.sidestepFrames = 0;
    f.bufferedSlot = null;
    f.bufferTimer = 0;

    if (f.moveJustFrame) {
      combatSound.playElectric();
      this.setRimFlash(f, 'just', 18);
      this.setCallout('ELECTRIC!', f.id, 'gold');
      this.camZoomPunch = Math.max(this.camZoomPunch, 0.25);
    } else {
      combatSound.playWhoosh(Boolean(def.isSteelHand || def.homing));
    }
    return true;
  }

  private setRimFlash(f: FighterState, kind: RimFlashKind, frames: number): void {
    f.rimFlashKind = kind;
    f.rimFlashFrames = frames;
  }

  private attemptBreakThrow(defenderId: 'p1' | 'p2', inputBtn: ThrowBreakType | 'any'): void {
    if (!this.pendingThrow || this.pendingThrow.defenderId !== defenderId) return;
    if (inputBtn !== 'any' && inputBtn !== this.pendingThrow.breakType) {
      return;
    }
    this.breakThrow();
  }

  private breakThrow(): void {
    if (!this.pendingThrow) return;
    const att = this.pendingThrow.attackerId === 'p1' ? this.p1 : this.p2;
    const def = this.pendingThrow.defenderId === 'p1' ? this.p1 : this.p2;
    const req = this.pendingThrow.breakType;

    this.pendingThrow = null;
    _dir.subVectors(def.pos, att.pos);
    _dir.y = 0;
    if (_dir.lengthSq() > 0.0001) _dir.normalize();
    else _dir.set(1, 0, 0);

    att.pos.addScaledVector(_dir, -0.58);
    def.pos.addScaledVector(_dir, 0.58);
    att.move = null;
    def.blockstunFrames = 0;
    this.hitstopFrames = 7;
    this.camZoomPunch = Math.max(this.camZoomPunch, 0.28);
    this.setRimFlash(def, 'break', 14);
    combatSound.playEvade();
    this.setCallout(`TECH BREAK (${req})`, def.id, 'emerald');
    const mid = _tmp.lerpVectors(att.pos, def.pos, 0.5);
    mid.y = 1.25;
    this.spawnHitFx(mid, '#34d399', 14);
    this.recordFrame(att.id, {
      moveName: 'Throw Break',
      input: req,
      height: 'THROW',
      startup: 11,
      advantage: 0,
      outcome: 'TECH',
      damage: 0,
    });
    this.emitHud();
  }

  private resolvePendingThrow(): void {
    if (!this.pendingThrow) return;
    const pt = this.pendingThrow;
    this.pendingThrow = null;
    const att = pt.attackerId === 'p1' ? this.p1 : this.p2;
    const def = pt.defenderId === 'p1' ? this.p1 : this.p2;
    const m = pt.move;

    def.hp = Math.max(0, def.hp - m.damage);
    def.move = null;
    def.airborne = true;
    def.vy = 3.6;
    def.hitstunFrames = 30;
    att.comboCount += 1;
    att.comboDamage += m.damage;

    _dir.subVectors(def.pos, att.pos);
    _dir.y = 0;
    if (_dir.lengthSq() > 0.0001) _dir.normalize();
    def.pos.addScaledVector(_dir, m.pushbackHit);

    this.hitstopFrames = 10;
    this.screenShake = 0.26;
    this.camZoomPunch = Math.max(this.camZoomPunch, 0.55);
    this.camFovPunch = Math.max(this.camFovPunch, 3.2);
    const impact = _tmp.lerpVectors(att.pos, def.pos, 0.55);
    impact.y = 1.22;
    this.spawnHitFx(impact, '#f43f5e', 18);
    combatSound.playHit(true, true, true);
    this.setCallout(m.name.toUpperCase(), att.id, 'crimson');

    this.recordFrame(att.id, {
      moveName: m.name,
      input: m.notation,
      height: 'THROW',
      startup: m.startup,
      advantage: m.onHit,
      outcome: 'THROW',
      damage: m.damage,
    });
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastRafTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastRafTime) / 1000));
      this.lastRafTime = now;

      // Decoupled presentation slow-mo for dramatic final-round KOs!
      if (this.slowMoTimer > 0) {
        this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
        const progress = 1 - this.slowMoTimer / 0.85;
        this.timeScale = THREE.MathUtils.lerp(0.22, 1.0, progress * progress);
      } else {
        this.timeScale = 1.0;
      }

      const simDt = rawDt * this.timeScale;
      this.simTime += simDt;
      this.accumulator += simDt;
      while (this.accumulator >= FIXED_DT) {
        this.stepFixed();
        this.accumulator -= FIXED_DT;
      }

      this.arena.update(this.simTime);
      this.syncTransforms();
      this.updateLimbTrails(rawDt);
      this.updateCamera(rawDt);
      this.updateFx(rawDt * Math.max(0.35, this.timeScale));
      this.renderer.render(this.scene, this.camera);

      this.hudThrottle += rawDt;
      if (this.hudThrottle >= 0.05) {
        this.hudThrottle = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) this.afterDraw(tick);
      else {
        this.isTimeoutId = false;
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.isTimeoutId = true;
      this.frameId = window.setTimeout(() => tick(performance.now()), 16);
    } else {
      this.isTimeoutId = false;
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: (now: number) => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (sync && st === gl.UNSIGNALED) {
        this.isTimeoutId = true;
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.isTimeoutId = true;
        this.frameId = window.setTimeout(() => cb(performance.now()), 80);
      }
    };
    this.isTimeoutId = true;
    this.frameId = window.setTimeout(poll, 5);
  }

  private stopLoop(): void {
    if (this.isTimeoutId) window.clearTimeout(this.frameId);
    else cancelAnimationFrame(this.frameId);
  }

  private stepFixed(): void {
    const trailLerp = 0.065;
    if (this.p1.trailHp > this.p1.hp) this.p1.trailHp = Math.max(this.p1.hp, this.p1.trailHp - (this.p1.trailHp - this.p1.hp) * trailLerp - 0.15);
    else this.p1.trailHp = this.p1.hp;

    if (this.p2.trailHp > this.p2.hp) this.p2.trailHp = Math.max(this.p2.hp, this.p2.trailHp - (this.p2.trailHp - this.p2.hp) * trailLerp - 0.15);
    else this.p2.trailHp = this.p2.hp;

    if (this.calloutClearFrames > 0) {
      this.calloutClearFrames--;
      if (this.calloutClearFrames === 0) {
        this.calloutText = '';
        this.calloutSide = null;
      }
    }
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - 0.025);
    if (this.p1.rimFlashFrames > 0) this.p1.rimFlashFrames--;
    if (this.p2.rimFlashFrames > 0) this.p2.rimFlashFrames--;

    // Always poll gamepads so controller count & edge triggers stay hot
    const gp = readGamepads();
    this.gamepadCount = gp.count;
    this.pollGamepadEdges(gp.pads[0], 'p1');
    if (this.mode === 'local2p') {
      this.pollGamepadEdges(gp.pads[1], 'p2');
    }
    this.lastPad1 = gp.pads[0];
    this.lastPad2 = gp.pads[1];

    if (this.phase === 'PAUSED' || this.phase === 'TITLE' || this.phase === 'SELECT' || this.phase === 'MATCH_END') {
      return;
    }

    if (this.mode === 'online' && this.onlineRole === 'p2') {
      // Guest smoothly interpolates authoritative host positions and streams local input deltas
      this.p1.pos.x = THREE.MathUtils.lerp(this.p1.pos.x, this.remoteTargetP1.x, 0.35);
      this.p1.pos.z = THREE.MathUtils.lerp(this.p1.pos.z, this.remoteTargetP1.z, 0.35);
      this.p2.pos.x = THREE.MathUtils.lerp(this.p2.pos.x, this.remoteTargetP2.x, 0.35);
      this.p2.pos.z = THREE.MathUtils.lerp(this.p2.pos.z, this.remoteTargetP2.z, 0.35);

      this.inputSendTimer += FIXED_DT;
      const back = this.keys.has('a') || this.keys.has('arrowleft') || this.touchMoveBack || Boolean(this.lastPad1?.left);
      const fwd = this.keys.has('d') || this.keys.has('arrowright') || this.touchMoveFwd || Boolean(this.lastPad1?.right);
      const stepUp = this.keys.has('w') || this.keys.has('arrowup') || this.touchStepSide === -1 || Boolean(this.lastPad1?.up);
      const stepDown = this.keys.has('s') || this.keys.has('arrowdown') || this.touchStepSide === 1;
      const crouch = this.keys.has(' ') || this.touchCrouch || Boolean(this.lastPad1?.down);

      const dir = composeNumpadDir(fwd, back, crouch, stepUp || stepDown);
      const btnMask = this.p1KbdBtnMask | this.p1PadBtnMask;
      const mot = this.p1Buffer.record(dir, btnMask, this.p1Device);

      const wantDashBack = this.queuedDashBack || mot.dashBack || (this.keys.has('shift') && back);
      const wantDashFwd = this.queuedDashFwd || mot.dashFwd || (this.keys.has('shift') && fwd);
      const wantCrouchDash = this.queuedCrouchDash || mot.crouchDash || mot.qcf;
      this.queuedDashBack = false;
      this.queuedDashFwd = false;
      this.queuedCrouchDash = false;
      const sig = `${back?1:0}${fwd?1:0}${stepUp?1:0}${stepDown?1:0}${crouch?1:0}${wantDashBack?1:0}${wantDashFwd?1:0}${wantCrouchDash?1:0}`;
      if (sig !== this.lastInputSig || wantDashBack || wantDashFwd || wantCrouchDash || this.inputSendTimer >= 0.05) {
        this.lastInputSig = sig;
        this.inputSendTimer = 0;
        this.callbacks.onLocalInput?.({
          moveAxisX: (fwd ? 1 : 0) - (back ? 1 : 0),
          moveAxisZ: (stepDown ? 1 : 0) - (stepUp ? 1 : 0),
          holdingBack: back && !fwd,
          holdingFwd: fwd && !back,
          holdingCrouch: crouch,
          wantDashBack,
          wantDashFwd,
          wantCrouchDash,
        });
      }
      return;
    }

    if (this.phase === 'ROUND_INTRO') {
      this.phaseTimerFrames--;
      if (this.phaseTimerFrames === 36) {
        this.bannerText = 'FIGHT';
        this.bannerSub = '';
      }
      if (this.phaseTimerFrames <= 0) {
        this.phase = 'FIGHTING';
        this.bannerText = '';
        this.emitHud();
      }
      this.maybeEmitHostSnapshot();
      return;
    }

    if (this.phase === 'ROUND_END') {
      this.phaseTimerFrames--;
      this.stepPhysicsAndGravity(this.p1);
      this.stepPhysicsAndGravity(this.p2);
      if (this.phaseTimerFrames <= 0) {
        if (this.p1Rounds >= 2 || this.p2Rounds >= 2) {
          this.phase = 'MATCH_END';
          this.winner = this.p1Rounds >= 2 ? 'p1' : 'p2';
          if (this.mode === 'local2p') {
            this.bannerText = this.winner === 'p1' ? 'P1 WINS' : 'P2 WINS';
          } else {
            this.bannerText = this.winner === 'p1' ? 'VICTORY' : 'DEFEAT';
          }
          this.bannerSub = `${this.p1Rounds} – ${this.p2Rounds}`;
          if (!this.matchEndReported) {
            this.matchEndReported = true;
            if (this.mode === 'local2p') {
              if (this.winner === 'p1') this.p1SetWins++;
              else this.p2SetWins++;
            } else if (this.mode === 'online' && this.onlineRole === 'p1') {
              this.callbacks.onMatchEnd?.(this.winner);
            }
          }
          this.emitHud();
        } else {
          this.roundNumber++;
          this.resetPositions();
          this.timerFrames = 60 * 60;
          this.phase = 'ROUND_INTRO';
          this.phaseTimerFrames = 86;
          this.bannerText = `ROUND ${this.roundNumber}`;
          this.bannerSub = '';
          combatSound.playRoundGong(false);
          this.emitHud();
        }
      }
      this.maybeEmitHostSnapshot();
      return;
    }

    // Active throw tech window!
    if (this.pendingThrow) {
      this.pendingThrow.framesLeft--;
      // CPU occasionally breaks player's throw (disabled in online & training)
      if (this.pendingThrow.defenderId === 'p2' && this.mode === 'duel') {
        const techChance = this.difficulty === 'rookie' ? 0.01 : this.difficulty === 'fighter' ? 0.032 : 0.068;
        if (Math.random() < techChance) {
          this.breakThrow();
          this.maybeEmitHostSnapshot();
          return;
        }
      }
      if (this.pendingThrow.framesLeft <= 0) {
        this.resolvePendingThrow();
      }
      this.maybeEmitHostSnapshot();
      return;
    }

    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      this.maybeEmitHostSnapshot();
      return;
    }

    if (this.mode === 'duel' || this.mode === 'online' || this.mode === 'local2p') {
      this.timerFrames = Math.max(0, this.timerFrames - 1);
      if (this.timerFrames === 0) {
        this.endRoundByTimeout();
        this.maybeEmitHostSnapshot(true);
        return;
      }
    } else {
      if (!this.p2.airborne && this.p2.hitstunFrames <= 0 && this.p2.knockdownFrames <= 0 && this.p2.hp < this.p2.character.maxHp) {
        this.p2.hp = Math.min(this.p2.character.maxHp, this.p2.hp + 2.4);
      }
      if (!this.p1.airborne && this.p1.hitstunFrames <= 0 && this.p1.knockdownFrames <= 0 && this.p1.hp < this.p1.character.maxHp) {
        this.p1.hp = Math.min(this.p1.character.maxHp, this.p1.hp + 2.4);
      }
    }

    this.gatherP1Input();
    if (this.mode === 'online' && this.onlineRole === 'p1') {
      this.gatherRemoteP2Input();
    } else if (this.mode === 'local2p') {
      this.gatherLocalP2Input();
    } else {
      this.gatherAiInput();
    }

    this.stepFighter(this.p1, this.p2);
    this.stepFighter(this.p2, this.p1);
    this.resolveSpacingAndBounds();
    this.checkAttackHit(this.p1, this.p2);
    this.checkAttackHit(this.p2, this.p1);

    if ((this.mode === 'duel' || this.mode === 'online' || this.mode === 'local2p') && (this.p1.hp <= 0 || this.p2.hp <= 0)) {
      this.endRoundByKO();
      this.maybeEmitHostSnapshot(true);
      return;
    }

    this.maybeEmitHostSnapshot();
  }

  private pollGamepadEdges(pad: GamepadRead, side: 'p1' | 'p2'): void {
    const prev = side === 'p1' ? this.lastPad1 : this.lastPad2;
    if (!pad.connected) {
      if (side === 'p1') this.p1PadBtnMask = 0;
      else this.p2PadBtnMask = 0;
      return;
    }

    const mask =
      (pad.btn1 ? BTN_1 : 0) |
      (pad.btn2 ? BTN_2 : 0) |
      (pad.btn3 ? BTN_3 : 0) |
      (pad.btn4 ? BTN_4 : 0);

    if (side === 'p1') {
      this.p1PadBtnMask = mask;
      if (pad.anyActive) this.p1Device = 'gamepad';
    } else {
      this.p2PadBtnMask = mask;
      if (pad.anyActive) this.p2Device = 'gamepad';
    }

    if (this.phase !== 'FIGHTING') return;
    if (!prev) return;

    const rise = (cur: boolean, old: boolean) => cur && !old;
    if (rise(pad.btn1, prev.btn1)) this.handleAttackButtonDown('lp', side);
    if (rise(pad.btn2, prev.btn2)) this.handleAttackButtonDown('rp', side);
    if (rise(pad.btn3, prev.btn3)) this.handleAttackButtonDown('lk', side);
    if (rise(pad.btn4, prev.btn4)) this.handleAttackButtonDown('rk', side);
    if (rise(pad.throw12, prev.throw12)) this.triggerChordThrow(side, 'throw_12', '1+2');
    if (rise(pad.throw13, prev.throw13)) this.triggerChordThrow(side, 'throw_13', '1');
    if (rise(pad.throw24, prev.throw24)) this.triggerChordThrow(side, 'throw_24', '2');
    if (rise(pad.special34, prev.special34)) {
      if (this.mode === 'online' && this.onlineRole === 'p2') {
        this.sendGuestAction({ moveSlot: 'special_34' });
      } else {
        this.queueSlot(side === 'p2' ? this.p2 : this.p1, 'special_34');
      }
    }
  }

  private gatherP1Input(): void {
    const isLocal2P = this.mode === 'local2p';
    const back = this.keys.has('a') || (!isLocal2P && this.keys.has('arrowleft')) || this.touchMoveBack || Boolean(this.lastPad1?.left);
    const fwd = this.keys.has('d') || (!isLocal2P && this.keys.has('arrowright')) || this.touchMoveFwd || Boolean(this.lastPad1?.right);
    const stepUp = this.keys.has('w') || (!isLocal2P && this.keys.has('arrowup')) || this.touchStepSide === -1 || Boolean(this.lastPad1?.up);
    const stepDown = this.keys.has('s') || (!isLocal2P && this.keys.has('arrowdown')) || this.touchStepSide === 1;
    const crouch =
      this.keys.has(' ') || (isLocal2P && this.heldCodes.has('ShiftLeft')) || this.touchCrouch || Boolean(this.lastPad1?.down);

    const dir = composeNumpadDir(fwd, back, crouch, stepUp || stepDown);
    const btnMask = this.p1KbdBtnMask | this.p1PadBtnMask;
    const mot = this.p1Buffer.record(dir, btnMask, this.p1Device);

    // KBD cancel: pressing db/b during backdash recovery cleanly frees dash to re-dash!
    if (mot.kbdCancel && this.p1.dashFrames > 0 && this.p1.dashFrames < 7) {
      this.p1.dashFrames = 0;
    }

    this.p1.moveAxisX = (fwd ? 1 : 0) - (back ? 1 : 0);
    this.p1.moveAxisZ = (stepDown ? 1 : 0) - (stepUp ? 1 : 0);
    this.p1.holdingBack = back && !fwd;
    this.p1.holdingFwd = fwd && !back;
    this.p1.holdingCrouch = crouch;
    this.p1.wantDashBack = this.queuedDashBack || mot.dashBack || (!isLocal2P && this.keys.has('shift') && back);
    this.p1.wantDashFwd = this.queuedDashFwd || mot.dashFwd || (!isLocal2P && this.keys.has('shift') && fwd);
    this.p1.wantCrouchDash = this.queuedCrouchDash || mot.crouchDash || mot.qcf;
    this.queuedDashBack = false;
    this.queuedDashFwd = false;
    this.queuedCrouchDash = false;
  }

  private gatherLocalP2Input(): void {
    // P2 stands on the right facing left: ArrowLeft / padLeft = fwd, ArrowRight / padRight = back/block
    const fwd = this.keys.has('arrowleft') || Boolean(this.lastPad2?.left);
    const back = this.keys.has('arrowright') || Boolean(this.lastPad2?.right);
    const stepUp = this.keys.has('arrowup') || Boolean(this.lastPad2?.up);
    const stepDown = this.keys.has('arrowdown');
    const crouch =
      this.heldCodes.has('ShiftRight') ||
      this.keys.has('/') ||
      this.heldCodes.has('Numpad0') ||
      Boolean(this.lastPad2?.down);

    const dir = composeNumpadDir(fwd, back, crouch, stepUp || stepDown);
    const btnMask = this.p2KbdBtnMask | this.p2PadBtnMask;
    const mot = this.p2Buffer.record(dir, btnMask, this.p2Device);

    if (mot.kbdCancel && this.p2.dashFrames > 0 && this.p2.dashFrames < 7) {
      this.p2.dashFrames = 0;
    }

    this.p2.moveAxisX = (fwd ? 1 : 0) - (back ? 1 : 0);
    // Invert Z sign so ArrowUp steps into background (-Z) and ArrowDown toward camera (+Z) when facing left
    this.p2.moveAxisZ = (stepUp ? 1 : 0) - (stepDown ? 1 : 0);
    this.p2.holdingBack = back && !fwd;
    this.p2.holdingFwd = fwd && !back;
    this.p2.holdingCrouch = crouch;
    this.p2.wantDashBack = this.p2QueuedDashBack || mot.dashBack;
    this.p2.wantDashFwd = this.p2QueuedDashFwd || mot.dashFwd;
    this.p2.wantCrouchDash = this.p2QueuedCrouchDash || mot.crouchDash || mot.qcf;
    this.p2QueuedDashBack = false;
    this.p2QueuedDashFwd = false;
    this.p2QueuedCrouchDash = false;
  }

  private gatherRemoteP2Input(): void {
    const r = this.remoteInput;
    this.p2.moveAxisX = r.moveAxisX;
    this.p2.moveAxisZ = r.moveAxisZ;
    this.p2.holdingBack = r.holdingBack;
    this.p2.holdingFwd = r.holdingFwd;
    this.p2.holdingCrouch = r.holdingCrouch;
    this.p2.wantDashBack = this.pendingRemoteDashBack || Boolean(r.wantDashBack);
    this.p2.wantDashFwd = this.pendingRemoteDashFwd || Boolean(r.wantDashFwd);
    this.p2.wantCrouchDash = this.pendingRemoteCrouchDash || Boolean(r.wantCrouchDash);
    this.pendingRemoteDashBack = false;
    this.pendingRemoteDashFwd = false;
    this.pendingRemoteCrouchDash = false;
    this.pendingRemoteJustFrame = false;
  }

  private serializeFighter(f: FighterState): OnlineFighterSnapshot {
    return {
      x: Math.round(f.pos.x * 1000) / 1000,
      y: Math.round(f.pos.y * 1000) / 1000,
      z: Math.round(f.pos.z * 1000) / 1000,
      facingYaw: Math.round(f.facingYaw * 1000) / 1000,
      hp: Math.round(f.hp * 10) / 10,
      trailHp: Math.round(f.trailHp * 10) / 10,
      vy: Math.round(f.vy * 100) / 100,
      airborne: f.airborne,
      airSpin: Math.round(f.airSpin * 100) / 100,
      knockdownFrames: f.knockdownFrames,
      wakeupFrames: f.wakeupFrames,
      juggleHits: f.juggleHits,
      moveSlot: f.move?.slot ?? null,
      moveFrame: f.moveFrame,
      moveJustFrame: f.moveJustFrame,
      hitstunFrames: f.hitstunFrames,
      blockstunFrames: f.blockstunFrames,
      dashFrames: f.dashFrames,
      crouchDashFrames: f.crouchDashFrames,
      sidestepFrames: f.sidestepFrames,
      sidestepSign: f.sidestepSign,
      moveAxisX: f.moveAxisX,
      holdingBack: f.holdingBack,
      holdingCrouch: f.holdingCrouch,
      comboCount: f.comboCount,
      comboDamage: f.comboDamage,
      lastFrameReadout: f.lastFrameReadout,
      rimFlashKind: f.rimFlashKind,
      rimFlashFrames: f.rimFlashFrames,
    };
  }

  private maybeEmitHostSnapshot(force = false): void {
    if (this.mode !== 'online' || this.onlineRole !== 'p1' || !this.callbacks.onStateSync) return;
    this.stateSyncTimer += FIXED_DT;
    if (!force && this.stateSyncTimer < 0.032) return;
    this.emitStateSnapshot();
  }

  private emitStateSnapshot(): void {
    if (!this.callbacks.onStateSync) return;
    this.stateSyncTimer = 0;
    const fx = this.pendingFxSync;
    this.pendingFxSync = null;
    this.callbacks.onStateSync({
      phase: this.phase,
      roundNumber: this.roundNumber,
      p1Rounds: this.p1Rounds,
      p2Rounds: this.p2Rounds,
      timerFrames: this.timerFrames,
      bannerText: this.bannerText,
      bannerSub: this.bannerSub,
      winner: this.winner,
      calloutText: this.calloutText,
      calloutSide: this.calloutSide,
      calloutTone: this.calloutTone,
      calloutKey: this.calloutKey,
      pendingThrowDefender: this.pendingThrow?.defenderId ?? null,
      pendingThrowBreak: this.pendingThrow?.breakType ?? '1+2',
      p1: this.serializeFighter(this.p1),
      p2: this.serializeFighter(this.p2),
      fx,
    });
  }

  private gatherAiInput(): void {
    const ai = this.p2;
    const p1 = this.p1;
    ai.moveAxisX = 0;
    ai.moveAxisZ = 0;
    ai.holdingBack = false;
    ai.holdingFwd = false;
    ai.holdingCrouch = false;
    ai.wantDashBack = false;
    ai.wantDashFwd = false;

    if (this.mode === 'training') {
      if (this.trainingDummy === 'guard') ai.holdingBack = true;
      else if (this.trainingDummy === 'crouch') {
        ai.holdingCrouch = true;
        ai.holdingBack = true;
      } else if (this.trainingDummy !== 'sparring') return;
    }

    const dist = _dir.subVectors(p1.pos, ai.pos).length();
    const diffMult = this.difficulty === 'rookie' ? 0.44 : this.difficulty === 'fighter' ? 0.72 : 0.96;

    if (p1.move && p1.moveFrame >= 2 && p1.moveFrame < p1.move.startup + 2 && dist < 2.8) {
      if (Math.random() < diffMult * 0.2) {
        if (p1.move.height === 'LOW' && this.difficulty !== 'rookie') {
          ai.holdingCrouch = true;
          ai.holdingBack = true;
          return;
        } else if (p1.move.height === 'HIGH' && this.difficulty === 'master' && Math.random() < 0.4) {
          ai.holdingCrouch = true;
          return;
        } else if (!p1.move.homing && Math.random() < 0.35 && ai.sidestepFrames === 0) {
          this.aiSidestepDir = Math.random() < 0.5 ? 1 : -1;
          ai.moveAxisZ = this.aiSidestepDir;
        } else {
          ai.holdingBack = true;
          return;
        }
      }
    }

    // Punish unsafe blocked moves
    if (p1.move && p1.moveFrame > p1.move.startup + p1.move.active && p1.moveConnected && p1.move.onBlock <= -11 && ai.blockstunFrames === 0 && dist < 2.25) {
      if (Math.random() < diffMult) {
        this.queueSlot(ai, Math.random() < 0.55 ? 'fwd_rp' : 'rp');
        return;
      }
    }

    // Juggle follow-up
    if (p1.airborne && dist < 2.3 && this.difficulty !== 'rookie') {
      if (!ai.move) this.queueSlot(ai, Math.random() < 0.55 ? 'rp' : 'lp');
      return;
    }

    if (this.aiChainQueued && ai.move) {
      this.queueSlot(ai, this.aiChainQueued);
      this.aiChainQueued = null;
      return;
    }

    this.aiDecisionTimer--;
    if (this.aiDecisionTimer <= 0) {
      const r = Math.random();
      const baseThink = this.difficulty === 'rookie' ? 38 : this.difficulty === 'fighter' ? 24 : 15;
      this.aiDecisionTimer = Math.floor(baseThink + Math.random() * 18);

      if (dist > 2.65) {
        this.aiAction = r < 0.72 ? 'approach' : r < 0.9 ? 'sidestep' : 'idle';
        this.aiSidestepDir = Math.random() < 0.5 ? 1 : -1;
      } else if (dist < 1.38) {
        if (r < 0.52) {
          this.aiAction = 'attack';
          if (r < 0.22) {
            this.aiIntendedSlot = 'lp';
            this.aiChainQueued = Math.random() < 0.5 ? 'lp_rp' : 'lp_chain';
          } else if (r < 0.36) {
            this.aiIntendedSlot = 'throw_12';
          } else {
            this.aiIntendedSlot = 'rp';
          }
        } else if (r < 0.74) this.aiAction = 'retreat';
        else {
          this.aiAction = 'sidestep';
          this.aiSidestepDir = Math.random() < 0.5 ? 1 : -1;
        }
      } else {
        if (r < 0.54) {
          this.aiAction = 'attack';
          const mr = Math.random();
          if (mr < 0.22) {
            this.aiIntendedSlot = 'lp';
            if (Math.random() < 0.55) this.aiChainQueued = Math.random() < 0.5 ? 'lp_rp' : 'lp_chain';
          } else if (mr < 0.42) {
            this.aiIntendedSlot = 'rp';
            if (Math.random() < 0.45) this.aiChainQueued = 'rp_chain';
          } else if (mr < 0.58) {
            this.aiIntendedSlot = 'lk';
            if (Math.random() < 0.45) this.aiChainQueued = 'lk_chain';
          } else if (mr < 0.72) {
            this.aiIntendedSlot = 'crouch_lk';
          } else if (mr < 0.84) {
            this.aiIntendedSlot = 'fwd_rp';
          } else if (mr < 0.93) {
            this.aiIntendedSlot = 'special_34';
          } else {
            this.aiIntendedSlot = 'back_rp';
          }
        } else if (r < 0.74) {
          this.aiAction = 'sidestep';
          this.aiSidestepDir = Math.random() < 0.5 ? 1 : -1;
        } else if (r < 0.88) this.aiAction = 'retreat';
        else this.aiAction = 'crouch';
      }
    }

    if (this.aiAction === 'approach') {
      ai.moveAxisX = 1;
      if (dist > 3.6 && Math.random() < 0.04) ai.wantDashFwd = true;
    } else if (this.aiAction === 'retreat') {
      ai.moveAxisX = -1;
      ai.holdingBack = true;
      if (dist < 2.2 && Math.random() < 0.05) ai.wantDashBack = true;
    } else if (this.aiAction === 'sidestep') {
      ai.moveAxisZ = this.aiSidestepDir;
    } else if (this.aiAction === 'crouch') {
      ai.holdingCrouch = true;
      ai.holdingBack = true;
    } else if (this.aiAction === 'attack' && this.aiIntendedSlot) {
      if (this.tryStartSlot(ai, this.aiIntendedSlot)) {
        this.aiIntendedSlot = null;
        this.aiAction = 'idle';
      }
    }
  }

  private stepFighter(f: FighterState, opp: FighterState): void {
    _dir.subVectors(opp.pos, f.pos);
    _dir.y = 0;
    const dist = _dir.length() || 0.001;
    _dir.divideScalar(dist);
    _right.crossVectors(_up, _dir).normalize();

    if (!f.airborne && f.knockdownFrames <= 0 && !f.move) {
      f.facingYaw = Math.atan2(_dir.x, _dir.z);
    }

    if (f.airborne || f.knockdownFrames > 0 || f.wakeupFrames > 0) {
      this.stepPhysicsAndGravity(f);
      return;
    }

    if (f.hitstunFrames > 0) {
      f.hitstunFrames--;
      if (f.hitstunFrames === 0) {
        opp.comboCount = 0;
        opp.comboDamage = 0;
      }
      return;
    }
    if (f.blockstunFrames > 0) {
      f.blockstunFrames--;
      return;
    }

    if (f.bufferTimer > 0) {
      f.bufferTimer--;
      if (f.bufferedSlot && this.tryStartSlot(f, f.bufferedSlot)) return;
      if (f.bufferTimer === 0) f.bufferedSlot = null;
    }

    if (f.move) {
      f.moveFrame++;
      const total = f.move.startup + f.move.active + f.move.recovery;
      if (f.moveFrame <= f.move.startup) {
        const stepPerFrame = (f.move.stepForward / f.move.startup) * 0.92;
        f.pos.addScaledVector(_dir, stepPerFrame);
      } else if (f.moveFrame >= f.move.startup + f.move.active && !f.moveConnected && !f.moveWhiffed) {
        f.moveWhiffed = true;
      }
      if (f.moveFrame >= total) {
        f.move = null;
        f.moveFrame = 0;
      }
      return;
    }

    if (f.crouchDashFrames > 0) {
      f.crouchDashFrames--;
      f.pos.addScaledVector(_dir, f.character.dashSpeed * 0.92);
      return;
    }

    if (f.wantCrouchDash) {
      f.crouchDashFrames = 18;
      f.dashFrames = 0;
      combatSound.playSidestep();
      return;
    }

    if (f.dashFrames > 0) {
      f.dashFrames--;
      const spd = f.dashFrames > 5 ? f.character.dashSpeed : f.character.dashSpeed * 0.48;
      f.pos.addScaledVector(f.dashDir, spd);
      return;
    }

    if (f.wantDashBack) {
      f.dashFrames = 13;
      f.dashDir.copy(_dir).negate();
      combatSound.playSidestep();
      return;
    }
    if (f.wantDashFwd) {
      f.dashFrames = 12;
      f.dashDir.copy(_dir);
      combatSound.playSidestep();
      return;
    }

    if (f.sidestepFrames > 0) {
      f.sidestepFrames--;
      f.pos.addScaledVector(_right, f.sidestepSign * f.character.sidestepSpeed);
      return;
    }

    if (f.moveAxisZ !== 0 && !f.holdingCrouch) {
      f.sidestepSign = f.moveAxisZ > 0 ? -1 : 1;
      f.sidestepFrames = 12;
      combatSound.playSidestep();
      return;
    }

    if (!f.holdingCrouch && f.moveAxisX !== 0) {
      const walkSpeed = f.moveAxisX > 0 ? f.character.walkSpeed : f.character.walkSpeed * 0.78;
      f.pos.addScaledVector(_dir, f.moveAxisX * walkSpeed);
    }
  }

  private stepPhysicsAndGravity(f: FighterState): void {
    if (f.airborne) {
      f.pos.y += f.vy * FIXED_DT;
      f.vy -= 17.5 * FIXED_DT;
      f.airSpin += 0.085;
      if (f.pos.y <= 0) {
        f.pos.y = 0;
        f.vy = 0;
        f.airborne = false;
        f.airSpin = 0;
        f.knockdownFrames = 32;
        f.juggleHits = 0;
        this.screenShake = Math.max(this.screenShake, 0.14);
        combatSound.playBlock(true);
      }
      return;
    }
    if (f.knockdownFrames > 0) {
      f.knockdownFrames--;
      if (f.knockdownFrames === 0) {
        f.wakeupFrames = 18;
        const other = f.id === 'p1' ? this.p2 : this.p1;
        other.comboCount = 0;
        other.comboDamage = 0;
      }
      return;
    }
    if (f.wakeupFrames > 0) f.wakeupFrames--;
  }

  private resolveSpacingAndBounds(): void {
    _dir.subVectors(this.p2.pos, this.p1.pos);
    _dir.y = 0;
    const dist = _dir.length() || 0.001;
    const minSep = 0.88;
    if (dist < minSep) {
      const push = (minSep - dist) * 0.5;
      _dir.divideScalar(dist);
      this.p1.pos.addScaledVector(_dir, -push);
      this.p2.pos.addScaledVector(_dir, push);
    }

    [this.p1, this.p2].forEach((f) => {
      const r = Math.hypot(f.pos.x, f.pos.z);
      if (r > ARENA_RADIUS) {
        const s = ARENA_RADIUS / r;
        f.pos.x *= s;
        f.pos.z *= s;
      }
    });
  }

  private checkAttackHit(att: FighterState, def: FighterState): void {
    const m = att.move;
    if (!m || att.moveConnected) return;
    if (att.moveFrame < m.startup || att.moveFrame >= m.startup + m.active) return;
    if (def.knockdownFrames > 0 || def.wakeupFrames > 6) return;

    const fx = Math.sin(att.facingYaw);
    const fz = Math.cos(att.facingYaw);
    const rx = fz;
    const rz = -fx;

    const dx = def.pos.x - att.pos.x;
    const dz = def.pos.z - att.pos.z;
    const distFwd = dx * fx + dz * fz;
    const distLat = Math.abs(dx * rx + dz * rz);

    if (distFwd < -0.15 || distFwd > m.range) return;

    if (!m.homing && distLat > m.trackingWidth && distFwd <= m.range + 0.15) {
      if (!att.moveEvaded) {
        att.moveEvaded = true;
        combatSound.playEvade();
        this.setCallout('EVADE', def.id, 'sky');
        this.recordFrame(att.id, {
          moveName: m.name,
          input: m.input,
          height: m.height,
          startup: m.startup,
          advantage: -8,
          outcome: 'EVADE',
          damage: 0,
        });
      }
      return;
    }

    if (distLat > m.trackingWidth && !m.homing) return;

    // Duck under HIGH moves & Throws! (crouch dash also high-crushes!)
    const defLowProfile = (def.holdingCrouch || def.crouchDashFrames > 0) && !def.airborne && !def.move;
    if ((m.height === 'HIGH' || m.height === 'THROW') && defLowProfile) {
      if (!att.moveDucked) {
        att.moveDucked = true;
        combatSound.playEvade();
        this.setCallout(m.height === 'THROW' ? 'THROW DUCK' : 'DUCK', def.id, 'emerald');
        this.recordFrame(att.id, {
          moveName: m.name,
          input: m.notation,
          height: m.height,
          startup: m.startup,
          advantage: -9,
          outcome: 'DUCK',
          damage: 0,
        });
      }
      return;
    }

    // Grab connects -> enter crisp exact Throw Tech window!
    if (m.height === 'THROW') {
      if (def.airborne) return;
      att.moveConnected = true;
      const breakType: ThrowBreakType = m.throwBreak ?? '1+2';
      this.pendingThrow = {
        attackerId: att.id,
        defenderId: def.id,
        move: m,
        breakType,
        framesLeft: 14,
      };
      combatSound.playBlock(true);
      this.setCallout(`BREAK ${breakType}!`, def.id, 'gold');
      this.emitHud();
      return;
    }

    att.moveConnected = true;
    const impactPos = _tmp.lerpVectors(att.pos, def.pos, 0.56);
    impactPos.y = def.pos.y + (m.height === 'LOW' ? 0.35 : m.height === 'MID' ? 1.08 : 1.48);

    const isCounter = Boolean(def.move && def.moveFrame <= def.move.startup + def.move.active);
    const isPunish = Boolean(def.move && def.moveFrame > def.move.startup + def.move.active);
    const canBlock =
      !isCounter &&
      !isPunish &&
      !def.airborne &&
      !def.move &&
      def.hitstunFrames === 0 &&
      def.sidestepFrames === 0;

    // Low Parry! Pressing df (d+f) within window against a LOW attack parries it cleanly for huge punish advantage!
    const defBuf = def.id === 'p1' ? this.p1Buffer : this.p2Buffer;
    if (canBlock && m.height === 'LOW' && def.holdingCrouch && def.holdingFwd && defBuf.canLowParry()) {
      att.move = null;
      att.airborne = true;
      att.vy = 4.2;
      att.hitstunFrames = 32;
      this.hitstopFrames = 10;
      this.screenShake = 0.2;
      this.camZoomPunch = Math.max(this.camZoomPunch, 0.42);
      this.setRimFlash(def, 'parry', 16);
      combatSound.playLowParry();
      this.spawnHitFx(impactPos, '#f59e0b', 16);
      this.setCallout('LOW PARRY', def.id, 'gold');
      this.recordFrame(att.id, {
        moveName: m.name,
        input: m.notation,
        height: m.height,
        startup: m.startup,
        advantage: -16,
        outcome: 'LOW PARRY',
        damage: 0,
        isUnsafe: true,
      });
      return;
    }

    let blocked = false;
    if (canBlock) {
      if (m.height === 'LOW') blocked = def.holdingCrouch && def.holdingBack;
      else blocked = def.holdingBack && !def.holdingCrouch;
    }

    _dir.set(fx, 0, fz);

    if (blocked) {
      // Just-Frame Electric Steel Hand overrides block advantage to +2 with strong pushback!
      const adv = att.moveJustFrame ? 2 : m.onBlock;
      def.blockstunFrames = Math.max(8, m.recovery + adv);
      def.pos.addScaledVector(_dir, att.moveJustFrame ? m.pushbackBlock * 1.35 : m.pushbackBlock);
      this.hitstopFrames = Math.max(3, m.hitstop - 2);
      this.setRimFlash(def, att.moveJustFrame ? 'just' : 'guard', 10);
      combatSound.playBlock(Boolean(m.isSteelHand || m.homing));
      this.spawnHitFx(impactPos, att.moveJustFrame ? '#fde047' : '#7dd3fc', att.moveJustFrame ? 14 : 8);

      const isUnsafe = adv <= -10;
      if (att.moveJustFrame) this.setCallout('PLUS +2', att.id, 'gold');
      else if (isUnsafe) this.setCallout(`${adv}F PUNISH`, def.id, 'emerald');
      this.recordFrame(att.id, {
        moveName: att.moveJustFrame ? `Electric ${m.name}` : m.name,
        input: m.notation,
        height: m.height,
        startup: m.startup,
        advantage: adv,
        outcome: att.moveJustFrame ? 'JUST' : 'BLOCK',
        damage: 0,
        isUnsafe,
      });
      return;
    }

    let dmg = att.moveJustFrame ? Math.round(m.damage * 1.15) : m.damage;
    if (def.airborne) {
      const scale = Math.max(0.45, 1 - def.juggleHits * 0.14);
      dmg = Math.round(dmg * scale);
      def.juggleHits++;
    } else if (isCounter) {
      dmg = Math.round(dmg * 1.2);
    } else if (isPunish) {
      dmg = Math.round(dmg * 1.15);
    }

    def.hp = Math.max(0, def.hp - dmg);
    def.move = null;
    def.moveFrame = 0;
    def.bufferedSlot = null;
    def.sidestepFrames = 0;
    def.dashFrames = 0;
    def.crouchDashFrames = 0;
    def.pos.addScaledVector(_dir, m.pushbackHit);

    att.comboCount += 1;
    att.comboDamage += dmg;

    const adv = isCounter && m.onCounterHit !== undefined ? m.onCounterHit : m.onHit;

    if (m.launches && !def.airborne) {
      def.airborne = true;
      def.vy = (m.launchVelY ?? 6.45) + (att.moveJustFrame ? 0.45 : 0);
      def.airSpin = 0;
      def.juggleHits = 1;
      def.hitstunFrames = 32;
    } else if (def.airborne) {
      def.vy = Math.max(3.4, def.vy * 0.25 + 3.25);
      def.hitstunFrames = 26;
    } else if (m.knockdown || (isCounter && m.height === 'LOW')) {
      def.airborne = true;
      def.vy = 3.2;
      def.hitstunFrames = 28;
    } else {
      def.hitstunFrames = Math.max(12, m.recovery + adv);
    }

    const heavyTier = isCounter || att.moveJustFrame || Boolean(m.launches);
    this.hitstopFrames = att.moveJustFrame ? m.hitstop + 4 : isCounter ? m.hitstop + 3 : m.hitstop;
    this.screenShake = Math.max(this.screenShake, heavyTier ? 0.26 : m.isSteelHand ? 0.16 : 0.08);
    if (heavyTier) {
      this.camZoomPunch = Math.max(this.camZoomPunch, att.moveJustFrame ? 0.65 : isCounter ? 0.52 : 0.38);
      this.camFovPunch = Math.max(this.camFovPunch, att.moveJustFrame ? 4.2 : 2.6);
      this.setRimFlash(def, att.moveJustFrame ? 'just' : 'counter', 14);
    }

    const fxColor = att.moveJustFrame
      ? '#fde047'
      : isCounter
        ? '#fbbf24'
        : m.isSteelHand
          ? '#38bdf8'
          : isPunish
            ? '#34d399'
            : '#f43f5e';
    this.spawnHitFx(impactPos, fxColor, heavyTier ? 18 : 11);
    combatSound.playHit(Boolean(m.launches || m.knockdown || m.damage >= 20), isCounter || att.moveJustFrame, Boolean(m.isSteelHand));

    if (att.moveJustFrame) this.setCallout('ELECTRIC!', att.id, 'gold');
    else if (isCounter) this.setCallout('COUNTER', att.id, 'gold');
    else if (isPunish) this.setCallout('PUNISH', att.id, 'emerald');
    else if (m.launches && def.airborne) this.setCallout('LAUNCH', att.id, 'sky');

    this.recordFrame(att.id, {
      moveName: att.moveJustFrame ? `Electric ${m.name}` : m.name,
      input: m.notation,
      height: m.height,
      startup: m.startup,
      advantage: adv,
      outcome: att.moveJustFrame ? 'JUST' : isCounter ? 'COUNTER' : isPunish ? 'PUNISH' : 'HIT',
      damage: dmg,
    });
  }

  private recordFrame(attId: 'p1' | 'p2', readout: FrameReadout): void {
    if (attId === 'p1') this.p1.lastFrameReadout = readout;
    else this.p2.lastFrameReadout = readout;
  }

  private setCallout(text: string, side: 'p1' | 'p2', tone: 'gold' | 'crimson' | 'sky' | 'emerald'): void {
    this.calloutText = text;
    this.calloutSide = side;
    this.calloutTone = tone;
    this.calloutKey++;
    this.calloutClearFrames = 56;
  }

  private spawnHitFx(origin: THREE.Vector3, colorHex: string, sparkCount: number, recordSync = true): void {
    if (recordSync && this.mode === 'online' && this.onlineRole === 'p1') {
      this.pendingFxSync = {
        x: Math.round(origin.x * 100) / 100,
        y: Math.round(origin.y * 100) / 100,
        z: Math.round(origin.z * 100) / 100,
        color: colorHex,
        count: sparkCount,
      };
    }
    const ringMat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, depthWrite: false });
    const ring = new THREE.Mesh(this.fxGeoRing, ringMat);
    ring.position.copy(origin);
    ring.lookAt(this.camera.position);
    this.scene.add(ring);

    const sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }> = [];
    for (let i = 0; i < sparkCount; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? '#ffffff' : colorHex });
      const s = new THREE.Mesh(this.fxGeoSpark, mat);
      s.position.copy(origin);
      const ang = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.35) * 4.5;
      const spd = 2.8 + Math.random() * 5.2;
      const vel = new THREE.Vector3(Math.cos(ang) * spd, elev, Math.sin(ang) * spd);
      s.lookAt(origin.x + vel.x, origin.y + vel.y, origin.z + vel.z);
      this.scene.add(s);
      sparks.push({ mesh: s, vel });
    }
    this.fxPool.push({ ring, sparks, life: 0.24, maxLife: 0.24 });
  }

  private updateFx(dt: number): void {
    for (let i = this.fxPool.length - 1; i >= 0; i--) {
      const fx = this.fxPool[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        this.scene.remove(fx.ring);
        (fx.ring.material as THREE.Material).dispose();
        for (const sp of fx.sparks) {
          this.scene.remove(sp.mesh);
          (sp.mesh.material as THREE.Material).dispose();
        }
        this.fxPool.splice(i, 1);
        continue;
      }
      const p = 1 - fx.life / fx.maxLife;
      fx.ring.scale.setScalar(1 + p * 2.8);
      (fx.ring.material as THREE.MeshBasicMaterial).opacity = 1 - p;
      fx.ring.lookAt(this.camera.position);
      for (const sp of fx.sparks) {
        sp.vel.y -= 9.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.scale.setScalar(1 - p * 0.85);
      }
    }
  }

  private endRoundByKO(): void {
    this.phase = 'ROUND_END';
    this.phaseTimerFrames = 116;
    this.hitstopFrames = 14;
    this.screenShake = 0.34;
    const isFinalRound = this.p1Rounds >= 1 && this.p2.hp <= 0 || this.p2Rounds >= 1 && this.p1.hp <= 0;
    this.slowMoTimer = isFinalRound ? 0.85 : 0.45;
    this.camZoomPunch = isFinalRound ? 1.15 : 0.65;
    this.camFovPunch = isFinalRound ? 6.5 : 3.2;
    combatSound.playKOImpact();
    combatSound.playRoundGong(true);

    if (this.p1.hp <= 0 && this.p2.hp <= 0) {
      this.bannerText = 'DOUBLE KO';
      this.bannerSub = '';
      this.p1Rounds++;
      this.p2Rounds++;
    } else if (this.p2.hp <= 0) {
      this.p1Rounds++;
      this.bannerText = 'K.O.';
      this.bannerSub = `${this.p1.character.name} TAKES ROUND ${this.roundNumber}`;
      this.p2.airborne = true;
      this.p2.vy = 4.2;
    } else {
      this.p2Rounds++;
      this.bannerText = 'K.O.';
      this.bannerSub = `${this.p2.character.name} TAKES ROUND ${this.roundNumber}`;
      this.p1.airborne = true;
      this.p1.vy = 4.2;
    }
    this.emitHud();
  }

  private endRoundByTimeout(): void {
    this.phase = 'ROUND_END';
    this.phaseTimerFrames = 110;
    combatSound.playRoundGong(true);
    const p1Pct = this.p1.hp / this.p1.character.maxHp;
    const p2Pct = this.p2.hp / this.p2.character.maxHp;
    if (p1Pct > p2Pct) {
      this.p1Rounds++;
      this.bannerText = 'TIME OVER';
      this.bannerSub = `${this.p1.character.name} WINS`;
    } else if (p2Pct > p1Pct) {
      this.p2Rounds++;
      this.bannerText = 'TIME OVER';
      this.bannerSub = `${this.p2.character.name} WINS`;
    } else {
      this.bannerText = 'DRAW';
      this.bannerSub = '';
    }
    this.emitHud();
  }

  private derivePoseState(f: FighterState) {
    if (this.phase === 'ROUND_END' && f.hp > 0 && (this.p1.hp <= 0 || this.p2.hp <= 0)) {
      return { state: 'victory' as const, progress: 0, phase: 'active' as const };
    }
    if (f.airborne) return { state: 'launched' as const, progress: 0, phase: 'active' as const };
    if (f.knockdownFrames > 0) return { state: 'knockdown' as const, progress: 0, phase: 'recovery' as const };
    if (f.wakeupFrames > 0) return { state: 'wakeup' as const, progress: 1 - f.wakeupFrames / 18, phase: 'recovery' as const };
    if (f.hitstunFrames > 0) return { state: 'hitstun' as const, progress: 0, phase: 'recovery' as const };
    if (f.blockstunFrames > 0) return { state: 'blockstun' as const, progress: 0, phase: 'recovery' as const };
    if (f.move) {
      const m = f.move;
      if (f.moveFrame <= m.startup) return { state: 'attack' as const, progress: f.moveFrame / m.startup, phase: 'startup' as const };
      if (f.moveFrame <= m.startup + m.active) return { state: 'attack' as const, progress: (f.moveFrame - m.startup) / m.active, phase: 'active' as const };
      return { state: 'attack' as const, progress: (f.moveFrame - m.startup - m.active) / m.recovery, phase: 'recovery' as const };
    }
    if (f.crouchDashFrames > 0) return { state: 'crouch_dash' as const, progress: 0, phase: 'active' as const };
    if (f.dashFrames > 0) {
      const isBack = f.dashDir.dot(_dir.subVectors(f.id === 'p1' ? this.p2.pos : this.p1.pos, f.pos)) < 0;
      return { state: isBack ? ('dash_back' as const) : ('dash_fwd' as const), progress: 0, phase: 'active' as const };
    }
    if (f.sidestepFrames > 0) return { state: 'sidestep' as const, progress: 0, phase: 'active' as const };
    if (f.holdingCrouch) return { state: 'crouch' as const, progress: 0, phase: 'active' as const };
    if (f.holdingBack && f.moveAxisX === 0) return { state: 'guard' as const, progress: 0, phase: 'active' as const };
    if (f.moveAxisX !== 0) return { state: 'walk' as const, progress: 0, phase: 'active' as const };
    return { state: 'idle' as const, progress: 0, phase: 'active' as const };
  }

  private getRimFlashColor(kind: RimFlashKind): string | null {
    switch (kind) {
      case 'guard': return '#e2e8f0';
      case 'parry': return '#f59e0b';
      case 'break': return '#34d399';
      case 'counter': return '#fbbf24';
      case 'just': return '#fde047';
      default: return null;
    }
  }

  private syncTransforms(): void {
    [this.p1, this.p2].forEach((f) => {
      // Micro hitstop tremor on struck fighter makes heavy impacts snap!
      const tremor =
        this.hitstopFrames > 0 && f.hitstunFrames > 0
          ? (Math.random() - 0.5) * 0.085
          : 0;
      f.rig.root.position.set(f.pos.x + tremor, 0, f.pos.z);
      f.rig.root.rotation.y = f.facingYaw;
      const derived = this.derivePoseState(f);
      applyFighterPose(f.rig, {
        time: this.simTime,
        state: derived.state,
        poseStyle: f.move?.pose ?? null,
        moveProgress: derived.progress,
        movePhase: derived.phase,
        moveSide: f.sidestepSign,
        walkDir: f.moveAxisX || 1,
        heightOffset: f.pos.y,
        airSpin: f.airSpin,
        isSteelActive: Boolean(f.move?.isSteelHand),
        isJustFrame: f.moveJustFrame,
        rimFlashColor: f.rimFlashFrames > 0 ? this.getRimFlashColor(f.rimFlashKind) : null,
        rimFlashIntensity: f.rimFlashFrames > 0 ? Math.min(1, f.rimFlashFrames / 12) : 0,
      });
    });
  }

  private updateLimbTrails(dt: number): void {
    const drive = (f: FighterState, pool: LimbTrailPool) => {
      const m = f.move;
      const inArc = Boolean(m && f.moveFrame >= Math.max(1, m.startup - 2) && f.moveFrame <= m.startup + m.active + 2);
      const trailColor = !m
        ? '#38bdf8'
        : f.moveJustFrame || m.height === 'THROW'
          ? '#fde047'
          : m.homing
            ? '#38bdf8'
            : m.height === 'LOW'
              ? '#fb923c'
              : m.height === 'MID'
                ? '#f59e0b'
                : '#e2e8f0';

      const pose = m?.pose ?? null;
      const useLH = inArc && (pose === 'jab' || pose === 'hook' || pose === 'throw_grab');
      const useRH = inArc && (pose === 'cross' || pose === 'straight_heavy' || pose === 'uppercut' || pose === 'backfist' || pose === 'throw_grab');
      const useLF = inArc && (pose === 'roundhouse');
      const useRF = inArc && (pose === 'knee_strike' || pose === 'high_kick' || pose === 'spin_kick' || pose === 'low_sweep' || pose === 'low_poke');

      pool.sample('leftHand', f.rig.leftHandTip, f.rig.leftWristBase, trailColor, useLH, dt);
      pool.sample('rightHand', f.rig.rightHandTip, f.rig.rightWristBase, trailColor, useRH, dt);
      pool.sample('leftFoot', f.rig.leftFootTip, f.rig.leftAnkleBase, trailColor, useLF, dt);
      pool.sample('rightFoot', f.rig.rightFootTip, f.rig.rightAnkleBase, trailColor, useRF, dt);
    };

    drive(this.p1, this.p1Trails);
    drive(this.p2, this.p2Trails);
  }

  private updateCamera(dt: number): void {
    _mid.lerpVectors(this.p1.pos, this.p2.pos, 0.5);
    const sep = Math.hypot(this.p2.pos.x - this.p1.pos.x, this.p2.pos.z - this.p1.pos.z);

    this.camZoomPunch = THREE.MathUtils.damp(this.camZoomPunch, 0, 5.5, dt);
    this.camFovPunch = THREE.MathUtils.damp(this.camFovPunch, 0, 5.8, dt);

    const targetFov = THREE.MathUtils.clamp(44 - this.camFovPunch, 34, 48);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.phase === 'TITLE') {
      const orbit = this.simTime * 0.22;
      _camGoal.set(Math.sin(orbit) * 6.2, 2.35, Math.cos(orbit) * 6.2);
      _lookGoal.set(0, 1.05, 0);
    } else if (this.phase === 'SELECT') {
      _camGoal.set(0, 2.05, 5.2);
      _lookGoal.set(0, 1.05, 0);
    } else {
      const axisAngle = Math.atan2(this.p2.pos.z - this.p1.pos.z, this.p2.pos.x - this.p1.pos.x);
      const sideOffset = this.mode === 'online' && this.onlineRole === 'p2' ? -Math.PI / 2 : Math.PI / 2;
      const desiredCamAngle = axisAngle + sideOffset;
      let diff = desiredCamAngle - this.camAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.camAngle += diff * (1 - Math.exp(-5.5 * dt));

      const targetDist = THREE.MathUtils.clamp(4.45 + sep * 0.72 - this.camZoomPunch, 3.85, 7.8);
      this.camDist = THREE.MathUtils.damp(this.camDist, targetDist, 6.5, dt);

      _camGoal.set(
        _mid.x + Math.cos(this.camAngle) * this.camDist,
        2.08 + Math.max(this.p1.pos.y, this.p2.pos.y) * 0.25 - this.camZoomPunch * 0.16,
        _mid.z + Math.sin(this.camAngle) * this.camDist,
      );
      _lookGoal.set(_mid.x, 1.08 + Math.max(this.p1.pos.y, this.p2.pos.y) * 0.35, _mid.z);
    }

    this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _camGoal.x, 7.5, dt);
    this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _camGoal.y, 7.5, dt);
    this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _camGoal.z, 7.5, dt);

    this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _lookGoal.x, 9, dt);
    this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _lookGoal.y, 9, dt);
    this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _lookGoal.z, 9, dt);

    const shakeX = (Math.random() - 0.5) * this.screenShake;
    const shakeY = (Math.random() - 0.5) * this.screenShake;
    this.camera.position.set(this.camCurrentPos.x + shakeX, this.camCurrentPos.y + shakeY, this.camCurrentPos.z);
    this.camera.lookAt(this.camCurrentLook);
  }

  private emitHud(): void {
    const dist = Math.hypot(this.p2.pos.x - this.p1.pos.x, this.p2.pos.z - this.p1.pos.z);
    this.callbacks.onHud({
      phase: this.phase,
      mode: this.mode,
      stageId: this.stageId,
      difficulty: this.difficulty,
      trainingDummy: this.trainingDummy,
      p1CharId: this.p1.character.id,
      p2CharId: this.p2.character.id,
      roundNumber: this.roundNumber,
      p1Rounds: this.p1Rounds,
      p2Rounds: this.p2Rounds,
      p1Hp: Math.ceil(this.p1.hp),
      p1MaxHp: this.p1.character.maxHp,
      p1TrailHp: this.p1.trailHp,
      p2Hp: Math.ceil(this.p2.hp),
      p2MaxHp: this.p2.character.maxHp,
      p2TrailHp: this.p2.trailHp,
      timer: Math.ceil(this.timerFrames / 60),
      bannerText: this.bannerText,
      bannerSub: this.bannerSub,
      p1Combo: this.p1.comboCount,
      p1ComboDmg: this.p1.comboDamage,
      p2Combo: this.p2.comboCount,
      p2ComboDmg: this.p2.comboDamage,
      calloutText: this.calloutText,
      calloutSide: this.calloutSide,
      calloutTone: this.calloutTone,
      calloutKey: this.calloutKey,
      p1Frame: this.p1.lastFrameReadout,
      p2Frame: this.p2.lastFrameReadout,
      p1MoveName: this.p1.move?.name ?? '',
      p1Ducking: this.p1.holdingCrouch,
      p1Guarding: this.p1.holdingBack && !this.p1.move,
      p1CrouchDash: this.p1.crouchDashFrames > 0,
      throwTechPrompt: Boolean(
        this.pendingThrow && (this.mode === 'local2p' || this.pendingThrow.defenderId === (this.onlineRole ?? 'p1')),
      ),
      throwTechDefender: this.pendingThrow?.defenderId ?? null,
      throwBreakRequired: this.pendingThrow?.breakType ?? '1+2',
      winner: this.winner,
      distance: dist,
      onlineRole: this.onlineRole,
      onlinePingMs: this.onlinePingMs,
      p1InputHistory: this.p1Buffer.getHistory(),
      p2InputHistory: this.p2Buffer.getHistory(),
      p1Device: this.p1Device,
      p2Device: this.p2Device,
      gamepadCount: this.gamepadCount,
      slowMoActive: this.slowMoTimer > 0.05,
      setFormat: this.setFormat,
      p1SetWins: this.p1SetWins,
      p2SetWins: this.p2SetWins,
    });
  }

  public resize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(320, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public dispose(): void {
    this.disposed = true;
    this.clearPendingChord();
    this.stopLoop();
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);

    this.fxPool.forEach((fx) => {
      this.scene.remove(fx.ring);
      (fx.ring.material as THREE.Material).dispose();
      fx.sparks.forEach((sp) => {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
      });
    });
    this.fxGeoRing.dispose();
    this.fxGeoSpark.dispose();
    this.p1Trails.dispose();
    this.p2Trails.dispose();
    this.p1.rig.dispose();
    this.p2.rig.dispose();
    this.arena.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
