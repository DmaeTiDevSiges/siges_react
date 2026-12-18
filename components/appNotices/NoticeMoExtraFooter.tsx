import React from 'react';

import { SystemNotice } from '../../types';
import { useNoticeMoExtraShifts } from '../../hooks/useNoticeMoExtraShifts';

interface NoticeMoExtraFooterProps {
  notice: SystemNotice;
  /** Só busca quando o modal do aviso está aberto. */
  enabled: boolean;
}

/**
 * Rodapé do modal do aviso: escalas de MO Extra com empresas e unidades.
 * Respeita o escopo de sistemas do aviso (unidades fora dele não contam).
 * Sem lançamentos, não renderiza nada.
 */
export const NoticeMoExtraFooter: React.FC<NoticeMoExtraFooterProps> = ({ notice, enabled }) => {
  const { shifts, isLoading } = useNoticeMoExtraShifts(notice, enabled);

  if (!enabled || isLoading || shifts.length === 0) return null;

  return (
    <section className="mt-5 -mx-1 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3">
      <header className="flex items-center gap-2.5 mb-3">
        <span className="w-8 h-8 shrink-0 rounded-xl bg-amber-500/15 flex items-center justify-center">
          <span className="material-symbols-outlined text-[18px] text-amber-600 dark:text-amber-400">engineering</span>
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight">Mão de obra extra</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
            {shifts.length} {shifts.length === 1 ? 'escala' : 'escalas'}
          </p>
        </div>
      </header>

      <ul className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
        {shifts.map(({ period, companies, isCurrent }) => (
          <li
            key={period.id}
            className={`rounded-xl bg-white dark:bg-slate-900/60 shadow-sm ring-1 ${
              isCurrent ? 'ring-amber-400/70 dark:ring-amber-500/50' : 'ring-slate-200/80 dark:ring-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-3 px-3 pt-2.5 pb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {period.label || 'Escala'}
                  </p>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-500/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                      Vigente
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {companies.map((c) => (
                <div key={c.companyId} className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    {c.logoUrl ? (
                      <img
                        src={c.logoUrl}
                        alt={c.name}
                        className="w-7 h-7 shrink-0 rounded-full object-cover ring-2 ring-white dark:ring-slate-900 shadow-sm bg-slate-100 dark:bg-slate-700"
                      />
                    ) : (
                      <span className="w-7 h-7 shrink-0 rounded-full bg-amber-500/20 ring-2 ring-white dark:ring-slate-900 flex items-center justify-center text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">
                        {c.name[0] || '?'}
                      </span>
                    )}
                    <p className="flex-1 min-w-0 text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {c.name}
                    </p>
                    <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
                      {c.total} <span className="font-semibold">MO Extra</span>
                    </span>
                  </div>
                  <ul className="mt-1 ml-9 space-y-0.5">
                    {c.units.map((u) => (
                      <li key={u.unitId} className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="truncate" title={u.name}>{u.name}</span>
                        <span className="flex-1 border-b border-dotted border-slate-200 dark:border-slate-700 translate-y-[3px]" />
                        <span className="shrink-0 font-semibold tabular-nums text-slate-700 dark:text-slate-200">{u.amount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
