import { daysWaiting } from './orderBudgetsDashboard';
import { shortCurrency } from './managementCentralMonth';
import { daysSince } from './orderAttention';
import { formatDateInBrazil, getBrazilDateInputValue, parseBrazilDate } from './formatters';

/** Central de Gestão: textos, ordem e contas dos alertas. Regras em docs/PLANO_CENTRAL_GESTAO.md. */

/** OS atrasada: autorizada há MAIS dias do que isto (mesmo corte de `ageLevel`). */
export const OVERDUE_DAYS = 30;
/** `cfg_assets_statuses`: MANUTENCAO. */
export const MAINTENANCE_STATUS_ID = 3;
/** Entradas de material mostradas na Central. */
export const ENTRIES_DAYS = 60;
/** Itens desenhados por vez em cada alerta; os demais entram conforme a rolagem. */
export const CENTRAL_ITEMS_PAGE = 20;

export interface CentralCompany { name: string; logo?: string }

export interface CentralItem {
    id: string;
    title: string;
    subtitle: string;
    /** Há quanto tempo, ou o saldo. */
    value: string;
    orderId?: string;
    visitId?: string;
    assetId?: string;
    /** Empresa executora: avatar à esquerda. */
    company?: CentralCompany;
}

export interface CentralSection { id: string; label: string; tone: 'danger' | 'warning' | 'success'; items: CentralItem[]; /** Valor da parte, já formatado. */ amount: string; /** Texto da lista vazia. */ empty: string }

export interface CentralBlock {
    total: number;
    /** Uma linha de contexto do alerta. */
    hint: string;
    items: CentralItem[];
    /** Partes do alerta: um cartão para cada, e a lista mostra a do cartão escolhido. */
    sections?: CentralSection[];
    /** Ressalva sobre os dados; aparece mesmo com o alerta zerado. */
    note?: string;
}

export interface OverdueOrders {
    total: number;
    highPriority: number;
    withoutDate: number;
    items: { id: string; mask: string; unit: string; services: string; priorityCode: string; days: number; company: CentralCompany }[];
}
export interface MaintenanceAssets {
    total: number;
    /** Do mais antigo ao mais novo; sem data por último. */
    items: { id: string; code: string; description: string; place: string; unit: string; since: string | null }[];
}
export interface VisitToApprove { id: string; mask: string; unit: string; leader: string; company: CentralCompany; stage: 'technical' | 'financial'; since: string | null }
export interface MaterialBelowMin { id: string; description: string; unit: string; warehouse: string; quantity: number; minStock: number; /** Custo de repor uma unidade. */ unitCost: number }
/** `date`: pedido (pendente), autorização (autorizada) ou entrada no estoque. */
export interface MaterialMovement { id: string; stage: 'pending' | 'authorized' | 'entry'; description: string; unit: string; quantity: number; total: number; detail: string; date: string | null }
export interface CentralMaterials { belowMin: MaterialBelowMin[]; movements: MaterialMovement[] }
export interface BudgetWaiting { id: string; orderId: string; orderMask: string; description: string; total: number; submittedAt?: string }
export interface CentralSchedule { total: number; done: number; running: number; suspended: number; pending: number }
export interface VisitInProgress { id: string; unit: string; teamKey: string; startedAt: string | null }

export const daysText = (days: number | null): string =>
    days === null ? 'Sem data' : days === 0 ? 'Hoje' : days === 1 ? '1 dia' : `${days} dias`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const joinParts = (...parts: (string | undefined | null | false)[]) => parts.filter(Boolean).join(' · ');
const number = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
/** Mais tempo primeiro; sem data vai para o fim. */
const byDays = (a: { days: number | null }, b: { days: number | null }) => (b.days ?? -1) - (a.days ?? -1);

/** Nome da empresa do item, como aparece no cabeçalho e no filtro. */
export const companyNameOf = (item: CentralItem): string | undefined => item.company && (item.company.name || 'Sem empresa');

/** Quantos itens do alerta são de cada empresa, da que tem mais para a que tem menos. */
export const companyCounts = (items: CentralItem[]): (CentralCompany & { count: number })[] => {
    const companies = new Map<string, CentralCompany & { count: number }>();
    for (const item of items) {
        const name = companyNameOf(item);
        if (!name) continue;
        const current = companies.get(name);
        if (current) current.count += 1;
        else companies.set(name, { ...item.company, name, count: 1 });
    }
    return [...companies.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
};

export const overdueBlock = (data: OverdueOrders): CentralBlock => ({
    total: data.total,
    hint: joinParts(
        `Autorizadas há mais de ${OVERDUE_DAYS} dias`,
        data.highPriority > 0 && `${data.highPriority} de prioridade alta`,
    ),
    note: data.withoutDate > 0
        ? `${plural(data.withoutDate, 'OS aberta não tem', 'OS abertas não têm')} data de autorização e não ${data.withoutDate === 1 ? 'entra' : 'entram'} nesta conta.`
        : undefined,
    items: data.items.map(o => ({
        id: o.id,
        orderId: o.id,
        company: o.company,
        title: o.mask,
        subtitle: joinParts(o.unit, o.services, o.priorityCode.trim().toUpperCase() === 'AT' && 'prioridade alta'),
        value: daysText(o.days),
    })),
});

/** Código "0" é ativo sem etiqueta: não identifica ninguém. */
const assetCode = (code: string) => (/^0*$/.test(code.trim()) ? '' : code.trim());

export const maintenanceBlock = (data: MaintenanceAssets, now: Date = new Date()): CentralBlock => {
    const items = data.items.map(a => ({ a, days: daysSince(a.since, now) }));
    const oldest = items[0]?.days ?? null;
    return {
        total: data.total,
        hint: oldest === null ? 'Em manutenção agora' : oldest === 0 ? 'Em manutenção desde hoje' : `O mais antigo está em manutenção há ${daysText(oldest)}`,
        items: items.map(({ a, days }) => ({
            id: a.id,
            assetId: a.id,
            title: [assetCode(a.code) || 'Sem código', a.description].filter(Boolean).join(' - '),
            subtitle: joinParts(a.unit, a.place),
            value: daysText(days),
        })),
    };
};

export const visitsBlock = (visits: VisitToApprove[], now: Date = new Date()): CentralBlock => {
    const technical = visits.filter(v => v.stage === 'technical').length;
    const financial = visits.length - technical;
    return {
        total: visits.length,
        hint: joinParts(technical > 0 && plural(technical, 'técnica', 'técnicas'), financial > 0 && plural(financial, 'financeira', 'financeiras')),
        items: visits
            .map(v => ({ v, days: daysSince(v.since, now) }))
            .sort(byDays)
            .map(({ v, days }) => ({
                id: v.id,
                visitId: v.id,
                company: v.company,
                title: v.unit || v.mask,
                subtitle: joinParts(v.unit && v.mask, v.leader, v.stage === 'technical' ? 'aprovação técnica' : 'aprovação financeira'),
                value: daysText(days),
            })),
    };
};

/** O número soma estoque baixo e compras em andamento; as entradas só informam, não pedem ação. */
export const materialsBlock = ({ belowMin, movements }: CentralMaterials, now: Date = new Date()): CentralBlock => {
    const stock: CentralItem[] = [...belowMin]
        // Quanto menor a parte do mínimo que resta, mais urgente.
        .sort((a, b) => a.quantity / a.minStock - b.quantity / b.minStock || a.description.localeCompare(b.description, 'pt-BR'))
        .map(m => ({
            id: m.id,
            title: m.description,
            subtitle: joinParts(m.warehouse, `mínimo ${number(m.minStock)} ${m.unit}`.trim()),
            value: `Saldo ${number(m.quantity)}`,
        }));
    const toItem = (m: MaterialMovement, value: string): CentralItem => ({
        id: m.id,
        title: m.description,
        subtitle: joinParts(`${number(m.quantity)} ${m.unit}`.trim(), shortCurrency(m.total), m.detail),
        value,
    });
    const waiting = (stage: MaterialMovement['stage']) => movements
        .filter(m => m.stage === stage)
        .map(m => ({ m, days: daysSince(m.date, now) }))
        .sort(byDays)
        .map(({ m, days }) => toItem(m, daysText(days)));
    const amount = (stage: MaterialMovement['stage']) => shortCurrency(movements.filter(m => m.stage === stage).reduce((sum, m) => sum + m.total, 0));
    const restock = belowMin.reduce((sum, m) => sum + (m.minStock - m.quantity) * m.unitCost, 0);
    const pending = waiting('pending');
    const authorized = waiting('authorized');
    const entries = movements
        .filter(m => m.stage === 'entry')
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .map(m => toItem(m, m.date ? formatDateInBrazil(m.date, 'date') : 'Sem data'));
    return {
        total: stock.length + pending.length + authorized.length,
        hint: `${stock.length} no mínimo ou abaixo · ${plural(pending.length, 'compra pendente', 'compras pendentes')} · ${plural(authorized.length, 'autorizada', 'autorizadas')}`,
        items: stock,
        sections: [
            { id: 'stock', label: 'Materiais no mínimo ou abaixo', tone: 'danger', amount: `${shortCurrency(restock)} para repor`, items: stock, empty: 'Nenhum material no mínimo ou abaixo.' },
            { id: 'pending', label: 'Compras Pendentes', tone: 'warning', amount: amount('pending'), items: pending, empty: 'Nenhuma compra pendente.' },
            { id: 'authorized', label: 'Compras Autorizadas', tone: 'warning', amount: amount('authorized'), items: authorized, empty: 'Nenhuma compra autorizada.' },
            { id: 'entries', label: `Entradas nos últimos ${ENTRIES_DAYS} dias`, tone: 'success', amount: amount('entry'), items: entries, empty: `Nenhuma entrada nos últimos ${ENTRIES_DAYS} dias.` },
        ],
    };
};

export const budgetsBlock = (budgets: BudgetWaiting[], today: string = getBrazilDateInputValue()): CentralBlock => ({
    total: budgets.length,
    hint: budgets.length === 0 ? 'Nenhum em análise' : `Somam ${shortCurrency(budgets.reduce((sum, b) => sum + Math.round(b.total * 100), 0) / 100)}`,
    items: budgets
        .map(b => ({ b, days: b.submittedAt ? daysWaiting(b.submittedAt, today) : null }))
        .sort(byDays)
        .map(({ b, days }) => ({
            id: b.id,
            orderId: b.orderId,
            title: b.description,
            subtitle: joinParts(b.orderMask, shortCurrency(b.total)),
            value: daysText(days),
        })),
});

/** Situações das OS programadas → andamento do dia. Cancelada sai da conta. */
export const scheduleSummary = (statusIds: number[]): CentralSchedule => {
    const active = statusIds.filter(id => id !== 7);
    const count = (id: number) => active.filter(s => s === id).length;
    const done = count(8), running = count(5), suspended = count(6);
    return { total: active.length, done, running, suspended, pending: active.length - done - running - suspended };
};

export interface FieldSummary { teams: number; longest: { visitId: string; unit: string; duration: string } | null }

export const fieldSummary = (visits: VisitInProgress[], now: Date = new Date()): FieldSummary => {
    const started = visits
        .flatMap(v => (v.startedAt ? [{ v, at: parseBrazilDate(v.startedAt).getTime() }] : []))
        .filter(x => !Number.isNaN(x.at))
        .sort((a, b) => a.at - b.at)[0];
    const minutes = started ? Math.max(0, Math.floor((now.getTime() - started.at) / 60_000)) : 0;
    return {
        teams: new Set(visits.map(v => v.teamKey)).size,
        longest: started ? { visitId: started.v.id, unit: started.v.unit, duration: durationText(minutes) } : null,
    };
};

const durationText = (minutes: number): string => {
    if (minutes >= 48 * 60) return `${Math.floor(minutes / 1440)} dias`;
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
};

/** Título da tela. Nunca diz que está em dia com consulta pendente ou com erro. */
export const centralTitle = (state: { total: number; loading: boolean; failed: boolean }): string => {
    if (state.total > 0) return `${state.total} ${state.total === 1 ? 'item precisa' : 'itens precisam'} de você`;
    if (state.loading) return 'Verificando a operação';
    return state.failed ? 'Não foi possível verificar tudo' : 'Nada pendente agora';
};
