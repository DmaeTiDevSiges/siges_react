import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';
import { FileUtils } from './FileUtils';
import type { HelpGuide } from './helpGuides';

/** No app nativo e no desktop não há aba do navegador: o arquivo é entregue ao leitor de PDF do aparelho. */
const isInstalledApp = () => Capacitor.isNativePlatform() || !!(window as any).electronAPI?.isElectron;

const plainName = (title: string) => title.normalize('NFD').replace(/[^\w\s-]/g, '');

const load = async (url: string): Promise<Blob> => {
    const response = await fetch(url);
    const bytes = await response.arrayBuffer();
    // Arquivo ausente pode voltar como o index.html do app, com status 200.
    const signature = String.fromCharCode(...new Uint8Array(bytes.slice(0, 5)));
    if (!response.ok || signature !== '%PDF-') throw new Error(`Manual inválido: ${url}`);
    return new Blob([bytes], { type: 'application/pdf' });
};

export const openHelpGuide = async (guide: HelpGuide): Promise<void> => {
    const url = `/guides/${guide.id}.pdf`;
    const installed = isInstalledApp();
    const offline = !installed && !navigator.onLine;
    try {
        // Sem internet, o navegador só tem o manual que já foi aberto (cache do sw.js).
        let blob = installed || offline ? await load(url) : null;
        if (!installed && window.open(url, '_blank')) return;
        blob ??= await load(url);
        await FileUtils.downloadFile(blob, `SIGES - ${plainName(guide.title)}.pdf`);
    } catch (error) {
        console.error('[openHelpGuide] Falha ao abrir', error);
        toast.error(offline
            ? 'Sem internet. Conecte-se para abrir este manual pela primeira vez.'
            : 'Não foi possível abrir o manual.');
    }
};
