import { useAuth } from '../contexts/AuthContext';

/** Empresa que vê tudo (dona do sistema). */
export const FULL_ACCESS_COMPANY_ID = '1';

/** Telas de transportes que só a empresa 1 enxerga (contratos e cadastro de veículos). */
const COMPANY_ADMIN_ONLY_SCREENS = ['rental-contracts', 'rate-contracts', 'vehicles'];
export const isCompanyAdminOnlyScreen = (screen: string): boolean => COMPANY_ADMIN_ONLY_SCREENS.includes(screen);

interface CompanyScope {
    /** Empresa a que o usuário está restrito; `null` = sem restrição; `'none'` = usuário sem empresa. */
    scopedCompanyId: string | null;
    isRestricted: boolean;
}

/** Escopo por empresa do usuário logado: `company_id <> 1` só vê a própria empresa. */
export const useCompanyScope = (): CompanyScope => {
    const { currentUser } = useAuth();
    if (!currentUser) return { scopedCompanyId: null, isRestricted: false };
    const raw = currentUser.companyId;
    const companyId = raw == null || raw === '' ? 'none' : String(raw);
    if (companyId === FULL_ACCESS_COMPANY_ID) return { scopedCompanyId: null, isRestricted: false };
    return { scopedCompanyId: companyId, isRestricted: true };
};
