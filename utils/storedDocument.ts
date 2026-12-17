import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';
import { r2Service } from '../services/media/r2Service';
import { FileUtils } from './FileUtils';

/** Abrir e baixar documentos guardados no R2. */
export interface StoredDocument {
    /** Pasta no R2; o caminho completo é `filePath/fileName`. */
    filePath: string;
    fileName: string;
    originalFileName: string;
}

/** Só o que o navegador mostra com segurança; o resto é baixado. */
const VIEWABLE: Record<string, string> = {
    pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
};

const download = (doc: StoredDocument) => r2Service.downloadFile(`${doc.filePath}/${doc.fileName}`);

/** No app nativo e no desktop não há aba do navegador: o arquivo é baixado. */
const canOpenTab = () => !Capacitor.isNativePlatform() && !(window as any).electronAPI?.isElectron;

export const saveStoredDocument = async (doc: StoredDocument): Promise<void> => {
    try {
        await FileUtils.downloadFile(await download(doc), doc.originalFileName);
    } catch (error) {
        console.error('[storedDocument] Falha ao baixar', error);
        toast.error('Não foi possível baixar o documento.');
    }
};

export const openStoredDocument = async (doc: StoredDocument): Promise<void> => {
    const type = VIEWABLE[doc.fileName.split('.').pop()!.toLowerCase()];
    // A aba precisa ser aberta no próprio toque: depois do download o navegador bloqueia.
    const tab = type && canOpenTab() ? window.open('', '_blank') : null;
    try {
        const blob = await download(doc);
        if (!tab) {
            await FileUtils.downloadFile(blob, doc.originalFileName);
            return;
        }
        const url = URL.createObjectURL(new Blob([blob], { type }));
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
        console.error('[storedDocument] Falha ao abrir', error);
        tab?.close();
        toast.error('Não foi possível abrir o documento.');
    }
};
