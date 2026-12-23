import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Globe,
  History,
  List,
  Pause,
  Play,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { CharacterSelect } from './components/CharacterSelect';
import { InputHistoryRail } from './components/InputHistoryRail';
import { MoveListModal } from './components/MoveListModal';
import { OnlineLobby } from './components/OnlineLobby';
import { OnlineClient } from './game/onlineClient';
import { getCharacterById } from './game/roster';
import { Rush3DEngine } from './game/rushEngine';
import { combatSound } from './game/sound';
import {
  AiDifficulty,
  GameMode,
  HudState,
  MoveSlot,
  OnlineLobbyState,
  StageId,
  TrainingDummy,
} from './game/types';

const INITIAL_HUD: HudState = {
  phase: 'TITLE',
  mode: 'duel',
  stageId: 'spire',
  difficulty: 'fighter',
  trainingDummy: 'stand',
  p1CharId: 'kai',
  p2CharId: 'reno',
  roundNumber: 1,
  p1Rounds: 0,
  p2Rounds: 0,
  p1Hp: 175,
  p1MaxHp: 175,
  p1TrailHp: 175,
  p2Hp: 185,
  p2MaxHp: 185,
  p2TrailHp: 185,
  timer: 60,
  bannerText: '',
  bannerSub: '',
  p1Combo: 0,
  p1ComboDmg: 0,
  p2Combo: 0,
  p2ComboDmg: 0,
  calloutText: '',
  calloutSide: null,
  calloutTone: 'gold',
  calloutKey: 0,
  p1Frame: null,
  p2Frame: null,
  p1MoveName: '',
  p1Ducking: false,
  p1Guarding: false,
  p1CrouchDash: false,
  throwTechPrompt: false,
  throwTechDefender: null,
  throwBreakRequired: '1+2',
  winner: null,
  distance: 3.3,
  onlineRole: null,
  onlinePingMs: null,
  p1InputHistory: [],
  p2InputHistory: [],
  p1Device: 'keyboard',
  p2Device: 'keyboard',
  gamepadCount: 0,
  slowMoActive: false,
  setFormat: 'ft3',
  p1SetWins: 0,
  p2SetWins: 0,
};

const DOCK_BUTTONS: Array<{ slot: MoveSlot; short: string; key: string; accent?: string }> = [
  { slot: 'lp', short: 'LP', key: 'J' },
  { slot: 'rp', short: 'RP', key: 'K' },
  { slot: 'lk', short: 'LK', key: 'U' },
  { slot: 'rk', short: 'RK', key: 'I' },
  { slot: 'fwd_rp', short: 'Launch', key: 'D+K', accent: 'text-sky-300' },
  { slot: 'crouch_lk', short: 'Low', key: '↓+U', accent: 'text-emerald-300' },
  { slot: 'throw_12', short: 'Throw', key: 'J+K', accent: 'text-rose-300' },
  { slot: 'special_34', short: 'Special', key: 'U+I', accent: 'text-amber-300' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Rush3DEngine | null>(null);
  const onlineRef = useRef<OnlineClient | null>(null);
  const pendingInviteCodeRef = useRef<string | null>(null);

  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [selectedMode, setSelectedMode] = useState<GameMode>('duel');
  const [muted, setMuted] = useState(false);
  const [moveListOpen, setMoveListOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [historyVisible, setHistoryVisible] = useState(false);

  // Online lobby state
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [onlineConnected, setOnlineConnected] = useState(false);
  const [onlinePingMs, setOnlinePingMs] = useState<number | null>(null);
  const [playerName, setPlayerName] = useState('Fighter');
  const [onlineSearching, setOnlineSearching] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<OnlineLobbyState | null>(null);
  const [onlineNotice, setOnlineNotice] = useState<string | null>(null);
  const [onlineNames, setOnlineNames] = useState<{ p1: string; p2: string }>({ p1: 'P1', p2: 'P2' });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    // Parse shareable ?room=CODE invite URL on boot
    try {
      const params = new URLSearchParams(window.location.search);
      const rawCode = params.get('room');
      if (rawCode) {
        const cleaned = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        if (cleaned.length >= 4) {
          pendingInviteCodeRef.current = cleaned;
        }
      }
    } catch {
      // Ignore URL parsing issues
    }

    const online = new OnlineClient({
      onConnectionChange: (conn) => {
        setOnlineConnected(conn);
        if (conn && pendingInviteCodeRef.current) {
          const code = pendingInviteCodeRef.current;
          pendingInviteCodeRef.current = null;
          online.joinRoom(code, engineRef.current ? 'kai' : 'kai', 'Fighter');
        }
      },
      onWelcome: ({ name }) => {
        setPlayerName((prev) => (prev === 'Fighter' ? name : prev));
      },
      onPing: (ms) => {
        setOnlinePingMs(ms);
        engineRef.current?.setOnlinePing(ms);
      },
      onQueueStatus: (searching) => {
        setOnlineSearching(searching);
        if (searching) setOnlineError(null);
      },
      onLobbyState: (state) => {
        setLobby(state);
        setOnlineSearching(false);
        setOnlineError(null);
        engineRef.current?.setSetState(state.setFormat, state.p1SetWins, state.p2SetWins);
        // Mirror live lobby fighter & map selections onto the 3D background stage
        if (state.phase !== 'in_match') {
          engineRef.current?.setStage(state.stageId);
          engineRef.current?.setCharacters(state.p1CharId, state.p2CharId);
        }
      },
      onMatchStart: (payload) => {
        setOnlineOpen(false);
        setOnlineSearching(false);
        setOnlineNotice(null);
        setOnlineError(null);
        setSelectedMode('online');
        setOnlineNames({ p1: payload.p1Name, p2: payload.p2Name });
        if (payload.setFormat) {
          engineRef.current?.setSetState(
            payload.setFormat,
            payload.p1SetWins ?? 0,
            payload.p2SetWins ?? 0,
          );
        }
        engineRef.current?.startOnlineMatch(
          payload.you,
          payload.p1CharId,
          payload.p2CharId,
          payload.stageId,
        );
      },
      onRemoteInput: (input) => {
        engineRef.current?.applyRemoteInput(input);
      },
      onStateSync: (snap) => {
        engineRef.current?.applyRemoteSnapshot(snap);
      },
      onOpponentLeft: (wasInMatch) => {
        if (wasInMatch) {
          setOnlineNotice('Opponent left the match.');
          setOnlineOpen(true);
          engineRef.current?.clearOnlineMode();
          engineRef.current?.setPhase('SELECT');
        } else {
          setOnlineError('Opponent left the room.');
        }
      },
      onError: (msg) => {
        setOnlineError(msg);
      },
    });
    onlineRef.current = online;

    const engine = new Rush3DEngine(mount, {
      onHud: (snapshot) => setHud(snapshot),
      onLocalInput: (input) => online.sendInput(input),
      onStateSync: (snapshot) => online.sendStateSync(snapshot),
      onMatchEnd: (winner) => {
        online.reportMatchResult(winner);
      },
    });
    engineRef.current = engine;

    if (pendingInviteCodeRef.current) {
      setOnlineOpen(true);
      engine.setPhase('SELECT');
      online.connect();
    }

    return () => {
      online.disconnect();
      onlineRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape' && moveListOpen) {
        setMoveListOpen(false);
        return;
      }
      if (!moveListOpen && hud.phase === 'FIGHTING') {
        const lower = e.key.toLowerCase();
        // Avoid H conflict in Local 2P (H is P1 throw shortcut)
        if (lower === 'h' && hud.mode !== 'local2p') {
          setDockOpen((prev) => !prev);
        } else if (lower === 'v') {
          setHistoryVisible((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, hud.mode, moveListOpen]);

  const toggleMute = () => {
    const next = !muted;
    combatSound.muted = next;
    setMuted(next);
  };

  const openSelect = (mode: GameMode) => {
    setOnlineOpen(false);
    engineRef.current?.clearOnlineMode();
    setSelectedMode(mode);
    engineRef.current?.setPhase('SELECT');
  };

  const openOnline = () => {
    setOnlineError(null);
    setOnlineNotice(null);
    setOnlineOpen(true);
    engineRef.current?.setPhase('SELECT');
    onlineRef.current?.connect();
  };

  const closeOnline = () => {
    onlineRef.current?.cancelQueue();
    onlineRef.current?.leaveRoom();
    setLobby(null);
    setOnlineSearching(false);
    setOnlineOpen(false);
    engineRef.current?.returnToTitle();
  };

  const handleFight = (mode?: GameMode) => {
    const targetMode = mode ?? selectedMode;
    setSelectedMode(targetMode);
    setMoveListOpen(false);
    engineRef.current?.startMatch(targetMode);
  };

  const handleSelectP1 = (id: string) => {
    engineRef.current?.setCharacters(id, hud.p2CharId);
  };

  const handleSelectP2 = (id: string) => {
    engineRef.current?.setCharacters(hud.p1CharId, id);
  };

  const handleStage = (stageId: StageId) => {
    engineRef.current?.setStage(stageId);
  };

  const handleDifficulty = (diff: AiDifficulty) => {
    engineRef.current?.setDifficulty(diff);
  };

  const handleDummy = (dummy: TrainingDummy) => {
    engineRef.current?.setTrainingDummy(dummy);
  };

  const handleLeaveOnlineMatch = () => {
    onlineRef.current?.leaveRoom();
    setLobby(null);
    setOnlineOpen(false);
    engineRef.current?.returnToTitle();
  };

  const handleOnlineRematch = () => {
    onlineRef.current?.rematchVote();
  };

  const handleOnlineReturnLobby = () => {
    onlineRef.current?.returnToLobby();
    setOnlineOpen(true);
    engineRef.current?.setPhase('SELECT');
  };

  const isGuestOnline = hud.mode === 'online' && hud.onlineRole === 'p2';
  const p1Char = getCharacterById(hud.p1CharId);
  const p2Char = getCharacterById(hud.p2CharId);

  // Mirror HUD left/right for P2 online so "YOU" are always on the left!
  const leftChar = isGuestOnline ? p2Char : p1Char;
  const rightChar = isGuestOnline ? p1Char : p2Char;
  const leftHp = isGuestOnline ? hud.p2Hp : hud.p1Hp;
  const leftMaxHp = isGuestOnline ? hud.p2MaxHp : hud.p1MaxHp;
  const leftTrailHp = isGuestOnline ? hud.p2TrailHp : hud.p1TrailHp;
  const leftRounds = isGuestOnline ? hud.p2Rounds : hud.p1Rounds;
  const leftCombo = isGuestOnline ? hud.p2Combo : hud.p1Combo;
  const leftComboDmg = isGuestOnline ? hud.p2ComboDmg : hud.p1ComboDmg;
  const leftFrame = isGuestOnline ? hud.p2Frame : hud.p1Frame;
  const leftCalloutVisible = hud.calloutSide === (isGuestOnline ? 'p2' : 'p1') && Boolean(hud.calloutText);

  const rightHp = isGuestOnline ? hud.p1Hp : hud.p2Hp;
  const rightMaxHp = isGuestOnline ? hud.p1MaxHp : hud.p2MaxHp;
  const rightTrailHp = isGuestOnline ? hud.p1TrailHp : hud.p2TrailHp;
  const rightRounds = isGuestOnline ? hud.p1Rounds : hud.p2Rounds;
  const rightCombo = isGuestOnline ? hud.p1Combo : hud.p2Combo;
  const rightComboDmg = isGuestOnline ? hud.p1ComboDmg : hud.p2ComboDmg;
  const rightCalloutVisible = hud.calloutSide === (isGuestOnline ? 'p1' : 'p2') && Boolean(hud.calloutText);

  const leftPct = Math.max(0, Math.min(100, (leftHp / leftMaxHp) * 100));
  const leftTrailPct = Math.max(leftPct, Math.min(100, (leftTrailHp / leftMaxHp) * 100));
  const rightPct = Math.max(0, Math.min(100, (rightHp / rightMaxHp) * 100));
  const rightTrailPct = Math.max(rightPct, Math.min(100, (rightTrailHp / rightMaxHp) * 100));

  const calloutToneClass =
    hud.calloutTone === 'gold'
      ? 'text-amber-300'
      : hud.calloutTone === 'sky'
        ? 'text-sky-300'
        : hud.calloutTone === 'emerald'
          ? 'text-emerald-300'
          : 'text-rose-400';

  const inMatch =
    hud.phase === 'ROUND_INTRO' ||
    hud.phase === 'FIGHTING' ||
    hud.phase === 'ROUND_END' ||
    hud.phase === 'MATCH_END' ||
    hud.phase === 'PAUSED';

  const matchEndHeading =
    hud.mode === 'online' && hud.winner
      ? hud.winner === hud.onlineRole
        ? 'VICTORY'
        : 'DEFEAT'
      : hud.bannerText;

  const myRematchVoted = lobby ? (lobby.you === 'p1' ? lobby.p1Rematch : lobby.p2Rematch) : false;

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-slate-950 text-slate-50">
      {/* Isolated WebGL Mount */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* TITLE SCREEN */}
      {hud.phase === 'TITLE' && !onlineOpen && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs font-medium text-slate-200/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Rival Ultimate Steel Hand · 16 Fighters · 8 Maps
            </div>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-lg border border-slate-500/40 bg-slate-950/75 text-slate-100 hover:bg-slate-900"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex flex-col items-center pb-4 text-center">
            <h1 className="font-display text-7xl sm:text-9xl font-extrabold leading-[0.86] tracking-wider text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.78)]">
              R.U.S.H.
            </h1>
            <p className="mt-2.5 text-sm sm:text-base font-medium text-slate-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
              16 distinct fighters · 8 arenas · Local 2P & Online duels
            </p>

            <div className="pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-slate-600/50 bg-slate-950/88 p-3.5 shadow-2xl">
              <button
                type="button"
                onClick={() => openSelect('duel')}
                className="flex h-12 items-center gap-2 rounded-lg bg-sky-500 px-7 font-display text-2xl font-bold tracking-wider text-slate-950 hover:bg-sky-400 whitespace-nowrap"
              >
                <Users className="h-4 w-4" />
                Select Fighter
              </button>
              <button
                type="button"
                onClick={() => openSelect('local2p')}
                className="flex h-12 items-center gap-2 rounded-lg bg-emerald-400 px-6 font-display text-2xl font-bold tracking-wider text-slate-950 hover:bg-emerald-300 whitespace-nowrap"
              >
                <Users className="h-4 w-4" />
                Local 2P
              </button>
              <button
                type="button"
                onClick={openOnline}
                className="flex h-12 items-center gap-2 rounded-lg bg-amber-400 px-6 font-display text-2xl font-bold tracking-wider text-slate-950 hover:bg-amber-300 whitespace-nowrap"
              >
                <Globe className="h-4 w-4" />
                Online
              </button>
              <button
                type="button"
                onClick={() => handleFight('duel')}
                className="flex h-12 items-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-5 text-sm font-semibold text-slate-100 hover:bg-slate-700 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-slate-100" />
                Quick Duel
              </button>
              <button
                type="button"
                onClick={() => openSelect('training')}
                className="h-12 rounded-lg border border-slate-600 bg-slate-900 px-5 text-sm font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                Training Lab
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ONLINE LOBBY OVERLAY */}
      {onlineOpen && (
        <OnlineLobby
          connected={onlineConnected}
          pingMs={onlinePingMs}
          playerName={playerName}
          searching={onlineSearching}
          errorMessage={onlineNotice ?? onlineError}
          lobby={lobby}
          defaultCharId={hud.p1CharId}
          onNameChange={(name) => {
            setPlayerName(name);
            onlineRef.current?.setName(name);
          }}
          onQuickMatch={() => {
            setOnlineNotice(null);
            setOnlineError(null);
            onlineRef.current?.quickMatch(hud.p1CharId, playerName);
          }}
          onCancelQueue={() => onlineRef.current?.cancelQueue()}
          onCreateRoom={() => {
            setOnlineNotice(null);
            setOnlineError(null);
            onlineRef.current?.createRoom(hud.p1CharId, hud.stageId, playerName);
          }}
          onJoinRoom={(code) => {
            setOnlineNotice(null);
            setOnlineError(null);
            onlineRef.current?.joinRoom(code, hud.p1CharId, playerName);
          }}
          onLeaveRoom={() => {
            onlineRef.current?.leaveRoom();
            setLobby(null);
          }}
          onSelectChar={(charId) => onlineRef.current?.selectChar(charId)}
          onSelectStage={(stageId) => onlineRef.current?.selectStage(stageId)}
          onSetFormat={(fmt) => onlineRef.current?.setFormat(fmt)}
          onSwapSides={() => onlineRef.current?.swapSides()}
          onToggleReady={() => {
            if (!lobby) return;
            const myReady = lobby.you === 'p1' ? lobby.p1Ready : lobby.p2Ready;
            onlineRef.current?.setReady(!myReady);
          }}
          onOpenMoves={() => setMoveListOpen(true)}
          onBack={closeOnline}
        />
      )}

      {/* LOCAL 16-CHARACTER & 8-MAP SELECT SCREEN */}
      {hud.phase === 'SELECT' && !onlineOpen && (
        <CharacterSelect
          p1Id={hud.p1CharId}
          p2Id={hud.p2CharId}
          stageId={hud.stageId}
          difficulty={hud.difficulty}
          mode={selectedMode}
          gamepadCount={hud.gamepadCount}
          onSelectP1={handleSelectP1}
          onSelectP2={handleSelectP2}
          onSelectStage={handleStage}
          onSelectDifficulty={handleDifficulty}
          onSelectMode={setSelectedMode}
          onOpenMoves={() => setMoveListOpen(true)}
          onBack={() => engineRef.current?.returnToTitle()}
          onFight={() => handleFight(selectedMode)}
        />
      )}

      {/* ACTIVE FIGHTING HUD */}
      {inMatch && (
        <>
          <header className="pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-3 sm:px-6 sm:pt-4">
            <div className="mx-auto flex max-w-5xl items-start justify-between gap-3 sm:gap-5">
              {/* Left Fighter (always local player!) */}
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wider text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] truncate">
                      {leftChar.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {[0, 1].map((i) => (
                        <span
                          key={i}
                          className={`h-2.5 w-2.5 rounded-full border border-slate-950 ${
                            i < leftRounds ? 'bg-sky-400' : 'bg-slate-700/80'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-200 tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {leftHp}
                  </span>
                </div>

                <div className="relative h-4 w-full overflow-hidden rounded-sm border border-slate-900 bg-slate-950/85">
                  <div
                    className="absolute inset-y-0 right-0 bg-amber-300/80 transition-all duration-100"
                    style={{ width: `${leftTrailPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 right-0 bg-sky-500"
                    style={{ width: `${leftPct}%` }}
                  />
                </div>

                <div className="mt-1.5 flex min-h-[20px] items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap">
                    {leftFrame && (
                      <>
                        <span className="text-slate-200">{leftFrame.moveName}</span>
                        <span className="text-sky-400">{leftFrame.input}</span>
                        <span
                          className={
                            leftFrame.advantage > 0
                              ? 'text-emerald-300'
                              : leftFrame.advantage <= -11
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }
                        >
                          {leftFrame.advantage > 0 ? `+${leftFrame.advantage}F` : `${leftFrame.advantage}F`}
                        </span>
                      </>
                    )}
                  </div>
                  {leftCombo >= 2 && (
                    <span className="font-display text-lg font-extrabold tracking-wide text-amber-300 tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                      {leftCombo} HIT · {leftComboDmg}
                    </span>
                  )}
                </div>

                {leftCalloutVisible && (
                  <div
                    key={hud.calloutKey}
                    className={`animate-callout-pop mt-1 font-display text-2xl font-extrabold tracking-wider drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] ${calloutToneClass}`}
                  >
                    {hud.calloutText}
                  </div>
                )}
              </div>

              {/* Center Timer */}
              <div className="flex w-16 sm:w-20 shrink-0 flex-col items-center pt-0.5">
                <div className="flex h-12 w-full items-center justify-center rounded-md border border-slate-600/60 bg-slate-950/88 font-display text-4xl font-extrabold leading-none text-white tabular-nums">
                  {hud.mode === 'training' ? '∞' : hud.timer}
                </div>
                <span className="mt-1 flex items-center gap-1 text-[11px] font-medium text-slate-300/90 tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] whitespace-nowrap">
                  {hud.mode === 'online' ? (
                    <>
                      <Wifi className="h-3 w-3 text-emerald-300" />
                      {hud.onlinePingMs !== null ? `${hud.onlinePingMs}ms` : 'Live'}
                      {(hud.p1SetWins > 0 || hud.p2SetWins > 0) && (
                        <span className="text-amber-300">
                          · {isGuestOnline ? `${hud.p2SetWins}-${hud.p1SetWins}` : `${hud.p1SetWins}-${hud.p2SetWins}`}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      {hud.mode === 'training' ? 'Lab' : `R${hud.roundNumber}`} · {hud.distance.toFixed(1)}m
                    </>
                  )}
                </span>
              </div>

              {/* Right Fighter */}
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-200 tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    {rightHp}
                  </span>
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex items-center gap-1 shrink-0">
                      {[0, 1].map((i) => (
                        <span
                          key={i}
                          className={`h-2.5 w-2.5 rounded-full border border-slate-950 ${
                            i < rightRounds ? 'bg-amber-400' : 'bg-slate-700/80'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wider text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] truncate">
                      {rightChar.name}
                    </span>
                  </div>
                </div>

                <div className="relative h-4 w-full overflow-hidden rounded-sm border border-slate-900 bg-slate-950/85">
                  <div
                    className="absolute inset-y-0 left-0 bg-rose-300/80 transition-all duration-100"
                    style={{ width: `${rightTrailPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-amber-500"
                    style={{ width: `${rightPct}%` }}
                  />
                </div>

                <div className="mt-1.5 flex min-h-[20px] items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap">
                    {rightCombo >= 2 && (
                      <span className="font-display text-lg font-extrabold tracking-wide text-amber-300 tabular-nums">
                        {rightCombo} HIT · {rightComboDmg}
                      </span>
                    )}
                    {hud.mode === 'local2p' && hud.p2Frame && (
                      <>
                        <span className="text-slate-200">{hud.p2Frame.moveName}</span>
                        <span
                          className={
                            hud.p2Frame.advantage > 0
                              ? 'text-emerald-300'
                              : hud.p2Frame.advantage <= -11
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }
                        >
                          {hud.p2Frame.advantage > 0 ? `+${hud.p2Frame.advantage}F` : `${hud.p2Frame.advantage}F`}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="pointer-events-auto flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHistoryVisible((prev) => !prev)}
                      title="Toggle Input History (V)"
                      aria-label="Toggle Input History"
                      className={`flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-semibold whitespace-nowrap ${
                        historyVisible || hud.mode === 'training'
                          ? 'border-sky-400/70 bg-sky-950/80 text-sky-300'
                          : 'border-slate-600/60 bg-slate-950/80 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <History className="h-3.5 w-3.5" />
                      Cmd
                    </button>
                    <button
                      type="button"
                      onClick={() => setMoveListOpen(true)}
                      className="flex h-7 items-center gap-1 rounded border border-slate-600/60 bg-slate-950/80 px-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                    >
                      <List className="h-3.5 w-3.5 text-sky-400" />
                      Moves
                    </button>
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                      className="flex h-7 w-7 items-center justify-center rounded border border-slate-600/60 bg-slate-950/80 text-slate-200 hover:bg-slate-800"
                    >
                      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                    {hud.mode === 'online' ? (
                      <button
                        type="button"
                        onClick={handleLeaveOnlineMatch}
                        className="h-7 rounded border border-slate-600/60 bg-slate-950/80 px-2 text-[11px] font-semibold text-rose-300 hover:bg-slate-800 whitespace-nowrap"
                      >
                        Leave
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => engineRef.current?.togglePause()}
                        aria-label={hud.phase === 'PAUSED' ? 'Resume' : 'Pause'}
                        className="flex h-7 w-7 items-center justify-center rounded border border-slate-600/60 bg-slate-950/80 text-slate-200 hover:bg-slate-800"
                      >
                        {hud.phase === 'PAUSED' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                {rightCalloutVisible && (
                  <div
                    key={hud.calloutKey}
                    className={`animate-callout-pop mt-1 text-right font-display text-2xl font-extrabold tracking-wider drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] ${calloutToneClass}`}
                  >
                    {hud.calloutText}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Center Banner */}
          {hud.bannerText && (hud.phase === 'ROUND_INTRO' || hud.phase === 'ROUND_END') && (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center text-center">
              <div className="font-display text-7xl sm:text-9xl font-extrabold leading-none tracking-wider text-white drop-shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
                {hud.bannerText}
              </div>
              {hud.bannerSub && (
                <div className="mt-2 font-display text-2xl font-bold tracking-widest text-amber-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  {hud.bannerSub}
                </div>
              )}
            </div>
          )}

          {/* Input History Rail (auto-on in Training Lab, toggleable with V in matches) */}
          {(hud.mode === 'training' || historyVisible) && hud.phase === 'FIGHTING' && (
            <div className="pointer-events-none fixed inset-x-4 top-24 z-10 flex items-start justify-between sm:inset-x-6">
              <InputHistoryRail
                entries={isGuestOnline ? hud.p2InputHistory : hud.p1InputHistory}
                label={hud.mode === 'online' ? 'YOU' : 'P1'}
                align="left"
              />
              {hud.mode === 'local2p' && (
                <InputHistoryRail
                  entries={hud.p2InputHistory}
                  label="P2"
                  align="right"
                />
              )}
            </div>
          )}

          {/* Throw Break prompt when being grabbed */}
          {hud.throwTechPrompt && (
            <div className="pointer-events-none fixed inset-x-0 top-1/3 z-30 flex justify-center">
              <div className="rounded-lg border border-amber-300 bg-slate-950/92 px-5 py-2 font-display text-2xl font-extrabold tracking-wider text-amber-300 shadow-2xl">
                {hud.mode === 'local2p'
                  ? hud.throwTechDefender === 'p1'
                    ? `P1 BREAK · ${hud.throwBreakRequired === '1' ? 'F (1)' : hud.throwBreakRequired === '2' ? 'G (2)' : 'F+G (1+2)'}`
                    : `P2 BREAK · ${hud.throwBreakRequired === '1' ? 'J (1)' : hud.throwBreakRequired === '2' ? 'K (2)' : 'J+K (1+2)'}`
                  : `BREAK THROW · ${hud.throwBreakRequired === '1' ? 'J (1)' : hud.throwBreakRequired === '2' ? 'K (2)' : 'J+K (1+2)'}`}
              </div>
            </div>
          )}

          {/* Collapsible Bottom Command Dock */}
          {hud.phase === 'FIGHTING' && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3">
              <button
                type="button"
                onClick={() => setDockOpen((prev) => !prev)}
                className="pointer-events-auto mb-1 flex items-center gap-1 rounded-t-md border border-b-0 border-slate-700/80 bg-slate-950/88 px-3 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
              >
                {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
              </button>

              {dockOpen && hud.mode === 'local2p' && (
                <div className="pointer-events-auto flex w-full max-w-[980px] flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-950/92 px-4 py-2.5 text-xs shadow-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-extrabold tracking-wider text-sky-400">P1</span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Move</span> WASD
                    </span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Block</span> A
                    </span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Duck</span> Spc/LShift
                    </span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Hit</span> F/G/R/T
                    </span>
                    <span className="font-mono text-[11px] text-rose-300">
                      Throw F+G/H
                    </span>
                    <span className="font-mono text-[11px] text-amber-300">
                      Spec R+T/Y
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-extrabold tracking-wider text-amber-400">P2</span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Move</span> Arrows
                    </span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Block</span> →
                    </span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Duck</span> RShift or /
                    </span>
                    <span className="font-mono text-[11px] text-slate-200">
                      <span className="text-slate-400">Hit</span> J/K/U/I
                    </span>
                    <span className="font-mono text-[11px] text-rose-300">
                      Throw J+K/O
                    </span>
                    <span className="font-mono text-[11px] text-amber-300">
                      Spec U+I/L
                    </span>
                  </div>
                </div>
              )}

              {dockOpen && hud.mode !== 'local2p' && (
                <div className="pointer-events-auto flex w-full max-w-[980px] flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-2xl">
                  <div className="flex items-center gap-1 border-r border-slate-800 pr-2">
                    <button
                      type="button"
                      onPointerDown={() => engineRef.current?.setTouchInput('back', true)}
                      onPointerUp={() => engineRef.current?.setTouchInput('back', false)}
                      onPointerLeave={() => engineRef.current?.setTouchInput('back', false)}
                      className="h-10 rounded-md border border-slate-700 bg-slate-900 px-2 text-[11px] font-semibold text-slate-200 active:bg-sky-500 active:text-slate-950"
                    >
                      Block <span className="font-mono text-slate-400">A</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => engineRef.current?.setTouchInput('stepUp', true)}
                      onPointerUp={() => engineRef.current?.setTouchInput('stepUp', false)}
                      onPointerLeave={() => engineRef.current?.setTouchInput('stepUp', false)}
                      className="h-10 rounded-md border border-slate-700 bg-slate-900 px-2 text-[11px] font-semibold text-slate-200 active:bg-sky-500 active:text-slate-950"
                    >
                      Step <span className="font-mono text-slate-400">W/S</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => engineRef.current?.setTouchInput('fwd', true)}
                      onPointerUp={() => engineRef.current?.setTouchInput('fwd', false)}
                      onPointerLeave={() => engineRef.current?.setTouchInput('fwd', false)}
                      className="h-10 rounded-md border border-slate-700 bg-slate-900 px-2 text-[11px] font-semibold text-slate-200 active:bg-sky-500 active:text-slate-950"
                    >
                      Fwd <span className="font-mono text-slate-400">D</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => engineRef.current?.setTouchInput('crouch', true)}
                      onPointerUp={() => engineRef.current?.setTouchInput('crouch', false)}
                      onPointerLeave={() => engineRef.current?.setTouchInput('crouch', false)}
                      className="h-10 rounded-md border border-slate-700 bg-slate-900 px-2 text-[11px] font-semibold text-slate-200 active:bg-sky-500 active:text-slate-950"
                    >
                      Duck <span className="font-mono text-slate-400">Spc</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {DOCK_BUTTONS.map((btn) => (
                      <button
                        key={btn.slot}
                        type="button"
                        onPointerDown={() => engineRef.current?.triggerMoveSlot(btn.slot)}
                        className="flex h-10 flex-col items-center justify-center rounded-md border border-slate-700 bg-slate-900 px-2.5 leading-none hover:border-sky-400 active:bg-sky-500 active:text-slate-950"
                      >
                        <span className="text-[11px] font-semibold text-slate-100">{btn.short}</span>
                        <span className={`mt-0.5 font-mono text-[10px] font-semibold ${btn.accent ?? 'text-slate-400'}`}>
                          {btn.key}
                        </span>
                      </button>
                    ))}
                  </div>

                  {hud.mode === 'training' && (
                    <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
                      {(['stand', 'guard', 'crouch', 'sparring'] as TrainingDummy[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleDummy(d)}
                          className={`h-8 rounded px-2 text-[11px] font-semibold capitalize whitespace-nowrap ${
                            hud.trainingDummy === d
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => engineRef.current?.resetTrainingPositions()}
                        aria-label="Reset positions"
                        className="flex h-8 w-8 items-center justify-center rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PAUSED MODAL (Offline Only) */}
          {hud.phase === 'PAUSED' && hud.mode !== 'online' && (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4">
              <div className="animate-panel-enter w-full max-w-xs rounded-xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-white">
                  Paused
                </h2>
                <div className="mt-5 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    className="h-11 w-full rounded-lg bg-sky-500 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => setMoveListOpen(true)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                  >
                    {p1Char.name} Move List
                  </button>
                  <button
                    type="button"
                    onClick={() => openSelect(selectedMode)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                  >
                    Change Fighter
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFight(selectedMode)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                  >
                    Restart Match
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.returnToTitle()}
                    className="h-9 w-full text-xs font-medium text-slate-400 hover:text-white"
                  >
                    Title Screen
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MATCH END MODAL */}
          {hud.phase === 'MATCH_END' && (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
              <div className="animate-panel-enter w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
                <h2 className="font-display text-6xl font-extrabold leading-none tracking-wider text-white">
                  {matchEndHeading}
                </h2>
                <p className="mt-2 font-mono text-sm text-amber-300 tabular-nums">
                  {hud.mode === 'online'
                    ? `${onlineNames.p1} (${p1Char.name}) ${hud.p1Rounds} – ${hud.p2Rounds} ${onlineNames.p2} (${p2Char.name})`
                    : `${p1Char.name} ${hud.p1Rounds} – ${hud.p2Rounds} ${p2Char.name}`}
                </p>
                {(hud.mode === 'online' || hud.mode === 'local2p') && (hud.p1SetWins > 0 || hud.p2SetWins > 0) && (
                  <p className="mt-1 font-mono text-xs text-slate-300 tabular-nums">
                    Set Score: {hud.p1SetWins} – {hud.p2SetWins} ({hud.setFormat.toUpperCase()})
                  </p>
                )}
                <div className="mt-6 flex flex-col gap-2.5">
                  {hud.mode === 'online' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleOnlineRematch}
                        disabled={myRematchVoted}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sky-500 font-display text-2xl font-bold tracking-wider text-slate-950 hover:bg-sky-400 disabled:opacity-60"
                      >
                        <RotateCcw className="h-5 w-5" />
                        {myRematchVoted ? 'Waiting for Rival...' : 'Rematch'}
                      </button>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={handleOnlineReturnLobby}
                          className="h-10 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                        >
                          Fighter / Stage
                        </button>
                        <button
                          type="button"
                          onClick={handleLeaveOnlineMatch}
                          className="h-10 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                        >
                          Leave Room
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleFight(selectedMode)}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sky-500 font-display text-2xl font-bold tracking-wider text-slate-950 hover:bg-sky-400"
                      >
                        <RotateCcw className="h-5 w-5" />
                        Rematch
                      </button>
                      {hud.mode === 'local2p' && (
                        <button
                          type="button"
                          onClick={() => {
                            engineRef.current?.swapSidesLocal();
                            handleFight('local2p');
                          }}
                          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-950/40 text-xs font-semibold text-sky-300 hover:bg-sky-900/50"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          Swap Sides &amp; Rematch
                        </button>
                      )}
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => openSelect(selectedMode)}
                          className="h-10 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                        >
                          Select Fighter
                        </button>
                        <button
                          type="button"
                          onClick={() => engineRef.current?.returnToTitle()}
                          className="h-10 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                        >
                          Title Screen
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <MoveListModal
        open={moveListOpen}
        onClose={() => setMoveListOpen(false)}
        p1CharId={hud.p1CharId}
        p2CharId={hud.p2CharId}
        p1Device={hud.p1Device}
        p2Device={hud.p2Device}
      />
    </div>
  );
}
