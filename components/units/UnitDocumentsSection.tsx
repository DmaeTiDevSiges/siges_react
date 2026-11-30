import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { UnitDocument } from '../../types';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { usePermissions } from '../../contexts/PermissionsContext';
import { dataService } from '../../services/dataService';
import { r2Service } from '../../services/media/r2Service';
import { FileUtils } from '../../utils/FileUtils';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { filterUnitDocuments, formatFileSize, isDocumentExpired } from '../../utils/unitDocuments';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { IconButton } from '../ui/IconButton';
import { Loading } from '../ui/Loading';
import { SearchInput } from '../ui/SearchInput';
import { Select } from '../ui/Select';
import { UnitDocumentFormModal } from './UnitDocumentFormModal';

const ROUTE = 'units_documents';

const Message: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">{children}</div>
);

const download = (doc: UnitDocument) => r2Service.downloadFile(`${doc.filePath}/${doc.fileName}`);

const saveToDevice = async (doc: UnitDocument) => {
    try {
        await FileUtils.downloadFile(await download(doc), doc.originalFileName);
    } catch (error) {
        console.error('[UnitDocuments] Falha ao baixar', error);
        toast.error('Não foi possível baixar o documento.');
    }
};

/** No app nativo e no desktop não há aba do navegador: o arquivo é baixado. */
const canOpenTab = () => !Capacitor.isNativePlatform() && !(window as any).electronAPI?.isElectron;

const openDocument = async (doc: UnitDocument) => {
    // A aba precisa ser aberta no próprio toque: depois do download o navegador bloqueia.
    const tab = canOpenTab() ? window.open('', '_blank') : null;
    try {
        const blob = await download(doc);
        if (!tab) {
            await FileUtils.downloadFile(blob, doc.originalFileName);
            return;
        }
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
        console.error('[UnitDocuments] Falha ao abrir', error);
        tab?.close();
        toast.error('Não foi possível abrir o documento.');
    }
};

/** Conteúdo da aba Documentos da unidade. Só funciona com internet. */
export const UnitDocumentsSection: React.FC<{ unitId: string }> = ({ unitId }) => {
    const { isConnected } = useNetworkStatus();
    const { canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const { data: documents = [], isPending, isError, refetch } = useQuery({
        queryKey: ['unit-documents', unitId],
        queryFn: () => dataService.getUnitDocuments(unitId),
        enabled: isConnected,
    });
    const { data: types = [] } = useQuery({
        queryKey: ['unit-document-types'],
        queryFn: () => dataService.getUnitDocumentTypes(),
        enabled: isConnected,
    });
    const [search, setSearch] = useState('');
    const [typeId, setTypeId] = useState('');
    /** `null` = formulário fechado; sem `document` = inclusão. */
    const [form, setForm] = useState<{ document?: UnitDocument } | null>(null);
    const [deleting, setDeleting] = useState<UnitDocument | null>(null);
    const [busy, setBusy] = useState(false);

    if (!isConnected) return <Message>Os documentos exigem conexão com a internet.</Message>;

    const reload = () => queryClient.invalidateQueries({ queryKey: ['unit-documents', unitId] });

    const remove = async () => {
        if (!deleting) return;
        setBusy(true);
        try {
            await dataService.deleteUnitDocument(deleting.id);
            toast.success('Documento excluído.');
            await reload();
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível excluir o documento.');
        } finally {
            setBusy(false);
            setDeleting(null);
        }
    };

    // O filtro oferece os tipos presentes na lista, inclusive os já excluídos do cadastro.
    const typeOptions = [
        { value: '', label: 'Todos os tipos' },
        ...Array.from(new Map(documents.map(doc => [doc.typeId, doc.typeDescription])))
            .map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    ];
    const filtered = filterUnitDocuments(documents, { typeId, search });
    const today = getBrazilDateInputValue();

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <SearchInput
                    containerClassName="flex-1 min-w-[180px]"
                    placeholder="Buscar por título"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onClear={() => setSearch('')}
                />
                <div className="w-48">
                    <Select aria-label="Filtrar por tipo" placeholder="Todos os tipos" options={typeOptions}
                        value={typeId} onChange={e => setTypeId(e.target.value)} />
                </div>
                {canCreate(ROUTE) && (
                    <button
                        type="button"
                        onClick={() => setForm({})}
                        className="h-12 px-4 rounded-xl bg-primary text-white text-sm font-bold flex items-center gap-1"
                    >
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
                        Adicionar
                    </button>
                )}
            </div>

            {isError ? (
                <Message>
                    <p>Não foi possível carregar os documentos.</p>
                    <button type="button" className="text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
                </Message>
            ) : isPending ? (
                <Loading overlay={false} />
            ) : documents.length === 0 ? (
                <Message>Nenhum documento nesta unidade.</Message>
            ) : filtered.length === 0 ? (
                <Message>Nenhum documento encontrado.</Message>
            ) : (
                <ul className="space-y-2">
                    {filtered.map(doc => (
                        <li key={doc.id} className="flex flex-wrap items-center gap-3 p-4 bg-white dark:bg-card-dark rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                            <span aria-hidden="true" className="material-symbols-outlined text-red-500">picture_as_pdf</span>
                            <div className="flex-1 min-w-[160px] space-y-1">
                                <p className="text-sm font-bold text-slate-800 dark:text-white break-words">{doc.title}</p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {doc.typeDescription} · {formatDateInBrazil(doc.documentDate, 'date')} · {formatFileSize(doc.fileSizeBytes)}
                                </p>
                                {doc.expiresAt && (isDocumentExpired(doc.expiresAt, today) ? (
                                    <span className="inline-block px-2 py-0.5 rounded-md bg-red-500/10 text-[11px] font-bold text-red-600 dark:text-red-400">Vencido</span>
                                ) : (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{`Válido até ${formatDateInBrazil(doc.expiresAt, 'date')}`}</p>
                                ))}
                            </div>
                            <div className="flex items-center gap-1 ml-auto">
                                <IconButton icon="open_in_new" size="sm" variant="ghost" ariaLabel="Abrir" onClick={() => void openDocument(doc)} />
                                <IconButton icon="download" size="sm" variant="ghost" ariaLabel="Baixar" onClick={() => void saveToDevice(doc)} />
                                {canEdit(ROUTE) && (
                                    <IconButton icon="edit" size="sm" variant="ghost" ariaLabel="Editar" onClick={() => setForm({ document: doc })} />
                                )}
                                {canDelete(ROUTE) && (
                                    <IconButton icon="delete" size="sm" variant="ghost" ariaLabel="Excluir" onClick={() => setDeleting(doc)} />
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {form && (
                <UnitDocumentFormModal
                    isOpen
                    unitId={unitId}
                    types={types}
                    document={form.document}
                    onClose={() => setForm(null)}
                    onSaved={() => { setForm(null); void reload(); }}
                />
            )}

            <ConfirmDeleteModal
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={() => void remove()}
                isLoading={busy}
                description={<>Excluir o documento <strong>{deleting?.title}</strong>?</>}
            />
        </div>
    );
};
