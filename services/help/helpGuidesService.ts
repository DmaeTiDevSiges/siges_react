import type { HelpGuide, HelpGuideFields } from '../../types';
import { supabase } from '../core/supabase';
import { r2Service } from '../media/r2Service';

/**
 * Manuais de uso do SIGES (migration 20261288). O PDF fica no R2 e cada troca ganha
 * um nome novo: é assim que o celular percebe que precisa baixar de novo.
 */

const TABLE = 'cfg_app_help_guides';
/** Empresa 0 = de todas: o worker r2-files só aceita pastas com o número da empresa. */
const FOLDER = 'companies/0/help-guides';

type StoredGuide = Pick<HelpGuide, 'id' | 'filePath' | 'fileName'>;

const columns = (fields: HelpGuideFields) => ({
    title: fields.title.trim(),
    description: fields.description.trim(),
    topic: fields.topic.trim(),
    screens: fields.screens,
    permission_key: fields.permissionKey,
    is_available: fields.isAvailable,
});

/** UPDATE barrado pela RLS volta sem erro e sem linhas: precisa virar erro. */
const updateRow = async (id: string, values: Record<string, unknown>): Promise<void> => {
    const { data, error } = await supabase.from(TABLE).update(values).eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Nada foi alterado: sem permissão ou registro inexistente.');
};

/** O registro já está certo: falha aqui só deixa um arquivo sobrando. */
const discard = async (path: string): Promise<void> => {
    try {
        await r2Service.deleteFile(path);
    } catch (error) {
        console.warn('[helpGuidesService] Arquivo não foi para a lixeira:', path, error);
    }
};

/** Envia o PDF e grava com `write`; se a gravação falhar, o arquivo enviado é descartado. */
const withUpload = async (file: File, onProgress: ((progress: number) => void) | undefined, write: (fileColumns: Record<string, unknown>) => Promise<void>) => {
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}.pdf`;
    const path = `${FOLDER}/${fileName}`;
    await r2Service.uploadFile(file, path, onProgress);
    try {
        await write({ file_path: FOLDER, file_name: fileName, original_file_name: file.name, file_size_bytes: file.size });
    } catch (error) {
        await discard(path);
        throw error;
    }
};

export const helpGuidesService = {
    async getHelpGuides(): Promise<HelpGuide[]> {
        const { data, error } = await supabase.from(TABLE).select('*').eq('is_deleted', false).order('order_index').order('title');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: String(row.id),
            title: row.title,
            description: row.description ?? '',
            topic: row.topic,
            screens: row.screens ?? [],
            permissionKey: row.permission_key ?? null,
            filePath: row.file_path,
            fileName: row.file_name,
            originalFileName: row.original_file_name,
            fileSizeBytes: Number(row.file_size_bytes),
            isAvailable: row.is_available,
        }));
    },

    async createHelpGuide(fields: HelpGuideFields, file: File, onProgress?: (progress: number) => void): Promise<void> {
        await withUpload(file, onProgress, async fileColumns => {
            const { error } = await supabase.from(TABLE).insert({ ...columns(fields), ...fileColumns });
            if (error) throw error;
        });
    },

    /** Sem `file`, o PDF atual continua. */
    async updateHelpGuide(guide: StoredGuide, fields: HelpGuideFields, file?: File, onProgress?: (progress: number) => void): Promise<void> {
        if (!file) return updateRow(guide.id, columns(fields));
        await withUpload(file, onProgress, fileColumns => updateRow(guide.id, { ...columns(fields), ...fileColumns }));
        await discard(`${guide.filePath}/${guide.fileName}`);
    },

    async deleteHelpGuide(guide: StoredGuide): Promise<void> {
        await updateRow(guide.id, { is_deleted: true });
        await discard(`${guide.filePath}/${guide.fileName}`);
    },
};
