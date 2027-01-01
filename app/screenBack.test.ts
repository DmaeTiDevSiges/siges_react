import { fixedBackTarget, hasHeaderBack, isViewingOtherUser, profileBackTarget, userFormBackTarget, usersReviewBackTarget } from './screenBack';

describe('hasHeaderBack', () => {
    it('abas principais não têm seta', () => {
        for (const s of ['dashboard', 'orders-dashboard', 'visits-dashboard', 'units-search', 'assets-search', 'settings', 'services-invoices', 'marketing-posts', 'community']) {
            expect(hasHeaderBack(s)).toBe(false);
        }
    });

    it('"Voltar" no rodapé (atividades/materiais do ativo) não usa a seta do cabeçalho', () => {
        expect(hasHeaderBack('order-visit-asset-activities')).toBe(false);
        expect(hasHeaderBack('order-visit-asset-materials')).toBe(false);
    });

    it('telas internas têm seta', () => {
        for (const s of ['order-detail', 'order-visit-execute', 'order-visit-asset-report', 'asset-details', 'company-details', 'community-post', 'community-profile']) {
            expect(hasHeaderBack(s)).toBe(true);
        }
    });
});

describe('profileBackTarget', () => {
    it('usuário aberto pela empresa volta para a empresa', () => {
        expect(profileBackTarget(true, true)).toBe('company-details');
    });

    it('usuário aberto pela lista volta para a lista', () => {
        expect(profileBackTarget(true, false)).toBe('all-users');
    });

    it('o próprio perfil volta para a aba principal (null), mesmo após passar pela empresa', () => {
        expect(profileBackTarget(false, false)).toBeNull();
        expect(profileBackTarget(false, true)).toBeNull();
    });
});

describe('userFormBackTarget', () => {
    it('novo usuário aberto pela empresa volta para a empresa', () => {
        expect(userFormBackTarget({ name: 'DMAE' })).toBe('company-details');
    });

    it('aberto pela lista geral (empresa só com id) ou sem empresa volta para a lista', () => {
        expect(userFormBackTarget({})).toBe('all-users');
        expect(userFormBackTarget(null)).toBe('all-users');
    });
});

describe('isViewingOtherUser', () => {
    it('sem selecionado ou selecionado = logado é o próprio perfil', () => {
        expect(isViewingOtherUser(null, { uuid: 'a' })).toBe(false);
        expect(isViewingOtherUser({ uuid: 'a' }, { uuid: 'a' })).toBe(false);
    });
    it('uuid diferente, ou logado ainda não carregado, é outra pessoa', () => {
        expect(isViewingOtherUser({ uuid: 'b' }, { uuid: 'a' })).toBe(true);
        expect(isViewingOtherUser({ uuid: 'b' }, null)).toBe(true);
    });
});

describe('hasHeaderBack na Ajuda', () => {
    it('aberta pelo menu é tela principal, sem seta; pelo Perfil, tem seta', () => {
        expect(hasHeaderBack('help', 'help')).toBe(false);
        expect(hasHeaderBack('help', 'profile')).toBe(true);
    });

    it('a aba não muda as outras telas', () => {
        expect(hasHeaderBack('unit-details', 'help')).toBe(true);
        expect(hasHeaderBack('dashboard', 'help')).toBe(false);
    });
});

describe('usersReviewBackTarget', () => {
    it('volta para onde foi aberta: aviso do Meu Painel ou Ajustes', () => {
        expect(usersReviewBackTarget(true)).toBe('dashboard');
        expect(usersReviewBackTarget(false)).toBe('settings');
    });
});

describe('fixedBackTarget', () => {
    it.each(['all-users', 'clients', 'ai-admin', 'asset-type-attributes', 'asset-attributes-brands', 'route-management'])(
        '%s volta para Ajustes', s => expect(fixedBackTarget(s)).toBe('settings'));

    it('formulário de rota volta para a lista de rotas', () => {
        expect(fixedBackTarget('route-form')).toBe('route-management');
        expect(fixedBackTarget('route-edit')).toBe('route-management');
    });

    it('nova unidade volta para a busca de unidades', () => {
        expect(fixedBackTarget('unit-create')).toBe('units-search');
    });

    it('tela sem destino fixo devolve null', () => {
        expect(fixedBackTarget('order-detail')).toBeNull();
    });
});
