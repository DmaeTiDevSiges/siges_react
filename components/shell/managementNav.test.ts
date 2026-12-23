import { getActiveManagementId, getManagementItems, isManagementScreen, splitShortcuts } from './managementNav';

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

describe('splitShortcuts', () => {
    const items = getManagementItems(all, true);
    const ids = (slots: number, active: string | null) => splitShortcuts(items, slots, active).visible.map(i => i.id);

    it('reserva o último lugar para o "Mais"', () => {
        expect(ids(5, 'orders')).toEqual(['orders', 'visits', 'schedule', 'budgets']);
        expect(splitShortcuts(items, 5, 'orders').hasMore).toBe(true);
    });

    it('tela atual escondida ocupa o último atalho', () => {
        expect(ids(5, 'evaluations')).toEqual(['orders', 'visits', 'schedule', 'evaluations']);
    });

    it('sem "Mais" quando tudo cabe', () => {
        const result = splitShortcuts(items.slice(0, 5), 5, null);
        expect(result.hasMore).toBe(false);
        expect(result.visible).toHaveLength(5);
    });
});
