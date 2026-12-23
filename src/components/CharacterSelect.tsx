import React, { useState } from 'react';
import { ArrowLeft, Gamepad2, List, Play, Shuffle } from 'lucide-react';
import { STAGE_LIST } from '../game/moves';
import { getCharacterById, ROSTER } from '../game/roster';
import { AiDifficulty, GameMode, StageId } from '../game/types';

interface CharacterSelectProps {
  p1Id: string;
  p2Id: string;
  stageId: StageId;
  difficulty: AiDifficulty;
  mode: GameMode;
  gamepadCount?: number;
  onSelectP1: (id: string) => void;
  onSelectP2: (id: string) => void;
  onSelectStage: (id: StageId) => void;
  onSelectDifficulty: (d: AiDifficulty) => void;
  onSelectMode: (m: GameMode) => void;
  onOpenMoves: () => void;
  onBack: () => void;
  onFight: () => void;
}

export function CharacterSelect({
  p1Id,
  p2Id,
  stageId,
  difficulty,
  mode,
  gamepadCount = 0,
  onSelectP1,
  onSelectP2,
  onSelectStage,
  onSelectDifficulty,
  onSelectMode,
  onOpenMoves,
  onBack,
  onFight,
}: CharacterSelectProps) {
  const [slot, setSlot] = useState<'p1' | 'p2'>('p1');
  const p1 = getCharacterById(p1Id);
  const p2 = getCharacterById(p2Id);

  const handlePick = (id: string) => {
    if (slot === 'p1') {
      onSelectP1(id);
    } else {
      onSelectP2(id);
    }
  };

  const handleRandomRival = () => {
    const others = ROSTER.filter((c) => c.id !== p1Id);
    const pick = others[Math.floor(Math.random() * others.length)];
    if (pick) onSelectP2(pick.id);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-slate-600/70 bg-slate-950/85 px-3.5 text-xs font-semibold text-slate-100 hover:bg-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold leading-none tracking-wider text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            Select Fighter
          </h2>
          <p className="mt-0.5 flex items-center justify-center gap-2 text-[11px] font-medium text-slate-200/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            <span>16 Fighters · 20-move kits · Crouch Dash &amp; 1/2/1+2 throws</span>
            {gamepadCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 border border-emerald-400/40">
                <Gamepad2 className="h-3 w-3" />
                {gamepadCount} Pad{gamepadCount > 1 ? 's' : ''}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenMoves}
          className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-lg border border-slate-600/70 bg-slate-950/85 px-3.5 text-xs font-semibold text-slate-100 hover:bg-slate-900 whitespace-nowrap"
        >
          <List className="h-4 w-4 text-sky-400" />
          Moves
        </button>
      </div>

      {/* Bottom Consolidated Roster Dock — keeps live 3D fighters clearly visible above! */}
      <div className="pointer-events-auto mx-auto w-full max-w-5xl rounded-xl border border-slate-600/60 bg-slate-950/90 p-3.5 sm:p-4 shadow-2xl">
        {/* Selected Fighter Readouts + Slot Toggle */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setSlot('p1')}
            className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
              slot === 'p1' ? 'border-sky-400 bg-sky-950/40' : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
            }`}
          >
            <div
              className="h-8 w-8 rounded-md border border-slate-700 shrink-0"
              style={{
                background: `linear-gradient(135deg, ${p1.palette.bodyMatte} 50%, ${p1.palette.trimColor} 50%)`,
              }}
            />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-sky-400">
                Player 1 {slot === 'p1' ? '· Picking' : ''}
              </div>
              <div className="font-display text-xl font-extrabold leading-none text-white">
                {p1.name}{' '}
                <span className="font-sans text-[11px] font-medium text-slate-400">
                  {p1.style} · {p1.archetype}
                </span>
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRandomRival}
              title="Random Rival"
              aria-label="Random Rival"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            >
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSlot('p2')}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-right transition-colors ${
                slot === 'p2' ? 'border-amber-400 bg-amber-950/40' : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-amber-400">
                  {mode === 'training' ? 'Dummy' : mode === 'local2p' ? 'Player 2' : 'CPU Rival'} {slot === 'p2' ? '· Picking' : ''}
                </div>
                <div className="font-display text-xl font-extrabold leading-none text-white">
                  <span className="font-sans text-[11px] font-medium text-slate-400 mr-1.5">
                    {p2.archetype} · {p2.style}
                  </span>
                  {p2.name}
                </div>
              </div>
              <div
                className="h-8 w-8 rounded-md border border-slate-700 shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${p2.palette.bodyMatte} 50%, ${p2.palette.trimColor} 50%)`,
                }}
              />
            </button>
          </div>
        </div>

        {/* 16-Character 8x2 (desktop) / 4x4 (mobile) Compact Grid */}
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
          {ROSTER.map((char) => {
            const isP1 = char.id === p1Id;
            const isP2 = char.id === p2Id;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => handlePick(char.id)}
                className={`group relative flex flex-col items-start rounded-lg border px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isP1 && isP2
                    ? 'border-emerald-400 bg-slate-800'
                    : isP1
                      ? 'border-sky-400 bg-sky-950/60'
                      : isP2
                        ? 'border-amber-400 bg-amber-950/50'
                        : 'border-slate-800 bg-slate-900/80 hover:border-slate-600 hover:bg-slate-800'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className="h-2.5 w-6 rounded-xs"
                    style={{
                      background: `linear-gradient(90deg, ${char.palette.bodyMatte}, ${char.palette.trimColor})`,
                    }}
                  />
                  <span className="font-mono text-[9px] font-bold text-slate-300">
                    {isP1 && isP2 ? '1/2' : isP1 ? 'P1' : isP2 ? 'P2' : char.origin}
                  </span>
                </div>
                <div className="mt-1.5 font-display text-lg font-extrabold leading-none tracking-wide text-white truncate w-full">
                  {char.name}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400 truncate w-full">
                  {char.archetype}
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Settings + Launch Fight CTA */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1">
              {(['duel', 'local2p', 'training'] as GameMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSelectMode(m)}
                  className={`rounded px-2.5 py-1.5 font-semibold whitespace-nowrap ${
                    mode === m ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {m === 'duel' ? 'Duel CPU' : m === 'local2p' ? 'Local 2P' : 'Training'}
                </button>
              ))}
            </div>

            {mode === 'duel' && (
              <div className="flex items-center gap-1">
                {(['rookie', 'fighter', 'master'] as AiDifficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onSelectDifficulty(d)}
                    className={`rounded px-2 py-1.5 font-semibold capitalize whitespace-nowrap ${
                      difficulty === d ? 'bg-slate-200 text-slate-950' : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1">
              {STAGE_LIST.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.name}
                  onClick={() => onSelectStage(s.id)}
                  className={`flex items-center gap-1.5 rounded px-2 py-1.5 font-semibold whitespace-nowrap ${
                    stageId === s.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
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
          </div>

          <button
            type="button"
            onClick={onFight}
            className="flex h-11 items-center gap-2 rounded-lg bg-sky-500 px-8 font-display text-2xl font-bold tracking-wider text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            Fight
          </button>
        </div>
      </div>
    </div>
  );
}
