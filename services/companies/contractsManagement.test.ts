import {
    ContractManagementRow,
    LOW_BALANCE_RATIO,
    getAlerts,
    getBalance,
    getDeadlineStatus,
    getExecutedRatio,
    mapContractManagementRow,
    summarize,
} from './contractsManagement';

const NOW = new Date('2026-12-13T15:00:00-03:00');

const row = (over: Partial<ContractManagementRow> = {}): ContractManagementRow => ({
    contractId: '1',
    code: 'C-1',
    clientName: 'Cliente',
    managerNames: ['Gestor'],
    logoUrl: null,
    isAvailable: true,
    dateStart: '2026-01-01T00:00:00',
    dateEnd: '2027-12-31T00:00:00',
    totalValue: 100,
    executedValue: 50,
    visitsCount: 3,
    monthly: [],
    ...over,
});

describe('contractsManagement', () => {
    test('LOW_BALANCE_RATIO é 20%', () => {
        expect(LOW_BALANCE_RATIO).toBe(0.2);
    });

    test('getExecutedRatio devolve null com totalValue 0 ou nulo', () => {
        expect(getExecutedRatio(row({ totalValue: 0 }))).toBeNull();
        expect(getExecutedRatio(row({ totalValue: null }))).toBeNull();
    });

    test('getExecutedRatio não limita acima de 1 e getAlerts marca estourado sem saldo-baixo', () => {
        const r = row({ totalValue: 100, executedValue: 120 });
        expect(getExecutedRatio(r)).toBe(1.2);
        expect(getBalance(r)).toBe(-20);
        const alerts = getAlerts(r, NOW);
        expect(alerts).toContain('estourado');
        expect(alerts).not.toContain('saldo-baixo');
    });

    test('getBalance sem valor contratado é 0 menos o aprovado (nulo ou 0)', () => {
        expect(getBalance(row({ totalValue: null, executedValue: 50 }))).toBe(-50);
        expect(getBalance(row({ totalValue: 0, executedValue: 500 }))).toBe(-500);
        expect(getBalance(row({ totalValue: 0, executedValue: 0 }))).toBe(0);
    });

    test('sem dateEnd: sem-prazo e sem alerta vencendo', () => {
        const r = row({ dateEnd: null });
        expect(getDeadlineStatus(r, NOW)).toBe('sem-prazo');
        expect(getAlerts(r, NOW)).not.toContain('vencendo');
    });

    test('dateEnd ontem: vencido e fora de expiring30', () => {
        const r = row({ dateEnd: '2026-12-12T00:00:00' });
        expect(getDeadlineStatus(r, NOW)).toBe('vencido');
        expect(summarize([r], NOW).expiring30).toBe(0);
    });

    test('dateEnd hoje ainda não venceu (vence ao fim do dia)', () => {
        expect(getDeadlineStatus(row({ dateEnd: '2026-12-13T00:00:00' }), NOW)).toBe('ate-30');
    });

    test('faixas de vencimento 30/60/90 e ok; summarize acumula 30 ⊂ 60 ⊂ 90', () => {
        const r29 = row({ dateEnd: '2027-01-11T00:00:00' });
        const r45 = row({ dateEnd: '2027-01-27T00:00:00' });
        const r80 = row({ dateEnd: '2027-03-03T00:00:00' });
        const r200 = row({ dateEnd: '2027-07-01T00:00:00' });
        expect(getDeadlineStatus(r29, NOW)).toBe('ate-30');
        expect(getDeadlineStatus(r45, NOW)).toBe('ate-60');
        expect(getDeadlineStatus(r80, NOW)).toBe('ate-90');
        expect(getDeadlineStatus(r200, NOW)).toBe('ok');
        const s = summarize([r29, r45, r80, r200], NOW);
        expect([s.expiring30, s.expiring60, s.expiring90]).toEqual([1, 2, 3]);
    });

    test('saldo 19% gera saldo-baixo; 21% não', () => {
        expect(getAlerts(row({ totalValue: 100, executedValue: 81 }), NOW)).toContain('saldo-baixo');
        expect(getAlerts(row({ totalValue: 100, executedValue: 79 }), NOW)).not.toContain('saldo-baixo');
    });

    test('sem gestor gera alerta sem-gestor', () => {
        expect(getAlerts(row({ managerNames: [] }), NOW)).toContain('sem-gestor');
    });

    test('summarize soma apenas contratos disponíveis; o saldo só considera contratos com valor', () => {
        const s = summarize(
            [
                row({ totalValue: 100, executedValue: 40 }),
                row({ contractId: '2', totalValue: 200, executedValue: 50, isAvailable: false }),
                row({ contractId: '3', totalValue: null, executedValue: 10 }),
            ],
            NOW,
        );
        expect(s.activeCount).toBe(2);
        expect(s.totalValue).toBe(100);
        expect(s.executedValue).toBe(50);
        expect(s.balance).toBe(60);
    });

    test('summarize separa os contratos sem valor (nulo ou 0) e o executado deles', () => {
        const s = summarize(
            [
                row({ totalValue: 1000, executedValue: 400 }),
                row({ contractId: '2', totalValue: null, executedValue: 250 }),
                row({ contractId: '3', totalValue: 0, executedValue: 100 }),
                row({ contractId: '4', totalValue: 0, executedValue: 0 }),
            ],
            NOW,
        );
        expect(s.executedValue).toBe(750);
        expect(s.balance).toBe(600);
        expect(s.noValueCount).toBe(3);
        expect(s.noValueExecuted).toBe(350);
    });

    test('execução sem valor contratado (nulo ou 0) gera alerta sem-valor, sem estourado nem saldo-baixo', () => {
        for (const totalValue of [0, null]) {
            const alerts = getAlerts(row({ totalValue, executedValue: 500 }), NOW);
            expect(alerts).toContain('sem-valor');
            expect(alerts).not.toContain('estourado');
            expect(alerts).not.toContain('saldo-baixo');
        }
    });

    test('sem valor e sem execução não gera alerta sem-valor', () => {
        expect(getAlerts(row({ totalValue: 0, executedValue: 0 }), NOW)).not.toContain('sem-valor');
    });
});

describe('mapContractManagementRow', () => {
    test('converte snake_case, números em string, monthly nulo e total nulo', () => {
        const mapped = mapContractManagementRow({
            id: 7,
            code: 'C-7',
            client_company_name: 'ACME',
            manager_names: ['Ana'],
            is_available: true,
            date_start: '2026-01-01T00:00:00',
            date_end: null,
            total_value: null,
            executed_value: '123.45',
            visits_count: '4',
            monthly: null,
        });
        expect(mapped).toEqual({
            contractId: '7',
            code: 'C-7',
            clientName: 'ACME',
            managerNames: ['Ana'],
            logoUrl: null,
            isAvailable: true,
            dateStart: '2026-01-01T00:00:00',
            dateEnd: null,
            totalValue: null,
            executedValue: 123.45,
            visitsCount: 4,
            monthly: [],
        });
    });

    test('contrato sem linha na view tem executado 0 e converte valores do monthly', () => {
        const mapped = mapContractManagementRow({
            id: 8,
            total_value: '1000',
            monthly: [{ month: '2026-11', value: '10.5' }],
        });
        expect(mapped.executedValue).toBe(0);
        expect(mapped.visitsCount).toBe(0);
        expect(mapped.totalValue).toBe(1000);
        expect(mapped.isAvailable).toBe(true);
        expect(mapped.managerNames).toEqual([]);
        expect(mapped.monthly).toEqual([{ month: '2026-11', value: 10.5 }]);
    });

    test('repassa o logo da empresa em logoUrl', () => {
        expect(mapContractManagementRow({ id: 9, logo_url: 'https://x/logo.png' }).logoUrl).toBe('https://x/logo.png');
        expect(mapContractManagementRow({ id: 9 }).logoUrl).toBeNull();
    });
});
