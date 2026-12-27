import { Directory, Filesystem } from '@capacitor/filesystem';
import type { HelpGuide } from '../../types';
import { FileUtils } from '../../utils/FileUtils';
import { r2Service } from '../media/r2Service';

/**
 * Cópia dos manuais de uso no celular, para abrir sem internet.
 * Manual trocado tem outro `fileName`: basta comparar os nomes para saber o que baixar.
 */

const DIR = 'help-guides';
const directory = Directory.Data;
const PARTIAL = '.partial';

const pathOf = (fileName: string) => `${DIR}/${fileName}`;

const listFiles = async (): Promise<string[]> => {
    try {
        return (await Filesystem.readdir({ path: DIR, directory })).files.map(f => f.name);
    } catch {
        return []; // a pasta só existe depois do primeiro download
    }
};

const remove = (fileName: string) => Filesystem.deleteFile({ path: pathOf(fileName), directory }).catch(() => undefined);

const fetchAndSave = async (guide: HelpGuide): Promise<Blob> => {
    const blob = await r2Service.downloadFile(`${guide.filePath}/${guide.fileName}`);
    const partial = pathOf(guide.fileName + PARTIAL);
    // Grava com outro nome e renomeia: app fechado no meio não deixa um PDF incompleto.
    await Filesystem.writeFile({ path: partial, directory, data: await FileUtils.blobToBase64(blob), recursive: true });
    await Filesystem.rename({ from: partial, to: pathOf(guide.fileName), directory });
    return blob;
};

export const listSavedGuides = async (): Promise<string[]> => (await listFiles()).filter(name => !name.endsWith(PARTIAL)).sort();

let running: Promise<number> | null = null;

/** Baixa o que falta e apaga o que saiu da lista. Devolve quantos não baixaram. */
export const downloadMissingGuides = (guides: HelpGuide[]): Promise<number> => {
    running ??= (async () => {
        const wanted = new Set(guides.map(g => g.fileName));
        const files = await listFiles();
        for (const name of files) if (!wanted.has(name)) await remove(name);
        let failed = 0;
        for (const guide of guides) {
            if (files.includes(guide.fileName)) continue;
            try {
                await fetchAndSave(guide);
            } catch (error) {
                failed++;
                console.warn('[helpGuideFiles] Manual não baixado:', guide.fileName, error);
            }
        }
        return failed;
    })().finally(() => { running = null; });
    return running;
};

/** PDF do manual: a cópia do aparelho ou, na falta dela, o do servidor (e guarda). */
export const loadGuide = async (guide: HelpGuide): Promise<Blob> => {
    if ((await listFiles()).includes(guide.fileName)) {
        const { data } = await Filesystem.readFile({ path: pathOf(guide.fileName), directory });
        const bytes = Uint8Array.from(atob(data as string), c => c.charCodeAt(0));
        return new Blob([bytes], { type: 'application/pdf' });
    }
    return fetchAndSave(guide);
};
