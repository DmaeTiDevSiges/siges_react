/**
 * Gestão de Contratos (acompanhamento): regras puras de saldo, prazo e alertas.
 * Sem acesso a banco; o serviço (companiesService) só monta as linhas.
 */

export type ContractManagementRow = {
    contractId: string;
    code: string | null;
    clientName: string | null;
    managerNames: string[];
    /** Logo da empresa parceira do contrato (mesmo avatar da lista de contratos). */
    logoUrl: string | null;
    isAvailable: boolean;
    dateStart: string | null;
    dateEnd: string | null;
    totalValue: number | null;
    executedValue: number;
    visitsCount: number;
    monthly: { month: string; value: number }[];
};

export type DeadlineStatus = 'sem-prazo' | 'vencido' | 'ate-30' | 'ate-60' | 'ate-90' | 'ok';
export type ContractAlert = 'vencendo' | 'saldo-baixo' | 'sem-gestor' | 'estourado' | 'sem-valor';

/** Saldo restante abaixo desta fração do contratado gera alerta. */
export const LOW_BALANCE_RATIO = 0.2;

const BRAZIL_TIME_ZONE = 'America/Sao_Paulo';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Dia civil (AAAA-MM-DD) de `now` no horário de São Paulo, em UTC-meia-noite. */
const brazilToday = (now: Date): number => {
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: BRAZIL_TIME_ZONE }).format(now);
    return Date.parse(`${ymd}T00:00:00Z`);
};

/** Timestamp do banco sem offset já é horário de São Paulo: o dia civil são os 10 primeiros caracteres. */
const civilDay = (value: string): number => Date.parse(`${value.slice(0, 10)}T00:00:00Z`);

/** Contrato com valor contratado cadastrado (nulo ou 0 = sem valor). */
export const hasValue = (row: ContractManagementRow): boolean => !!row.totalValue && row.totalValue > 0;

/**
 * Saldo do contrato: contratado (nulo = 0) menos aprovado. Sem valor contratado fica negativo,
 * o que mostra o aprovado sem cobertura. O saldo TOTAL do painel (`summarize`) é outra conta e
 * continua ignorando contratos sem valor.
 */
export const getBalance = (row: ContractManagementRow): number =>
    (row.totalValue ?? 0) - row.executedValue;

export const getExecutedRatio = (row: ContractManagementRow): number | null =>
    !row.totalValue ? null : row.executedValue / row.totalValue;

export const getDeadlineStatus = (row: ContractManagementRow, now: Date): DeadlineStatus => {
    if (!row.dateEnd) return 'sem-prazo';
    const end = civilDay(row.dateEnd);
    if (Number.isNaN(end)) return 'sem-prazo';
    const days = Math.round((end - brazilToday(now)) / MS_PER_DAY);
    if (days < 0) return 'vencido';
    if (days <= 30) return 'ate-30';
    if (days <= 60) return 'ate-60';
    if (days <= 90) return 'ate-90';
    return 'ok';
};

export const getAlerts = (row: ContractManagementRow, now: Date): ContractAlert[] => {
    const alerts: ContractAlert[] = [];
    const deadline = getDeadlineStatus(row, now);
    if (deadline === 'ate-30' || deadline === 'ate-60' || deadline === 'ate-90') alerts.push('vencendo');

    const balance = getBalance(row);
    if (!hasValue(row) && row.executedValue > 0) alerts.push('sem-valor');
    if (row.totalValue && balance != null) {
        if (balance < 0) alerts.push('estourado');
        else if (balance / row.totalValue < LOW_BALANCE_RATIO) alerts.push('saldo-baixo');
    }
    if (row.managerNames.length === 0) alerts.push('sem-gestor');
    return alerts;
};

export const summarize = (rows: ContractManagementRow[], now: Date) => {
    const active = rows.filter(r => r.isAvailable);
    const valued = active.filter(hasValue);
    const noValue = active.filter(r => !hasValue(r));
    const totalValue = valued.reduce((sum, r) => sum + (r.totalValue as number), 0);
    const executedValue = active.reduce((sum, r) => sum + r.executedValue, 0);
    // O saldo só desconta o executado dos contratos que têm valor contratado.
    const executedWithValue = valued.reduce((sum, r) => sum + r.executedValue, 0);
    const statuses = active.map(r => getDeadlineStatus(r, now));
    const in30 = statuses.filter(s => s === 'ate-30').length;
    const in60 = in30 + statuses.filter(s => s === 'ate-60').length;
    const in90 = in60 + statuses.filter(s => s === 'ate-90').length;
    return {
        activeCount: active.length,
        totalValue,
        executedValue,
        balance: totalValue - executedWithValue,
        noValueCount: noValue.length,
        noValueExecuted: noValue.reduce((sum, r) => sum + r.executedValue, 0),
        expiring30: in30,
        expiring60: in60,
        expiring90: in90,
    };
};

const toNumber = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const toNullableNumber = (value: unknown): number | null =>
    value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

/**
 * Normaliza o objeto bruto (contrato + linha da view `v_contracts_management` +
 * nomes dos gestores, montado pelo serviço) para `ContractManagementRow`.
 * Contrato sem linha na view chega sem `executed_value`: executado 0.
 */
export const mapContractManagementRow = (raw: any): ContractManagementRow => ({
    contractId: String(raw.id),
    code: raw.code ?? null,
    clientName: raw.client_company_name ?? null,
    managerNames: Array.isArray(raw.manager_names) ? raw.manager_names : [],
    logoUrl: raw.logo_url ?? null,
    isAvailable: raw.is_available ?? true,
    dateStart: raw.date_start ?? null,
    dateEnd: raw.date_end ?? null,
    totalValue: toNullableNumber(raw.total_value),
    executedValue: toNumber(raw.executed_value),
    visitsCount: toNumber(raw.visits_count),
    monthly: Array.isArray(raw.monthly)
        ? raw.monthly.map((m: any) => ({ month: String(m.month), value: toNumber(m.value) }))
        : [],
});
