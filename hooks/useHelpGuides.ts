import { useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';
import type { HelpGuide } from '../types';

export const HELP_GUIDES_KEY = ['help-guides'];
/** PDFs guardados no celular (ver helpGuideFiles). */
export const HELP_GUIDE_FILES_KEY = ['help-guide-files'];

const STORAGE_KEY = 'help_guides_list';

const readSaved = (): HelpGuide[] | undefined => {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? undefined;
    } catch {
        return undefined;
    }
};

const fetchGuides = async (): Promise<HelpGuide[]> => {
    try {
        const guides = await dataService.getHelpGuides();
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(guides)); } catch { /* sem espaço: só perde a lista offline */ }
        return guides;
    } catch (error) {
        const saved = readSaved();
        if (saved) return saved;
        throw error;
    }
};

/** Todos os manuais, inclusive ocultos e restritos (ver visibleGuides). Sem internet, a última lista lida. */
export const useHelpGuides = (enabled = true) => useQuery({
    queryKey: HELP_GUIDES_KEY,
    queryFn: fetchGuides,
    placeholderData: readSaved,
    // O "?" monta a cada tela: não consulta o banco em toda navegação.
    staleTime: 5 * 60_000,
    enabled,
});
