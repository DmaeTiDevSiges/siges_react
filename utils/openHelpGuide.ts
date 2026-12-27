import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';
import { loadGuide } from '../services/help/helpGuideFiles';
import type { HelpGuide } from '../types';
import { FileUtils } from './FileUtils';
import { openStoredDocument } from './storedDocument';

const plainName = (title: string) => title.normalize('NFD').replace(/[^\w\s-]/g, '').trim();

/** No celular abre a cópia do aparelho; no navegador e no computador, como os outros documentos do R2. */
export const openHelpGuide = async (guide: HelpGuide): Promise<void> => {
    const name = `SIGES - ${plainName(guide.title)}.pdf`;
    if (!Capacitor.isNativePlatform()) {
        await openStoredDocument({ filePath: guide.filePath, fileName: guide.fileName, originalFileName: name });
        return;
    }
    try {
        await FileUtils.downloadFile(await loadGuide(guide), name);
    } catch (error) {
        console.error('[openHelpGuide] Falha ao abrir', error);
        toast.error(navigator.onLine
            ? 'Não foi possível abrir o manual.'
            : 'Sem internet. Este manual ainda não foi baixado neste celular.');
    }
};
