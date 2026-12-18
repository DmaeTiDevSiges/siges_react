import { NoticeWorker, NoticeWorkerPeriod } from '../types';
import { parseBrazilDate } from './formatters';
import { noticeAppliesToUnitSystemParent } from './appNoticeSystemScope';

export interface NoticeMoExtraUnit {
  unitId: number;
  name: string;
  amount: number;
}

export interface NoticeMoExtraCompany {
  companyId: number;
  name: string;
  logoUrl?: string;
  total: number;
  units: NoticeMoExtraUnit[];
}

export interface NoticeMoExtraShift {
  period: NoticeWorkerPeriod;
  total: number;
  companies: NoticeMoExtraCompany[];
  isCurrent: boolean;
}

const isPeriodCurrent = (period: NoticeWorkerPeriod, now: number) => {
  const start = parseBrazilDate(period.startDate).getTime();
  if (Number.isNaN(start) || start > now) return false;
  if (!period.endDate) return true;
  return parseBrazilDate(period.endDate).getTime() > now;
};

/**
 * Escalas de MO Extra de um aviso: por escala, as empresas (total) e as
 * unidades. Só considera unidades dos sistemas do aviso e descarta escalas
 * sem lançamento. Ordem: escala mais antiga primeiro; empresas e unidades
 * do maior para o menor.
 */
export const buildNoticeMoExtraShifts = (
  periods: NoticeWorkerPeriod[],
  workers: NoticeWorker[],
  systemParentIds: number[] | undefined,
  now: number = Date.now()
): NoticeMoExtraShift[] => {
  // periodId → companyId → empresa (total + unidades)
  const byPeriod = new Map<number, Map<number, NoticeMoExtraCompany>>();
  workers.forEach((w) => {
    const pid = Number(w.workersPeriodId);
    const cid = Number(w.companyId);
    const amount = Number(w.workersExtraAmount) || 0;
    if (!pid || !cid || amount <= 0) return;
    if (!noticeAppliesToUnitSystemParent(systemParentIds, w.unitSystemParentId)) return;
    if (!byPeriod.has(pid)) byPeriod.set(pid, new Map());
    const byCompany = byPeriod.get(pid)!;
    const entry: NoticeMoExtraCompany = byCompany.get(cid) || {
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

  return [...periods]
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
};
