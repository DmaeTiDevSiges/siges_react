import { getActiveManagementId, getManagementItems, getManagementTab, isManagementScreen, isManagementTab } from './managementNav';

const all = () => true;

describe('getManagementItems', () => {
    it('ordem completa para admin super', () => {
        expect(getManagementItems(all, true).map(i => i.id)).toEqual(['central', 'orders', 'requests', 'schedule', 'visits', 'timeline',
            'calendar', 'marketing', 'units', 'materials', 'transport', 'contracts', 'budgets', 'evaluations', 'idleness']);
    });

    it('Central e calendário exigem admin super', () => {
        const ids = getManagementItems(all, false).map(i => i.id);
        expect(ids).not.toContain('central');
        expect(ids).not.toContain('calendar');
    });

    it('Divulgações segue a permissão de divulgar', () => {
        const ids = (key: string) => getManagementItems(k => k === key, false).map(i => i.id);
        expect(ids('marketing_posts')).toEqual(['marketing']);
        expect(ids('community')).toEqual([]);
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

it('toda tela do menu deixa o botão "Gestão" destacado', () => {
    const tabs = getManagementItems(all, true).map(getManagementTab);
    expect(tabs.filter(tab => !isManagementTab(tab))).toEqual([]);
    expect(['dashboard', 'materials', 'units', 'settings'].filter(isManagementTab)).toEqual([]);
});
