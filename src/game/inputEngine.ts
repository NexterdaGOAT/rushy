import { InputDevice, InputHistoryEntry } from './types';

export const BTN_1 = 1; // LP (J / X)
export const BTN_2 = 2; // RP (K / Y)
export const BTN_3 = 4; // LK (U / A)
export const BTN_4 = 8; // RK (I / B)

interface RawSample {
  dir: number;     // numpad 1..9 relative to facing side (6=fwd, 4=back, 2=down, 3=df, 1=db, 8=ss, 5=n)
  buttons: number; // bitmask
  frame: number;
}

export interface GamepadRead {
  connected: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  stepUp: boolean;
  stepDown: boolean;
  btn1: boolean;
  btn2: boolean;
  btn3: boolean;
  btn4: boolean;
  throw12: boolean;
  special34: boolean;
  throw13: boolean;
  throw24: boolean;
  anyActive: boolean;
}

const EMPTY_PAD: GamepadRead = {
  connected: false,
  left: false,
  right: false,
  up: false,
  down: false,
  stepUp: false,
  stepDown: false,
  btn1: false,
  btn2: false,
  btn3: false,
  btn4: false,
  throw12: false,
  special34: false,
  throw13: false,
  throw24: false,
  anyActive: false,
};

export function readGamepads(): { pads: [GamepadRead, GamepadRead]; count: number } {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) {
    return { pads: [EMPTY_PAD, EMPTY_PAD], count: 0 };
  }
  const raw = navigator.getGamepads();
  const valid: Gamepad[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (p && p.connected) valid.push(p);
  }

  const parse = (p?: Gamepad): GamepadRead => {
    if (!p) return EMPTY_PAD;
    const axX = p.axes[0] ?? 0;
    const axY = p.axes[1] ?? 0;
    const dead = 0.38;

    const btn = (idx: number) => Boolean(p.buttons[idx]?.pressed);
    const left = btn(14) || axX < -dead;
    const right = btn(15) || axX > dead;
    const up = btn(12) || axY < -dead;
    const down = btn(13) || axY > dead;

    // Standard Xbox/PlayStation arcade mapping:
    // X(2)=1(LP), Y(3)=2(RP), A(0)=3(LK), B(1)=4(RK)
    // RB(5)=1+2, LB(4)=3+4, RT(7)=1+3, LT(6)=2+4
    const btn1 = btn(2);
    const btn2 = btn(3);
    const btn3 = btn(0);
    const btn4 = btn(1);
    const throw12 = btn(5);
    const special34 = btn(4);
    const throw13 = btn(7);
    const throw24 = btn(6);

    const anyActive =
      left || right || up || down || btn1 || btn2 || btn3 || btn4 || throw12 || special34 || throw13 || throw24;

    return {
      connected: true,
      left,
      right,
      up,
      down,
      stepUp: up,
      stepDown: false,
      btn1,
      btn2,
      btn3,
      btn4,
      throw12,
      special34,
      throw13,
      throw24,
      anyActive,
    };
  };

  return {
    pads: [parse(valid[0]), parse(valid[1])],
    count: valid.length,
  };
}

export function composeNumpadDir(fwd: boolean, back: boolean, down: boolean, step: boolean): number {
  const f = fwd && !back;
  const b = back && !fwd;
  if (down) {
    if (f) return 3; // df
    if (b) return 1; // db
    return 2;        // d
  }
  if (f) return 6;
  if (b) return 4;
  if (step) return 8;
  return 5;
}

const MAX_BUFFER = 30;
const MAX_HISTORY = 14;

/**
 * Frame-accurate Tekken-style directional & button ring buffer.
 * Supports f,f dash, b,b KBD backdash, qcf, f,n,d,df crouch-dash (2f just-frame electric),
 * while-standing (WS) grace window, and clean arcade Input History snapshots.
 */
export class FighterInputBuffer {
  private samples: RawSample[] = [];
  private history: InputHistoryEntry[] = [];
  private frameCounter = 0;
  private lastDir = 5;
  private lastButtons = 0;
  private prevCrouchFrames = 0;
  private wsWindowFrames = 0;
  private dfJustFrame = 0;
  private lowParryWindow = 0;
  private lastTag = '';
  public device: InputDevice = 'keyboard';

  // Cooldowns so a single motion doesn't double-fire on consecutive frames
  private dashCooldown = 0;
  private cdCooldown = 0;

  public reset(): void {
    this.samples.length = 0;
    this.history.length = 0;
    this.frameCounter = 0;
    this.lastDir = 5;
    this.lastButtons = 0;
    this.prevCrouchFrames = 0;
    this.wsWindowFrames = 0;
    this.dfJustFrame = 0;
    this.lowParryWindow = 0;
    this.lastTag = '';
    this.dashCooldown = 0;
    this.cdCooldown = 0;
  }

  public record(
    dir: number,
    buttons: number,
    device?: InputDevice,
  ): {
    dashFwd: boolean;
    dashBack: boolean;
    crouchDash: boolean;
    qcf: boolean;
    kbdCancel: boolean;
  } {
    this.frameCounter++;
    if (device) this.device = device;
    if (this.dashCooldown > 0) this.dashCooldown--;
    if (this.cdCooldown > 0) this.cdCooldown--;
    if (this.dfJustFrame > 0) this.dfJustFrame--;
    if (this.lowParryWindow > 0) this.lowParryWindow--;

    const isCrouch = dir === 1 || dir === 2 || dir === 3;
    const wasCrouch = this.lastDir === 1 || this.lastDir === 2 || this.lastDir === 3;

    if (isCrouch) {
      this.prevCrouchFrames = Math.min(60, this.prevCrouchFrames + 1);
      this.wsWindowFrames = 0;
    } else if (wasCrouch && this.prevCrouchFrames >= 2) {
      // Released crouch -> open 12-frame While Standing (WS) window!
      this.wsWindowFrames = 12;
      this.prevCrouchFrames = 0;
    } else if (this.wsWindowFrames > 0) {
      this.wsWindowFrames--;
    }

    // Track fresh df (3) press for Low Parry (10f) and Electric Just-Frame (2f)!
    if (dir === 3 && this.lastDir !== 3) {
      this.dfJustFrame = 3; // generous 2-3f electric timing window
      this.lowParryWindow = 10;
    }

    // Push into ring buffer when state changes (or keep frame counts crisp)
    const changed = dir !== this.lastDir || buttons !== this.lastButtons;
    if (changed) {
      this.samples.push({ dir, buttons, frame: this.frameCounter });
      if (this.samples.length > MAX_BUFFER) this.samples.shift();

      this.history.unshift({
        dir,
        buttons,
        frames: 1,
        tag: this.lastTag || undefined,
      });
      this.lastTag = '';
      if (this.history.length > MAX_HISTORY) this.history.pop();
    } else if (this.history.length > 0) {
      this.history[0].frames = Math.min(99, this.history[0].frames + 1);
    }

    let dashFwd = false;
    let dashBack = false;
    let crouchDash = false;
    let qcf = false;
    let kbdCancel = false;

    if (changed) {
      // Detect f,n,d,df crouch dash (6 -> [5] -> 2 -> 3) within 24 frames!
      if (dir === 3 && this.cdCooldown === 0 && this.matchSequence([6, 2, 3], 24)) {
        crouchDash = true;
        this.cdCooldown = 14;
        this.dfJustFrame = 4; // allow crisp electric input right as CD launches!
        this.annotateLatest('CD');
      } else if (dir === 6 && this.cdCooldown === 0 && this.matchSequence([2, 3, 6], 18)) {
        qcf = true;
        this.cdCooldown = 12;
        this.annotateLatest('QCF');
      } else if (dir === 6 && this.dashCooldown === 0 && this.matchDoubleTap(6, 4, 16)) {
        dashFwd = true;
        this.dashCooldown = 10;
        this.annotateLatest('f,f');
      } else if (dir === 4 && this.dashCooldown === 0 && this.matchDoubleTap(4, 1, 16)) {
        dashBack = true;
        this.dashCooldown = 9;
        this.annotateLatest('b,b');
      }

      // Korean Backdash cancel: db (1) -> b (4) cleanly resets dash recovery
      if ((dir === 1 || dir === 4) && this.lastDir !== dir) {
        if (this.matchSequence([4, 1], 14) || this.matchSequence([1, 4], 12)) {
          kbdCancel = true;
        }
      }
    }

    this.lastDir = dir;
    this.lastButtons = buttons;

    return { dashFwd, dashBack, crouchDash, qcf, kbdCancel };
  }

  public annotateLatest(tag: string): void {
    if (this.history.length > 0) {
      this.history[0].tag = tag;
    } else {
      this.lastTag = tag;
    }
  }

  public isWhileStanding(): boolean {
    return this.wsWindowFrames > 0;
  }

  public consumeWhileStanding(): void {
    this.wsWindowFrames = 0;
  }

  public isJustFrame(): boolean {
    return this.dfJustFrame > 0;
  }

  public canLowParry(): boolean {
    return this.lowParryWindow > 0 || this.lastDir === 3;
  }

  public getHistory(): InputHistoryEntry[] {
    return this.history.slice(0, 10).map((e) => ({ ...e }));
  }

  /** Matches an ordered sequence of directions ignoring neutral (5) & duplicates inside windowFrames. */
  private matchSequence(seq: number[], windowFrames: number): boolean {
    let idx = seq.length - 1;
    let latestFrame = -1;
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const s = this.samples[i];
      if (this.frameCounter - s.frame > windowFrames) break;
      if (s.dir === 5) continue;
      if (s.dir === seq[idx]) {
        if (latestFrame < 0) latestFrame = s.frame;
        idx--;
        if (idx < 0) {
          return latestFrame - s.frame <= windowFrames;
        }
      }
    }
    return false;
  }

  /** Matches tap -> neutral/cancel -> tap (e.g. 6->5->6 or 4->(5|1)->4 for KBD). */
  private matchDoubleTap(target: number, altGap: number, windowFrames: number): boolean {
    const n = this.samples.length;
    if (n < 3) return false;
    const last = this.samples[n - 1];
    if (last.dir !== target) return false;

    let sawGap = false;
    for (let i = n - 2; i >= 0; i--) {
      const s = this.samples[i];
      if (last.frame - s.frame > windowFrames) return false;
      if (!sawGap) {
        if (s.dir === 5 || s.dir === altGap) sawGap = true;
        else if (s.dir !== target) return false;
      } else if (s.dir === target) {
        return true;
      }
    }
    return false;
  }
}
