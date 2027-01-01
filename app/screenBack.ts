/**
 * Telas SEM seta de voltar no cabeçalho (abas principais, painéis e telas cujo
 * "Voltar" fica no rodapé). Extraído de App.tsx: o mesmo critério decide se o
 * botão voltar do Android usa o `handleBack` do cabeçalho.
 */
const SCREENS_WITHOUT_HEADER_BACK: ReadonlySet<string> = new Set([
    'dashboard',
    'order-visit-asset-activities',
    'order-visit-asset-materials',
    'ss-dashboard',
    'ss-dashboard-period',
    'orders-dashboard',
    'orders-dashboard-period',
    'visits-dashboard',
    'dashboard-units-power-electric',
    'dashboard-units-assets-tags',
    'dashboard-orders-admin-calendar',
    'dashboard-contracts-evaluations',
    'contracts-dashboard',
    'team-shifts',
    'budgets-dashboard',
    'management-central',
    'marketing-posts',
    'community',
    'leader-ranking',
    'services-history',
    'companies',
    'units-search',
    'assets-search',
    'technical-manuals',
    'settings',
    'profile-permissions',
    'notifications',
    'tools',
    'materials-search',
    'materials-dashboard',
    'material-form',
    'material-edit',
    'app-notices',
    'extra-workers',
    'rental-apportionment',
    'rental-contracts',
    'rate-contracts',
    'vehicles',
    'grant-dashboard',
    'orders-daily-schedule',
    'services-invoices',
]);

/** A Ajuda aberta pelo menu é tela principal (sem seta); aberta pelo Perfil, volta para ele. */
export const hasHeaderBack = (screen: string, activeTab?: string): boolean =>
    !SCREENS_WITHOUT_HEADER_BACK.has(screen) && !(screen === 'help' && activeTab === 'help');

/**
 * Destino do voltar no Perfil. `null` = é o próprio perfil (volta à aba principal).
 * Usuário aberto pela lista volta para de onde veio: aba Usuários da empresa ou lista geral.
 */
export const profileBackTarget = (
    viewingOtherUser: boolean, openedFromCompany: boolean,
): 'company-details' | 'all-users' | null => {
    if (!viewingOtherUser) return null;
    return openedFromCompany ? 'company-details' : 'all-users';
};

/**
 * Destino do voltar no formulário de novo usuário. A lista geral abre o formulário
 * com a empresa só com o id (sem nome); a tela da empresa, com ela completa.
 */
export const userFormBackTarget = (company: { name?: string } | null): 'company-details' | 'all-users' =>
    company?.name ? 'company-details' : 'all-users';

/** Perfil aberto de outra pessoa. Sem o usuário logado carregado, conta como outra. */
export const isViewingOtherUser = (
    selected: { uuid?: string } | null, current: { uuid?: string } | null,
): boolean => !!selected && selected.uuid !== current?.uuid;

type FixedBackTarget = 'settings' | 'route-management' | 'units-search';

/** Telas abertas sempre do mesmo lugar: o voltar não depende de seleção. */
const FIXED_BACK_TARGETS: ReadonlyMap<string, FixedBackTarget> = new Map([
    ['all-users', 'settings'],
    ['clients', 'settings'],
    ['ai-admin', 'settings'],
    ['asset-type-attributes', 'settings'],
    ['asset-attributes-brands', 'settings'],
    ['route-management', 'settings'],
    ['route-form', 'route-management'],
    ['route-edit', 'route-management'],
    ['unit-create', 'units-search'],
]);

/** Destino fixo do voltar. `null` = o App decide pela seleção atual. */
export const fixedBackTarget = (screen: string): FixedBackTarget | null => FIXED_BACK_TARGETS.get(screen) ?? null;

/** A Revisão da equipe volta para onde foi aberta: o aviso do Meu Painel ou Ajustes. */
export const usersReviewBackTarget = (openedFromDashboard: boolean): 'dashboard' | 'settings' =>
    openedFromDashboard ? 'dashboard' : 'settings';
