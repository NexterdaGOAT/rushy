import React, { useEffect, useState } from 'react';
import { Gamepad2, Keyboard, X } from 'lucide-react';
import { getCharacterById } from '../game/roster';
import { InputDevice } from '../game/types';

interface MoveListModalProps {
  open: boolean;
  onClose: () => void;
  p1CharId: string;
  p2CharId: string;
  p1Device?: InputDevice;
  p2Device?: InputDevice;
}

function notationToGamepad(notation: string): string {
  return notation
    .replace(/1\+2/g, 'RB')
    .replace(/3\+4/g, 'LB')
    .replace(/1\+3/g, 'RT')
    .replace(/2\+4/g, 'LT')
    .replace(/\b1\b/g, 'X')
    .replace(/\b2\b/g, 'Y')
    .replace(/\b3\b/g, 'A')
    .replace(/\b4\b/g, 'B');
}

export function MoveListModal({
  open,
  onClose,
  p1CharId,
  p2CharId,
  p1Device = 'keyboard',
  p2Device = 'keyboard',
}: MoveListModalProps) {
  const [viewing, setViewing] = useState<'p1' | 'p2'>('p1');
  const [device, setDevice] = useState<InputDevice>(p1Device);

  useEffect(() => {
    setDevice(viewing === 'p1' ? p1Device : p2Device);
  }, [viewing, p1Device, p2Device, open]);

  if (!open) return null;

  const p1 = getCharacterById(p1CharId);
  const p2 = getCharacterById(p2CharId);
  const char = viewing === 'p1' ? p1 : p2;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Character Move List"
    >
      <div className="animate-panel-enter flex w-full max-w-2xl max-h-[85dvh] flex-col rounded-xl border border-slate-700 bg-slate-900 text-slate-50 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white truncate">
              {char.name} · {char.style}
            </h2>
            <p className="text-xs text-slate-400">
              {char.title} · {char.archetype} · HP {char.maxHp}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-lg bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setDevice('keyboard')}
                aria-label="Keyboard glyphs"
                className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${
                  device === 'keyboard' ? 'bg-slate-200 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                Keys
              </button>
              <button
                type="button"
                onClick={() => setDevice('gamepad')}
                aria-label="Controller glyphs"
                className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${
                  device === 'gamepad' ? 'bg-emerald-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                Pad
              </button>
            </div>
            <div className="flex items-center rounded-lg bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setViewing('p1')}
                className={`rounded px-2.5 py-1 text-xs font-semibold ${
                  viewing === 'p1' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                P1 {p1.name}
              </button>
              <button
                type="button"
                onClick={() => setViewing('p2')}
                className={`rounded px-2.5 py-1 text-xs font-semibold ${
                  viewing === 'p2' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                P2 {p2.name}
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* Core fundamentals & motion legend */}
          <div className="mb-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="font-mono font-semibold text-sky-400">
                {device === 'gamepad' ? 'X / Y / A / B' : 'J / K / U / I'}
              </div>
              <div className="mt-0.5 text-slate-300">1 / 2 / 3 / 4 Limbs</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="font-mono font-semibold text-rose-400">
                {device === 'gamepad' ? 'RT · LT · RB' : 'J+U · K+I · J+K'}
              </div>
              <div className="mt-0.5 text-slate-300">Throws · Break 1 / 2 / 1+2</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="font-mono font-semibold text-amber-300">f,n,d,df+2</div>
              <div className="mt-0.5 text-slate-300">Crouch Dash · 3f Just-Frame</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="font-mono font-semibold text-emerald-300">df · b,b~db</div>
              <div className="mt-0.5 text-slate-300">Low Parry · Backdash Cancel</div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/90 text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-semibold">Move</th>
                  <th className="px-3 py-2 font-semibold">Notation</th>
                  <th className="px-3 py-2 font-semibold">{device === 'gamepad' ? 'Pad' : 'Keys'}</th>
                  <th className="px-3 py-2 font-semibold">Hit</th>
                  <th className="px-3 py-2 font-semibold text-right">Start</th>
                  <th className="px-3 py-2 font-semibold text-right">Block</th>
                  <th className="px-3 py-2 font-semibold text-right">Hit</th>
                  <th className="px-3 py-2 font-semibold text-right">Dmg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900">
                {char.moveListOrder.map((slot) => {
                  const m = char.moves[slot];
                  return (
                    <tr key={slot} className="hover:bg-slate-800/50">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-100">{m.name}</div>
                        {m.note && (
                          <div className="text-[10px] text-slate-400">{m.note}</div>
                        )}
                        {m.height === 'THROW' && m.throwBreak && (
                          <div className="text-[10px] font-semibold text-rose-300">
                            Break: {device === 'gamepad' ? notationToGamepad(m.throwBreak) : m.throwBreak}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-amber-300 whitespace-nowrap">
                        {m.notation}
                      </td>
                      <td className="px-3 py-2 font-mono text-sky-400 whitespace-nowrap">
                        {device === 'gamepad' ? notationToGamepad(m.notation) : m.input}
                      </td>
                      <td className="px-3 py-2 text-slate-300 whitespace-nowrap">{m.height}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-200">
                        {m.startup}f
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${
                          m.onBlock > 0
                            ? 'text-emerald-400'
                            : m.onBlock <= -11
                              ? 'text-rose-400'
                              : 'text-slate-300'
                        }`}
                      >
                        {m.height === 'THROW' ? '—' : m.onBlock > 0 ? `+${m.onBlock}` : m.onBlock}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-300">
                        +{m.onHit}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-200">
                        {m.damage}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-800 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg bg-sky-500 px-6 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
