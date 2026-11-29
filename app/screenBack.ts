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
    'team-shifts',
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
]);

export const hasHeaderBack = (screen: string): boolean => !SCREENS_WITHOUT_HEADER_BACK.has(screen);

/**
 * Destino do voltar no Perfil. `null` = é o próprio perfil (volta à aba principal).
 * Outro usuário volta para de onde foi aberto: aba Usuários da empresa ou Detalhes do Usuário.
 */
export const profileBackTarget = (
    viewingOtherUser: boolean, openedFromCompany: boolean,
): 'company-details' | 'user-details' | null => {
    if (!viewingOtherUser) return null;
    return openedFromCompany ? 'company-details' : 'user-details';
};

/**
 * Destino do voltar no formulário de novo usuário. A lista geral abre o formulário
 * com a empresa só com o id (sem nome); a tela da empresa, com ela completa.
 */
export const userFormBackTarget = (company: { name?: string } | null): 'company-details' | 'all-users' =>
    company?.name ? 'company-details' : 'all-users';
