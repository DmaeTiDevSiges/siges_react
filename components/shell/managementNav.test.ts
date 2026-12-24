import { getActiveManagementId, getManagementItems, isManagementScreen, getVisibleShortcuts } from './managementNav';

const all = () => true;

describe('getManagementItems', () => {
    it('ordem completa para admin super', () => {
        expect(getManagementItems(all, true).map(i => i.id)).toEqual(['orders', 'visits', 'schedule', 'budgets', 'requests',
            'timeline', 'calendar', 'units', 'materials', 'transport', 'idleness', 'contracts', 'evaluations']);
    });

    it('calendário exige admin super', () => {
        expect(getManagementItems(all, false).map(i => i.id)).not.toContain('calendar');
    });

    it('admin super vê Contratos sem a permissão', () => {
        expect(getManagementItems(() => false, true).map(i => i.id)).toEqual(['contracts']);
    });
});

describe('tela atual', () => {
    it.each([
        ['orders-dashboard-period', 'VISITAS', 'orders'],
        ['orders-dashboard', 'OS', 'orders'],
        ['orders-dashboard', 'VISITAS', 'visits'],
        ['visits-dashboard', 'OS', 'visits'],
        ['ss-dashboard-period', 'OS', 'requests'],
        ['vehicles', 'OS', 'transport'],
        ['rental-contracts', 'OS', 'transport'],
        ['rate-contracts', 'OS', 'transport'],
        ['services-history', 'OS', null],
        ['dashboard-units-power-electric', 'OS', null],
    ] as const)('em %s/%s o ativo é %s', (screen, tab, id) => {
        expect(getActiveManagementId(screen, tab)).toBe(id);
    });

    it('Meu Painel não é Gestão; histórico de serviços é', () => {
        expect(isManagementScreen('dashboard')).toBe(false);
        expect(isManagementScreen('services-history')).toBe(true);
    });
});

describe('getVisibleShortcuts', () => {
    const items = getManagementItems(all, true);
    const ids = (slots: number, active: string | null) => getVisibleShortcuts(items, slots, active).map(i => i.id);

    it('ocupa todos os lugares, na ordem', () => {
        expect(ids(5, 'orders')).toEqual(['orders', 'visits', 'schedule', 'budgets', 'requests']);
    });

    it('tela atual escondida ocupa o último atalho', () => {
        expect(ids(5, 'evaluations')).toEqual(['orders', 'visits', 'schedule', 'budgets', 'evaluations']);
    });

    it('mostra todas quando cabem', () => {
        expect(getVisibleShortcuts(items.slice(0, 3), 5, null)).toHaveLength(3);
    });
});
