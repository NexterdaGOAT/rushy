import React from 'react';
import { InputHistoryEntry } from '../game/types';

interface InputHistoryRailProps {
  entries: InputHistoryEntry[];
  label: string;
  align?: 'left' | 'right';
}

const DIR_ARROW: Record<number, string> = {
  1: '↙',
  2: '↓',
  3: '↘',
  4: '←',
  5: '•',
  6: '→',
  7: '↖',
  8: '↑',
  9: '↗',
};

const LIMB_BUTTONS: Array<{ bit: number; label: string; color: string }> = [
  { bit: 1, label: '1', color: 'bg-sky-500 text-slate-950' },
  { bit: 2, label: '2', color: 'bg-amber-400 text-slate-950' },
  { bit: 4, label: '3', color: 'bg-emerald-400 text-slate-950' },
  { bit: 8, label: '4', color: 'bg-rose-400 text-slate-950' },
];

export function InputHistoryRail({ entries, label, align = 'left' }: InputHistoryRailProps) {
  const isRight = align === 'right';
  const rows = entries.slice(-10).reverse();

  return (
    <div
      className={`pointer-events-none flex w-[132px] flex-col rounded-lg border border-slate-700/75 bg-slate-950/88 p-2 shadow-xl ${
        isRight ? 'items-end' : 'items-start'
      }`}
    >
      <div
        className={`mb-1 flex w-full items-center justify-between border-b border-slate-800 pb-1 text-[10px] font-semibold uppercase tracking-wider ${
          isRight ? 'text-amber-300' : 'text-sky-300'
        }`}
      >
        <span>{label}</span>
        <span className="font-mono text-slate-500">CMD</span>
      </div>

      {rows.length === 0 ? (
        <div className="py-2 text-[10px] text-slate-500">No inputs</div>
      ) : (
        <div className="flex w-full flex-col gap-0.5">
          {rows.map((entry, idx) => {
            const arrow = DIR_ARROW[entry.dir] ?? '•';
            const isNeutral = entry.dir === 5;
            const frames = Math.min(99, entry.frames);
            return (
              <div
                key={`${idx}-${entry.dir}-${entry.buttons}-${entry.frames}`}
                className={`flex items-center gap-1.5 rounded px-1 py-0.5 text-[11px] leading-none ${
                  idx === 0 ? 'bg-slate-800/80' : 'opacity-85'
                } ${isRight ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <span className="w-6 shrink-0 text-right font-mono text-[10px] tabular-nums text-slate-400">
                  {frames}f
                </span>
                <span
                  className={`w-4 shrink-0 text-center text-sm font-bold leading-none ${
                    isNeutral
                      ? 'text-slate-500'
                      : entry.dir === 3 || entry.dir === 1
                        ? 'text-amber-300'
                        : 'text-slate-100'
                  }`}
                >
                  {arrow}
                </span>
                <div className={`flex flex-wrap items-center gap-0.5 ${isRight ? 'justify-end' : 'justify-start'}`}>
                  {LIMB_BUTTONS.map((btn) =>
                    (entry.buttons & btn.bit) !== 0 ? (
                      <span
                        key={btn.bit}
                        className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full font-mono text-[9px] font-extrabold leading-none ${btn.color}`}
                      >
                        {btn.label}
                      </span>
                    ) : null,
                  )}
                </div>
                {entry.tag && (
                  <span
                    className={`ml-auto font-mono text-[9px] font-bold whitespace-nowrap ${
                      entry.tag.includes('EWGF')
                        ? 'text-amber-300'
                        : entry.tag.includes('LP')
                          ? 'text-emerald-300'
                          : 'text-sky-300'
                    }`}
                  >
                    {entry.tag}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
