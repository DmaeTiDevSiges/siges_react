import { useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';

/** Empresa cujo avatar aparece na splash, para todos os usuários (a splash vem antes do login). */
const SPLASH_COMPANY_ID = '1';
const STORAGE_KEY = 'siges_splash_company_logo';

const readStored = (): string | undefined => {
    try { return localStorage.getItem(STORAGE_KEY) || undefined; } catch { return undefined; }
};

const store = (url: string | null) => {
    try {
        if (url) localStorage.setItem(STORAGE_KEY, url);
        else localStorage.removeItem(STORAGE_KEY);
    } catch { /* sem armazenamento: só perde o atalho da próxima abertura */ }
};

/**
 * Endereço do avatar da splash: usa na hora o da última abertura e confere o atual no cadastro.
 * `undefined` = ainda buscando; `null` = não há avatar para mostrar.
 */
export function useSplashCompanyLogo(): string | null | undefined {
    const { data, isError } = useQuery({
        queryKey: ['companies', 'splash-logo', SPLASH_COMPANY_ID],
        queryFn: async () => {
            const url = await dataService.getCompanyLogoUrl(SPLASH_COMPANY_ID);
            store(url);
            return url;
        },
        placeholderData: readStored,
        retry: false,
        staleTime: Infinity,
    });
    if (isError) return readStored() ?? null;
    return data;
}
