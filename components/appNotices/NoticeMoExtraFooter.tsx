import React from 'react';
import { useQuery } from '@tanstack/react-query';

import { NoticeWorkerPeriod, SystemNotice } from '../../types';
import { dataService } from '../../services/dataService';
import { parseBrazilDate } from '../../utils/formatters';
import { noticeAppliesToUnitSystemParent } from '../../utils/appNoticeSystemScope';

interface NoticeMoExtraFooterProps {
  notice: SystemNotice;
  /** Só busca quando o modal do aviso está aberto. */
  enabled: boolean;
}

interface UnitSummary {
  unitId: number;
  name: string;
  amount: number;
}

interface CompanySummary {
  companyId: number;
  name: string;
  logoUrl?: string;
  total: number;
  units: UnitSummary[];
}

interface ShiftSummary {
  period: NoticeWorkerPeriod;
  total: number;
  companies: CompanySummary[];
  isCurrent: boolean;
}

const isPeriodCurrent = (period: NoticeWorkerPeriod, now: number) => {
  const start = parseBrazilDate(period.startDate).getTime();
  if (Number.isNaN(start) || start > now) return false;
  if (!period.endDate) return true;
  return parseBrazilDate(period.endDate).getTime() > now;
};

/**
 * Rodapé do modal do aviso: escalas de MO Extra com o total por empresa.
 * Respeita o escopo de sistemas do aviso (unidades fora dele não contam).
 * Sem lançamentos, não renderiza nada.
 */
export const NoticeMoExtraFooter: React.FC<NoticeMoExtraFooterProps> = ({ notice, enabled }) => {
  const { data, isLoading } = useQuery({
    queryKey: ['app-notices-workers', 'footer', notice.id],
    queryFn: async () => {
      const [periods, workers] = await Promise.all([
        dataService.getNoticeWorkerPeriods(notice.id),
        dataService.getNoticeWorkers(notice.id, undefined, undefined),
      ]);
      return { periods, workers };
    },
    enabled: enabled && !!notice.id,
  });

  const shifts = React.useMemo<ShiftSummary[]>(() => {
    if (!data) return [];
    const now = Date.now();
    // periodId → companyId → empresa (total + unidades)
    const byPeriod = new Map<number, Map<number, CompanySummary>>();
    data.workers.forEach((w) => {
      const pid = Number(w.workersPeriodId);
      const cid = Number(w.companyId);
      const amount = Number(w.workersExtraAmount) || 0;
      if (!pid || !cid || amount <= 0) return;
      if (!noticeAppliesToUnitSystemParent(notice.systemParentIds, w.unitSystemParentId)) return;
      if (!byPeriod.has(pid)) byPeriod.set(pid, new Map());
      const byCompany = byPeriod.get(pid)!;
      const entry: CompanySummary = byCompany.get(cid) || {
        companyId: cid,
        name: w.companyName || w.companyCode || `Empresa ${cid}`,
        logoUrl: w.companyLogoUrl,
        total: 0,
        units: [],
      };
      entry.total += amount;
      const uid = Number(w.unitId);
      const unit = entry.units.find((u) => u.unitId === uid);
      if (unit) unit.amount += amount;
      else
        entry.units.push({
          unitId: uid,
          name: w.unitDescription || w.unitDescriptionFull || w.unitCode || `Unidade ${uid}`,
          amount,
        });
      byCompany.set(cid, entry);
    });

    return [...data.periods]
      .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')))
      .map((period) => {
        const byCompany = byPeriod.get(Number(period.id));
        const companies = byCompany
          ? Array.from(byCompany.values())
              .map((c) => ({
                ...c,
                units: [...c.units].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
              }))
              .sort((a, b) => b.total - a.total)
          : [];
        return {
          period,
          companies,
          total: companies.reduce((sum, c) => sum + c.total, 0),
          isCurrent: isPeriodCurrent(period, now),
        };
      })
      .filter((shift) => shift.total > 0);
  }, [data, notice.systemParentIds]);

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
