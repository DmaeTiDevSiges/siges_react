import type { UnitDocument, UnitDocumentFields, UnitDocumentType } from '../../types';
import { supabase } from '../core/supabase';
import { r2Service } from '../media/r2Service';

/**
 * Documentos (PDF) das unidades. O arquivo fica no R2 e é imutável; a exclusão
 * é só lógica. Quem pode gravar é decidido no banco (RLS).
 * Plano: docs/PLANO_DOCUMENTOS_UNIDADES.md
 */

const TYPES = 'cfg_units_documents_types';
const DOCUMENTS = 'units_documents';

const columns = (fields: UnitDocumentFields) => ({
    type_id: Number(fields.typeId),
    title: fields.title.trim(),
    document_date: fields.documentDate,
    expires_at: fields.expiresAt || null,
});

/** UPDATE barrado pela RLS volta sem erro e sem linhas: precisa virar erro. */
const updateRow = async (table: string, id: string, values: Record<string, unknown>): Promise<void> => {
    const { data, error } = await supabase.from(table).update(values).eq('id', id).select('id');
    if (error) throw typeError(error);
    if (!data?.length) throw new Error('Nada foi alterado: sem permissão ou registro inexistente.');
};

const typeError = (error: { code?: string }) =>
    error.code === '23505' ? new Error('Já existe um tipo com essa descrição.') : error;

export const unitDocumentsService = {
    async getUnitDocumentTypes(): Promise<UnitDocumentType[]> {
        const { data, error } = await supabase.from(TYPES).select('id, description, is_deleted')
            .eq('is_deleted', false).order('description');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({ id: String(row.id), description: row.description, isDeleted: row.is_deleted }));
    },

    async createUnitDocumentType(description: string): Promise<void> {
        const { error } = await supabase.from(TYPES).insert({ description: description.trim() });
        if (error) throw typeError(error);
    },

    async updateUnitDocumentType(id: string, description: string): Promise<void> {
        await updateRow(TYPES, id, { description: description.trim() });
    },

    async deleteUnitDocumentType(id: string): Promise<void> {
        await updateRow(TYPES, id, { is_deleted: true });
    },

    async getUnitDocuments(unitId: string): Promise<UnitDocument[]> {
        // Sem !inner: documento de tipo excluído continua na lista, com o nome.
        const { data, error } = await supabase.from(DOCUMENTS)
            .select('*, cfg_units_documents_types(description)')
            .eq('unit_id', unitId)
            .eq('is_deleted', false)
            .order('document_date', { ascending: false })
            .order('id', { ascending: false });
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: String(row.id),
            unitId: String(row.unit_id),
            typeId: String(row.type_id),
            typeDescription: row.cfg_units_documents_types?.description ?? '',
            title: row.title,
            documentDate: row.document_date,
            expiresAt: row.expires_at ?? undefined,
            filePath: row.file_path,
            fileName: row.file_name,
            originalFileName: row.original_file_name,
            fileSizeBytes: Number(row.file_size_bytes),
            createdAt: row.created_at,
        }));
    },

    /**
     * Envia o PDF e grava o registro. Se a gravação falhar, o arquivo fica no
     * armazenamento: documentos de unidade não podem ser apagados.
     */
    async uploadUnitDocument(
        unitId: string, fields: UnitDocumentFields, file: File, onProgress?: (progress: number) => void,
    ): Promise<void> {
        const { data: unit, error: unitError } = await supabase.from('units').select('company_id').eq('id', unitId).single();
        if (unitError) throw unitError;
        if (!unit?.company_id) throw new Error('Unidade sem empresa cadastrada.');

        const folder = `companies/${unit.company_id}/units/${unitId}/documents`;
        const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}.pdf`;
        await r2Service.uploadFile(file, `${folder}/${fileName}`, onProgress);

        const { error } = await supabase.from(DOCUMENTS).insert({
            unit_id: Number(unitId),
            ...columns(fields),
            file_path: folder,
            file_name: fileName,
            original_file_name: file.name,
            file_size_bytes: file.size,
        });
        if (error) throw error;
    },

    async updateUnitDocument(id: string, fields: UnitDocumentFields): Promise<void> {
        await updateRow(DOCUMENTS, id, columns(fields));
    },

    async deleteUnitDocument(id: string): Promise<void> {
        await updateRow(DOCUMENTS, id, { is_deleted: true });
    },
};
