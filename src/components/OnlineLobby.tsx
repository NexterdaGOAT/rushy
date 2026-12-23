import React, { useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Check, Copy, Link2, List, Play, Trophy, Wifi, WifiOff } from 'lucide-react';
import { STAGE_LIST } from '../game/moves';
import { getCharacterById, ROSTER } from '../game/roster';
import { OnlineLobbyState, SetFormat, StageId } from '../game/types';

const SET_FORMATS: Array<{ id: SetFormat; label: string }> = [
  { id: 'ft2', label: 'FT2' },
  { id: 'ft3', label: 'FT3' },
  { id: 'ft5', label: 'FT5' },
  { id: 'endless', label: '∞' },
];

interface OnlineLobbyProps {
  connected: boolean;
  pingMs: number | null;
  playerName: string;
  searching: boolean;
  errorMessage: string | null;
  lobby: OnlineLobbyState | null;
  defaultCharId: string;
  onNameChange: (name: string) => void;
  onQuickMatch: () => void;
  onCancelQueue: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onSelectChar: (charId: string) => void;
  onSelectStage: (stageId: StageId) => void;
  onSetFormat: (format: SetFormat) => void;
  onSwapSides: () => void;
  onToggleReady: () => void;
  onOpenMoves: () => void;
  onBack: () => void;
}

export function OnlineLobby({
  connected,
  pingMs,
  playerName,
  searching,
  errorMessage,
  lobby,
  defaultCharId,
  onNameChange,
  onQuickMatch,
  onCancelQueue,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSelectChar,
  onSelectStage,
  onSetFormat,
  onSwapSides,
  onToggleReady,
  onOpenMoves,
  onBack,
}: OnlineLobbyProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopy = () => {
    if (!lobby) return;
    navigator.clipboard?.writeText(lobby.roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleCopyLink = () => {
    if (!lobby) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${lobby.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length >= 4) onJoinRoom(cleaned);
  };

  const myCharId = lobby ? (lobby.you === 'p1' ? lobby.p1CharId : lobby.p2CharId) : defaultCharId;
  const myReady = lobby ? (lobby.you === 'p1' ? lobby.p1Ready : lobby.p2Ready) : false;
  const oppConnected = lobby ? (lobby.you === 'p1' ? lobby.p2Connected : lobby.p1Connected) : false;
  const p1Char = getCharacterById(lobby?.p1CharId ?? defaultCharId);
  const p2Char = getCharacterById(lobby?.p2CharId ?? 'reno');

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={lobby ? onLeaveRoom : onBack}
          className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-slate-600/70 bg-slate-950/90 px-3.5 text-xs font-semibold text-slate-100 hover:bg-slate-900 whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          {lobby ? 'Leave Room' : 'Back'}
        </button>

        <div className="text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold leading-none tracking-wider text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            Online Arena
          </h2>
          <div className="mt-1 flex items-center justify-center gap-2 text-[11px] font-medium text-slate-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {connected ? (
              <span className="flex items-center gap-1 text-emerald-300">
                <Wifi className="h-3.5 w-3.5" />
                Connected{pingMs !== null ? ` · ${pingMs}ms` : ''}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-amber-300">
                <WifiOff className="h-3.5 w-3.5" />
                Connecting...
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenMoves}
          className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-slate-600/70 bg-slate-950/90 px-3.5 text-xs font-semibold text-slate-100 hover:bg-slate-900 whitespace-nowrap"
        >
          <List className="h-4 w-4 text-sky-400" />
          Moves
        </button>
      </div>

      {/* Main Card Dock */}
      {!lobby ? (
        <div className="pointer-events-auto mx-auto w-full max-w-lg rounded-xl border border-slate-600/70 bg-slate-950/92 p-5 shadow-2xl">
          <div className="mb-4">
            <label htmlFor="rush-player-name" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Fighter Tag
            </label>
            <input
              id="rush-player-name"
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Your tag"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm font-medium text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          {errorMessage && (
            <div className="mb-4 rounded-lg border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-200">
              {errorMessage}
            </div>
          )}

          {searching ? (
            <div className="rounded-lg border border-sky-500/40 bg-slate-900 p-4 text-center">
              <div className="font-display text-2xl font-bold tracking-wider text-sky-300">
                Searching for Rival...
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Waiting in the live matchmaking queue
              </p>
              <button
                type="button"
                onClick={onCancelQueue}
                className="mt-4 h-9 rounded-lg border border-slate-700 bg-slate-800 px-5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Cancel Search
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onQuickMatch}
                disabled={!connected}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sky-500 font-display text-2xl font-bold tracking-wider text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Quick Match
              </button>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
                <form onSubmit={handleJoinSubmit} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="Room code"
                    aria-label="Room code"
                    className="h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 font-mono text-sm font-bold uppercase tracking-widest text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!connected || joinCode.trim().length < 4}
                    className="h-11 rounded-lg border border-slate-600 bg-slate-800 px-4 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-45 whitespace-nowrap"
                  >
                    Join Room
                  </button>
                </form>

                <button
                  type="button"
                  onClick={onCreateRoom}
                  disabled={!connected}
                  className="h-11 rounded-lg border border-amber-500/70 bg-amber-500/15 px-4 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-45 whitespace-nowrap"
                >
                  Create Room
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="pointer-events-auto mx-auto w-full max-w-5xl rounded-xl border border-slate-600/70 bg-slate-950/92 p-3.5 sm:p-4 shadow-2xl">
          {/* Room Header & Players */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className={`rounded-lg border px-3 py-1.5 ${lobby.you === 'p1' ? 'border-sky-400 bg-sky-950/40' : 'border-slate-800 bg-slate-900'}`}>
                <div className="text-[10px] font-semibold text-sky-400">
                  P1 · {lobby.p1Name} {lobby.p1Ready ? '· Ready' : ''}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-xl font-extrabold leading-none text-white">
                    {p1Char.name}
                  </span>
                  {(lobby.p1SetWins > 0 || lobby.p2SetWins > 0) && (
                    <span className="font-mono text-xs font-bold tabular-nums text-sky-300">
                      {lobby.p1SetWins}
                    </span>
                  )}
                </div>
              </div>

              {(lobby.p1SetWins > 0 || lobby.p2SetWins > 0) && (
                <div className="flex items-center gap-1 rounded border border-amber-500/40 bg-amber-950/30 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  <Trophy className="h-3 w-3" />
                  <span>G{lobby.gameNumber}</span>
                </div>
              )}

              <div className={`rounded-lg border px-3 py-1.5 ${lobby.you === 'p2' ? 'border-amber-400 bg-amber-950/40' : 'border-slate-800 bg-slate-900'}`}>
                <div className="text-[10px] font-semibold text-amber-400">
                  P2 · {lobby.p2Connected ? lobby.p2Name : 'Waiting...'} {lobby.p2Ready ? '· Ready' : ''}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-xl font-extrabold leading-none text-white">
                    {lobby.p2Connected ? p2Char.name : 'Open Slot'}
                  </span>
                  {(lobby.p1SetWins > 0 || lobby.p2SetWins > 0) && (
                    <span className="font-mono text-xs font-bold tabular-nums text-amber-300">
                      {lobby.p2SetWins}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5">
                {SET_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSetFormat(f.id)}
                    className={`rounded px-2 py-1 text-[10px] font-bold uppercase transition-colors ${
                      lobby.setFormat === f.id
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {oppConnected && (
                <button
                  type="button"
                  onClick={onSwapSides}
                  title="Swap P1 / P2 Sides"
                  className="flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
                  Swap
                </button>
              )}

              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Room
                </span>
                <span className="font-mono text-sm font-bold tracking-widest text-amber-300">
                  {lobby.roomCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy room code"
                  title="Copy room code"
                  className="flex h-6 w-6 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  aria-label="Copy invite link"
                  title="Copy shareable invite link"
                  className="flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-semibold text-sky-300 hover:bg-slate-800"
                >
                  {copiedLink ? <Check className="h-3 w-3 text-emerald-400" /> : <Link2 className="h-3 w-3" />}
                  {copiedLink ? 'Copied' : 'Invite'}
                </button>
              </div>
            </div>
          </div>

          {lobby.phase === 'between_games' && lobby.counterpickBy && (
            <div className="mb-2.5 flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-950/35 px-3 py-1.5 text-xs font-medium text-amber-200">
              <span>
                Between Games · Set Score{' '}
                <strong className="font-mono tabular-nums text-white">
                  {lobby.p1SetWins} – {lobby.p2SetWins}
                </strong>{' '}
                ({lobby.setFormat.toUpperCase()})
              </span>
              <span className="font-semibold text-amber-300">
                {lobby.counterpickBy === lobby.you
                  ? 'Your stage counterpick'
                  : `${lobby.counterpickBy === 'p1' ? lobby.p1Name : lobby.p2Name} has stage counterpick`}
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="mb-2.5 rounded-lg border border-rose-500/50 bg-rose-950/60 px-3 py-1.5 text-xs font-medium text-rose-200">
              {errorMessage}
            </div>
          )}

          {/* 16-Fighter Grid */}
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
            {ROSTER.map((char) => {
              const mine = char.id === myCharId;
              const opp = char.id === (lobby.you === 'p1' ? lobby.p2CharId : lobby.p1CharId) && oppConnected;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => onSelectChar(char.id)}
                  className={`flex flex-col items-start rounded-lg border px-2 py-1.5 text-left transition-colors ${
                    mine && opp
                      ? 'border-emerald-400 bg-slate-800'
                      : mine
                        ? 'border-sky-400 bg-sky-950/60'
                        : opp
                          ? 'border-amber-400 bg-amber-950/40'
                          : 'border-slate-800 bg-slate-900/80 hover:border-slate-600'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className="h-2 w-5 rounded-xs"
                      style={{
                        background: `linear-gradient(90deg, ${char.palette.bodyMatte}, ${char.palette.trimColor})`,
                      }}
                    />
                    <span className="font-mono text-[9px] font-bold text-slate-300">
                      {mine ? 'YOU' : opp ? 'FOE' : char.origin}
                    </span>
                  </div>
                  <div className="mt-1 font-display text-base font-extrabold leading-none text-white truncate w-full">
                    {char.name}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 8-Map Picker & Ready Button */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center gap-1">
              {STAGE_LIST.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectStage(s.id)}
                  className={`flex items-center gap-1.5 rounded px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                    lobby.stageId === s.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full border border-slate-950/40 shrink-0"
                    style={{ backgroundColor: s.trimColor }}
                  />
                  {s.shortName}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleReady}
              disabled={!oppConnected}
              className={`flex h-11 items-center gap-2 rounded-lg px-7 font-display text-2xl font-bold tracking-wider whitespace-nowrap disabled:opacity-45 ${
                myReady
                  ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                  : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
              }`}
            >
              {!oppConnected ? 'Share Code' : myReady ? 'Ready ✓' : 'Ready Up'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
