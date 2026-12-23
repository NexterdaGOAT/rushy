import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_CHAR_IDS = new Set([
  'kai',
  'reno',
  'sora',
  'vera',
  'dante',
  'goro',
  'nyx',
  'kane',
  'lyra',
  'boris',
  'zen',
  'tara',
  'viper',
  'jax',
  'mira',
  'volk',
]);

const VALID_STAGE_IDS = new Set([
  'spire',
  'courtyard',
  'twilight',
  'dojo',
  'glacier',
  'foundry',
  'oasis',
  'harbor',
]);

const VALID_MOVE_SLOTS = new Set([
  'lp',
  'lp_chain',
  'lp_rp',
  'rp',
  'rp_chain',
  'lk',
  'lk_chain',
  'rk',
  'fwd_rp',
  'back_rp',
  'crouch_lk',
  'crouch_rk',
  'ws_rp',
  'ws_rk',
  'ff_rk',
  'cd_rp',
  'throw_13',
  'throw_24',
  'throw_12',
  'special_34',
]);

const VALID_SET_FORMATS = new Set(['ft2', 'ft3', 'ft5', 'endless']);
const VALID_RIM_KINDS = new Set(['none', 'guard', 'parry', 'break', 'counter', 'just']);
const VALID_BREAK_TYPES = new Set(['1', '2', '1+2']);

const VALID_PHASES = new Set([
  'ROUND_INTRO',
  'FIGHTING',
  'ROUND_END',
  'MATCH_END',
]);

const VALID_TONES = new Set(['gold', 'crimson', 'sky', 'emerald']);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type Role = 'p1' | 'p2';

interface ClientConn {
  id: string;
  ws: WebSocket;
  name: string;
  roomCode: string | null;
  role: Role | null;
  isAlive: boolean;
  lastInputAt: number;
  lastSyncAt: number;
}

type SetFormat = 'ft2' | 'ft3' | 'ft5' | 'endless';

interface Room {
  code: string;
  phase: 'waiting' | 'lobby' | 'between_games' | 'in_match';
  p1: ClientConn | null;
  p2: ClientConn | null;
  p1CharId: string;
  p2CharId: string;
  stageId: string;
  p1Ready: boolean;
  p2Ready: boolean;
  p1Rematch: boolean;
  p2Rematch: boolean;
  setFormat: SetFormat;
  p1SetWins: number;
  p2SetWins: number;
  gameNumber: number;
  lastWinnerSlot: Role | null;
  counterpickBy: Role | null;
  swappedSides: boolean;
  matchReported: boolean;
  createdAt: number;
}

const rooms = new Map<string, Room>();
const quickQueue: ClientConn[] = [];

function clampNum(v: unknown, min: number, max: number, fallback = 0): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Fighter';
  const cleaned = raw.replace(/[^\w \-]/g, '').trim().slice(0, 16);
  return cleaned || 'Fighter';
}

function sanitizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 6) return null;
  return code;
}

function generateRoomCode(): string {
  for (let tries = 0; tries < 20; tries++) {
    let code = '';
    const bytes = crypto.randomBytes(5);
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function safeSend(ws: WebSocket | null | undefined, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed socket send races
  }
}

function broadcastLobby(room: Room): void {
  const base = {
    type: 'lobby_state',
    roomCode: room.code,
    phase: room.phase,
    p1Connected: Boolean(room.p1),
    p2Connected: Boolean(room.p2),
    p1Name: room.p1?.name ?? 'Waiting...',
    p2Name: room.p2?.name ?? 'Waiting...',
    p1CharId: room.p1CharId,
    p2CharId: room.p2CharId,
    stageId: room.stageId,
    p1Ready: room.p1Ready,
    p2Ready: room.p2Ready,
    p1Rematch: room.p1Rematch,
    p2Rematch: room.p2Rematch,
    setFormat: room.setFormat,
    p1SetWins: room.p1SetWins,
    p2SetWins: room.p2SetWins,
    gameNumber: room.gameNumber,
    lastWinnerSlot: room.lastWinnerSlot,
    counterpickBy: room.counterpickBy,
    swappedSides: room.swappedSides,
  };
  if (room.p1) safeSend(room.p1.ws, { ...base, you: 'p1' });
  if (room.p2) safeSend(room.p2.ws, { ...base, you: 'p2' });
}

function removeFromQueue(client: ClientConn): void {
  const idx = quickQueue.indexOf(client);
  if (idx !== -1) quickQueue.splice(idx, 1);
}

function leaveCurrentRoom(client: ClientConn, notifyOpponent = true): void {
  removeFromQueue(client);
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  const oldRole = client.role;
  client.roomCode = null;
  client.role = null;
  if (!room) return;

  if (oldRole === 'p1' && room.p1 === client) room.p1 = null;
  if (oldRole === 'p2' && room.p2 === client) room.p2 = null;

  const other = room.p1 ?? room.p2;
  if (!other) {
    rooms.delete(room.code);
    return;
  }

  // Promote remaining player to p1 when host leaves in lobby
  const wasInMatch = room.phase === 'in_match';
  room.p1 = other;
  room.p2 = null;
  other.role = 'p1';
  room.phase = 'waiting';
  room.p1Ready = false;
  room.p2Ready = false;
  room.p1Rematch = false;
  room.p2Rematch = false;
  room.p1SetWins = 0;
  room.p2SetWins = 0;
  room.gameNumber = 1;
  room.lastWinnerSlot = null;
  room.counterpickBy = null;
  room.matchReported = false;

  if (notifyOpponent) {
    safeSend(other.ws, {
      type: 'opponent_left',
      wasInMatch,
    });
  }
  broadcastLobby(room);
}

function createRoomWithHost(host: ClientConn): Room {
  leaveCurrentRoom(host, true);
  const code = generateRoomCode();
  const room: Room = {
    code,
    phase: 'waiting',
    p1: host,
    p2: null,
    p1CharId: 'kai',
    p2CharId: 'reno',
    stageId: 'spire',
    p1Ready: false,
    p2Ready: false,
    p1Rematch: false,
    p2Rematch: false,
    setFormat: 'ft3',
    p1SetWins: 0,
    p2SetWins: 0,
    gameNumber: 1,
    lastWinnerSlot: null,
    counterpickBy: null,
    swappedSides: false,
    matchReported: false,
    createdAt: Date.now(),
  };
  rooms.set(code, room);
  host.roomCode = code;
  host.role = 'p1';
  return room;
}

function startRoomMatch(room: Room): void {
  if (!room.p1 || !room.p2) return;
  room.phase = 'in_match';
  room.p1Ready = false;
  room.p2Ready = false;
  room.p1Rematch = false;
  room.p2Rematch = false;
  room.matchReported = false;
  const payload = {
    type: 'match_start',
    roomCode: room.code,
    p1CharId: room.p1CharId,
    p2CharId: room.p2CharId,
    stageId: room.stageId,
    p1Name: room.p1.name,
    p2Name: room.p2.name,
    setFormat: room.setFormat,
    p1SetWins: room.p1SetWins,
    p2SetWins: room.p2SetWins,
    gameNumber: room.gameNumber,
  };
  safeSend(room.p1.ws, { ...payload, you: 'p1' });
  safeSend(room.p2.ws, { ...payload, you: 'p2' });
  broadcastLobby(room);
}

function sanitizeFighterSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const moveSlot = typeof s.moveSlot === 'string' && VALID_MOVE_SLOTS.has(s.moveSlot) ? s.moveSlot : null;
  let lastFrameReadout: Record<string, unknown> | null = null;
  if (s.lastFrameReadout && typeof s.lastFrameReadout === 'object') {
    const fr = s.lastFrameReadout as Record<string, unknown>;
    lastFrameReadout = {
      moveName: typeof fr.moveName === 'string' ? fr.moveName.slice(0, 32) : '',
      input: typeof fr.input === 'string' ? fr.input.slice(0, 12) : '',
      height:
        fr.height === 'HIGH' || fr.height === 'MID' || fr.height === 'LOW' || fr.height === 'THROW'
          ? fr.height
          : 'MID',
      startup: clampNum(fr.startup, 0, 90, 10),
      advantage: clampNum(fr.advantage, -60, 60, 0),
      outcome:
        fr.outcome === 'HIT' ||
        fr.outcome === 'BLOCK' ||
        fr.outcome === 'COUNTER' ||
        fr.outcome === 'PUNISH' ||
        fr.outcome === 'EVADE' ||
        fr.outcome === 'DUCK' ||
        fr.outcome === 'THROW' ||
        fr.outcome === 'TECH' ||
        fr.outcome === 'LOW PARRY' ||
        fr.outcome === 'JUST'
          ? fr.outcome
          : 'HIT',
      damage: clampNum(fr.damage, 0, 250, 0),
      isUnsafe: Boolean(fr.isUnsafe),
    };
  }
  const rimFlashKind =
    typeof s.rimFlashKind === 'string' && VALID_RIM_KINDS.has(s.rimFlashKind) ? s.rimFlashKind : 'none';
  return {
    x: clampNum(s.x, -10, 10, 0),
    y: clampNum(s.y, 0, 8, 0),
    z: clampNum(s.z, -10, 10, 0),
    facingYaw: clampNum(s.facingYaw, -Math.PI * 2, Math.PI * 2, 0),
    hp: clampNum(s.hp, 0, 300, 175),
    trailHp: clampNum(s.trailHp, 0, 300, 175),
    vy: clampNum(s.vy, -30, 30, 0),
    airborne: Boolean(s.airborne),
    airSpin: clampNum(s.airSpin, -100, 100, 0),
    knockdownFrames: clampNum(s.knockdownFrames, 0, 120, 0),
    wakeupFrames: clampNum(s.wakeupFrames, 0, 60, 0),
    juggleHits: clampNum(s.juggleHits, 0, 30, 0),
    moveSlot,
    moveFrame: clampNum(s.moveFrame, 0, 200, 0),
    moveJustFrame: Boolean(s.moveJustFrame),
    hitstunFrames: clampNum(s.hitstunFrames, 0, 120, 0),
    blockstunFrames: clampNum(s.blockstunFrames, 0, 120, 0),
    dashFrames: clampNum(s.dashFrames, 0, 60, 0),
    crouchDashFrames: clampNum(s.crouchDashFrames, 0, 60, 0),
    sidestepFrames: clampNum(s.sidestepFrames, 0, 60, 0),
    sidestepSign: s.sidestepSign === -1 ? -1 : 1,
    moveAxisX: clampNum(s.moveAxisX, -1, 1, 0),
    holdingBack: Boolean(s.holdingBack),
    holdingCrouch: Boolean(s.holdingCrouch),
    comboCount: clampNum(s.comboCount, 0, 99, 0),
    comboDamage: clampNum(s.comboDamage, 0, 500, 0),
    lastFrameReadout,
    rimFlashKind,
    rimFlashFrames: clampNum(s.rimFlashFrames, 0, 60, 0),
  };
}

function handleMessage(client: ClientConn, rawData: WebSocket.RawData): void {
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
    if (!msg || typeof msg !== 'object') return;
  } catch {
    return;
  }

  const type = typeof msg.type === 'string' ? msg.type : '';

  if (type === 'ping') {
    safeSend(client.ws, { type: 'pong', t: clampNum(msg.t, 0, Number.MAX_SAFE_INTEGER, Date.now()) });
    return;
  }

  if (type === 'set_name') {
    client.name = sanitizeName(msg.name);
    if (client.roomCode) {
      const room = rooms.get(client.roomCode);
      if (room) broadcastLobby(room);
    }
    return;
  }

  if (type === 'create_room') {
    if (typeof msg.name === 'string') client.name = sanitizeName(msg.name);
    const room = createRoomWithHost(client);
    if (typeof msg.charId === 'string' && VALID_CHAR_IDS.has(msg.charId)) room.p1CharId = msg.charId;
    if (typeof msg.stageId === 'string' && VALID_STAGE_IDS.has(msg.stageId)) room.stageId = msg.stageId;
    broadcastLobby(room);
    return;
  }

  if (type === 'join_room') {
    if (typeof msg.name === 'string') client.name = sanitizeName(msg.name);
    const code = sanitizeCode(msg.roomCode);
    if (!code) {
      safeSend(client.ws, { type: 'error', message: 'Enter a valid 4–6 character room code.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      safeSend(client.ws, { type: 'error', message: `Room ${code} not found.` });
      return;
    }
    if (room.p1 === client || room.p2 === client) {
      broadcastLobby(room);
      return;
    }
    if (room.p2) {
      safeSend(client.ws, { type: 'error', message: `Room ${code} is full.` });
      return;
    }
    leaveCurrentRoom(client, true);
    room.p2 = client;
    client.roomCode = code;
    client.role = 'p2';
    room.phase = 'lobby';
    if (typeof msg.charId === 'string' && VALID_CHAR_IDS.has(msg.charId)) room.p2CharId = msg.charId;
    broadcastLobby(room);
    return;
  }

  if (type === 'quick_match') {
    if (typeof msg.name === 'string') client.name = sanitizeName(msg.name);
    leaveCurrentRoom(client, true);

    // Prune closed sockets from queue
    while (quickQueue.length > 0 && quickQueue[0].ws.readyState !== WebSocket.OPEN) {
      quickQueue.shift();
    }

    const opponent = quickQueue.shift();
    if (opponent && opponent !== client) {
      const room = createRoomWithHost(opponent);
      if (typeof msg.charId === 'string' && VALID_CHAR_IDS.has(msg.charId)) room.p2CharId = msg.charId;
      room.p2 = client;
      client.roomCode = room.code;
      client.role = 'p2';
      room.phase = 'lobby';
      safeSend(opponent.ws, { type: 'queue_status', searching: false });
      safeSend(client.ws, { type: 'queue_status', searching: false });
      broadcastLobby(room);
    } else {
      quickQueue.push(client);
      safeSend(client.ws, { type: 'queue_status', searching: true });
    }
    return;
  }

  if (type === 'cancel_queue') {
    removeFromQueue(client);
    safeSend(client.ws, { type: 'queue_status', searching: false });
    return;
  }

  if (type === 'leave_room') {
    leaveCurrentRoom(client, true);
    safeSend(client.ws, { type: 'left_room' });
    return;
  }

  if (!client.roomCode || !client.role) return;
  const room = rooms.get(client.roomCode);
  if (!room) return;

  if (type === 'select_char') {
    const charId = typeof msg.charId === 'string' ? msg.charId : '';
    if (!VALID_CHAR_IDS.has(charId)) return;
    if (client.role === 'p1') room.p1CharId = charId;
    else room.p2CharId = charId;
    broadcastLobby(room);
    return;
  }

  if (type === 'select_stage') {
    const stageId = typeof msg.stageId === 'string' ? msg.stageId : '';
    if (!VALID_STAGE_IDS.has(stageId)) return;
    room.stageId = stageId;
    broadcastLobby(room);
    return;
  }

  if (type === 'set_format') {
    const fmt = typeof msg.format === 'string' && VALID_SET_FORMATS.has(msg.format) ? (msg.format as SetFormat) : null;
    if (!fmt) return;
    room.setFormat = fmt;
    room.p1SetWins = 0;
    room.p2SetWins = 0;
    room.gameNumber = 1;
    room.lastWinnerSlot = null;
    room.counterpickBy = null;
    broadcastLobby(room);
    return;
  }

  if (type === 'swap_sides') {
    if (!room.p1 || !room.p2 || room.phase === 'in_match') return;
    const oldP1 = room.p1;
    const oldP2 = room.p2;
    room.p1 = oldP2;
    room.p2 = oldP1;
    room.p1.role = 'p1';
    room.p2.role = 'p2';
    const tmpChar = room.p1CharId;
    room.p1CharId = room.p2CharId;
    room.p2CharId = tmpChar;
    const tmpWins = room.p1SetWins;
    room.p1SetWins = room.p2SetWins;
    room.p2SetWins = tmpWins;
    if (room.lastWinnerSlot === 'p1') room.lastWinnerSlot = 'p2';
    else if (room.lastWinnerSlot === 'p2') room.lastWinnerSlot = 'p1';
    if (room.counterpickBy === 'p1') room.counterpickBy = 'p2';
    else if (room.counterpickBy === 'p2') room.counterpickBy = 'p1';
    room.swappedSides = !room.swappedSides;
    room.p1Ready = false;
    room.p2Ready = false;
    broadcastLobby(room);
    return;
  }

  if (type === 'set_ready') {
    const ready = Boolean(msg.ready);
    if (client.role === 'p1') room.p1Ready = ready;
    else room.p2Ready = ready;

    if (
      room.p1 &&
      room.p2 &&
      room.p1Ready &&
      room.p2Ready &&
      (room.phase === 'lobby' || room.phase === 'between_games')
    ) {
      startRoomMatch(room);
    } else {
      broadcastLobby(room);
    }
    return;
  }

  if (type === 'match_result' && client.role === 'p1' && room.phase === 'in_match' && !room.matchReported) {
    const winner = msg.winner === 'p1' || msg.winner === 'p2' ? msg.winner : null;
    if (!winner) return;
    room.matchReported = true;
    const targetWins =
      room.setFormat === 'ft2' ? 2 : room.setFormat === 'ft3' ? 3 : room.setFormat === 'ft5' ? 5 : 999;
    const setAlreadyDone = room.p1SetWins >= targetWins || room.p2SetWins >= targetWins;
    if (setAlreadyDone) {
      room.p1SetWins = 0;
      room.p2SetWins = 0;
      room.gameNumber = 1;
    }
    if (winner === 'p1') room.p1SetWins++;
    else room.p2SetWins++;
    room.gameNumber++;
    room.lastWinnerSlot = winner;
    room.counterpickBy = winner === 'p1' ? 'p2' : 'p1';
    broadcastLobby(room);
    return;
  }

  if (type === 'rematch_vote') {
    if (client.role === 'p1') room.p1Rematch = true;
    else room.p2Rematch = true;
    if (room.p1 && room.p2 && room.p1Rematch && room.p2Rematch) {
      const targetWins =
        room.setFormat === 'ft2' ? 2 : room.setFormat === 'ft3' ? 3 : room.setFormat === 'ft5' ? 5 : 999;
      if (room.p1SetWins >= targetWins || room.p2SetWins >= targetWins) {
        room.p1SetWins = 0;
        room.p2SetWins = 0;
        room.gameNumber = 1;
        room.lastWinnerSlot = null;
        room.counterpickBy = null;
      }
      startRoomMatch(room);
    } else {
      broadcastLobby(room);
    }
    return;
  }

  if (type === 'return_to_lobby') {
    const hasSetProgress = room.gameNumber > 1 || room.p1SetWins > 0 || room.p2SetWins > 0;
    room.phase = room.p1 && room.p2 ? (hasSetProgress ? 'between_games' : 'lobby') : 'waiting';
    room.p1Ready = false;
    room.p2Ready = false;
    room.p1Rematch = false;
    room.p2Rematch = false;
    broadcastLobby(room);
    return;
  }

  if (type === 'input' && room.phase === 'in_match') {
    const now = Date.now();
    if (now - client.lastInputAt < 10) return;
    client.lastInputAt = now;
    const target = client.role === 'p1' ? room.p2 : room.p1;
    if (!target) return;

    const moveSlot =
      typeof msg.moveSlot === 'string' && VALID_MOVE_SLOTS.has(msg.moveSlot) ? msg.moveSlot : null;
    const throwBreakBtn =
      msg.throwBreakBtn === '1' || msg.throwBreakBtn === '2' || msg.throwBreakBtn === '1+2' || msg.throwBreakBtn === 'any'
        ? msg.throwBreakBtn
        : undefined;
    safeSend(target.ws, {
      type: 'remote_input',
      from: client.role,
      moveAxisX: clampNum(msg.moveAxisX, -1, 1, 0),
      moveAxisZ: clampNum(msg.moveAxisZ, -1, 1, 0),
      holdingBack: Boolean(msg.holdingBack),
      holdingFwd: Boolean(msg.holdingFwd),
      holdingCrouch: Boolean(msg.holdingCrouch),
      wantDashBack: Boolean(msg.wantDashBack),
      wantDashFwd: Boolean(msg.wantDashFwd),
      wantCrouchDash: Boolean(msg.wantCrouchDash),
      moveSlot,
      isJustFrame: Boolean(msg.isJustFrame),
      throwBreak: Boolean(msg.throwBreak),
      throwBreakBtn,
    });
    return;
  }

  if (type === 'state_sync' && client.role === 'p1' && room.phase === 'in_match' && room.p2) {
    const now = Date.now();
    if (now - client.lastSyncAt < 24) return;
    client.lastSyncAt = now;

    const phase = typeof msg.phase === 'string' && VALID_PHASES.has(msg.phase) ? msg.phase : 'FIGHTING';
    const p1Snap = sanitizeFighterSnapshot(msg.p1);
    const p2Snap = sanitizeFighterSnapshot(msg.p2);
    if (!p1Snap || !p2Snap) return;

    let fx: Record<string, unknown> | null = null;
    if (msg.fx && typeof msg.fx === 'object') {
      const f = msg.fx as Record<string, unknown>;
      const color =
        typeof f.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(f.color) ? f.color : '#38bdf8';
      fx = {
        x: clampNum(f.x, -10, 10, 0),
        y: clampNum(f.y, 0, 6, 1),
        z: clampNum(f.z, -10, 10, 0),
        color,
        count: clampNum(f.count, 4, 24, 10),
      };
    }

    safeSend(room.p2.ws, {
      type: 'state_sync',
      phase,
      roundNumber: clampNum(msg.roundNumber, 1, 9, 1),
      p1Rounds: clampNum(msg.p1Rounds, 0, 3, 0),
      p2Rounds: clampNum(msg.p2Rounds, 0, 3, 0),
      timerFrames: clampNum(msg.timerFrames, 0, 3600, 3600),
      bannerText: typeof msg.bannerText === 'string' ? msg.bannerText.slice(0, 24) : '',
      bannerSub: typeof msg.bannerSub === 'string' ? msg.bannerSub.slice(0, 48) : '',
      winner: msg.winner === 'p1' || msg.winner === 'p2' || msg.winner === 'draw' ? msg.winner : null,
      calloutText: typeof msg.calloutText === 'string' ? msg.calloutText.slice(0, 24) : '',
      calloutSide: msg.calloutSide === 'p1' || msg.calloutSide === 'p2' ? msg.calloutSide : null,
      calloutTone:
        typeof msg.calloutTone === 'string' && VALID_TONES.has(msg.calloutTone) ? msg.calloutTone : 'gold',
      calloutKey: clampNum(msg.calloutKey, 0, 100000, 0),
      pendingThrowDefender:
        msg.pendingThrowDefender === 'p1' || msg.pendingThrowDefender === 'p2'
          ? msg.pendingThrowDefender
          : null,
      pendingThrowBreak:
        typeof msg.pendingThrowBreak === 'string' && VALID_BREAK_TYPES.has(msg.pendingThrowBreak)
          ? msg.pendingThrowBreak
          : '1+2',
      p1: p1Snap,
      p2: p2Snap,
      fx,
    });
  }
}

async function boot(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      queue: quickQueue.length,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });

  wss.on('connection', (ws) => {
    const client: ClientConn = {
      id: crypto.randomUUID(),
      ws,
      name: `Fighter-${Math.floor(100 + Math.random() * 900)}`,
      roomCode: null,
      role: null,
      isAlive: true,
      lastInputAt: 0,
      lastSyncAt: 0,
    };

    safeSend(ws, { type: 'welcome', id: client.id, name: client.name });

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      handleMessage(client, data);
    });

    ws.on('close', () => {
      leaveCurrentRoom(client, true);
    });

    ws.on('error', () => {
      leaveCurrentRoom(client, true);
    });
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.ping();
    });
    // Prune stale empty rooms older than 1 hour
    const cutoff = Date.now() - 3600_000;
    for (const [code, room] of rooms.entries()) {
      if ((!room.p1 && !room.p2) || (room.phase === 'waiting' && room.createdAt < cutoff)) {
        if (!room.p1 && !room.p2) rooms.delete(code);
      }
    }
  }, 25_000);

  wss.on('close', () => clearInterval(heartbeat));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (indexFile.startsWith(distDir + path.sep) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App not built');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`R.U.S.H. server listening on http://0.0.0.0:${PORT}`);
  });
}

boot().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
