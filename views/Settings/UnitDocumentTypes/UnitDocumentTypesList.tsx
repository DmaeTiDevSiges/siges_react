import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { UnitDocumentType } from '../../../types';
import { dataService } from '../../../services/dataService';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { IconButton } from '../../../components/ui/IconButton';
import { Input } from '../../../components/ui/Input';
import { Loading } from '../../../components/ui/Loading';
import { Modal } from '../../../components/ui/Modal';
import { SearchInput } from '../../../components/ui/SearchInput';

const ROUTE = 'settings_units_documents_types';

/** Cadastro dos tipos de documento das unidades (lista e formulário). */
export const UnitDocumentTypesList: React.FC = () => {
    const { canView, canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const allowed = canView(ROUTE);
    const { data: types = [], isPending, isError, refetch } = useQuery({
        queryKey: ['unit-document-types'],
        queryFn: () => dataService.getUnitDocumentTypes(),
        enabled: allowed,
    });
    const [search, setSearch] = useState('');
    /** `null` = formulário fechado; `id` vazio = tipo novo. */
    const [editing, setEditing] = useState<{ id: string; description: string } | null>(null);
    const [deleting, setDeleting] = useState<UnitDocumentType | null>(null);
    const [busy, setBusy] = useState(false);

    if (!allowed) {
        return <p className="p-6 text-center text-sm text-slate-500">Sem permissão para ver os tipos de documento.</p>;
    }

    const run = async (action: () => Promise<void>, onDone: () => void) => {
        setBusy(true);
        try {
            await action();
            await queryClient.invalidateQueries({ queryKey: ['unit-document-types'] });
            onDone();
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível gravar o tipo de documento.');
        } finally {
            setBusy(false);
        }
    };

    const save = () => {
        const description = editing?.description.trim();
        if (!editing || !description) {
            toast.error('Informe a descrição.');
            return;
        }
        void run(
            () => editing.id
                ? dataService.updateUnitDocumentType(editing.id, description)
                : dataService.createUnitDocumentType(description),
            () => setEditing(null),
        );
    };

    const filtered = types.filter(type => type.description.toLowerCase().includes(search.trim().toLowerCase()));

    return (
        <div className="p-4 pb-32 space-y-4 md:max-w-3xl md:mx-auto">
            <div className="flex items-center gap-2">
                <SearchInput
                    containerClassName="flex-1"
                    placeholder="Buscar tipo"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onClear={() => setSearch('')}
                />
                {canCreate(ROUTE) && (
                    <button
                        type="button"
                        onClick={() => setEditing({ id: '', description: '' })}
                        className="h-12 px-4 rounded-xl bg-primary text-white text-sm font-bold flex items-center gap-1"
                    >
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
                        Adicionar
                    </button>
                )}
            </div>

            {isError ? (
                <div className="text-center text-sm text-slate-500 space-y-2">
                    <p>Não foi possível carregar os tipos de documento.</p>
                    <button type="button" className="text-primary font-bold" onClick={() => refetch()}>Tentar de novo</button>
                </div>
            ) : isPending ? (
                <Loading />
            ) : filtered.length === 0 ? (
                <p className="text-center text-sm text-slate-500">Nenhum tipo encontrado.</p>
            ) : (
                <ul className="space-y-2">
                    {filtered.map(type => (
                        <li key={type.id} className="flex items-center gap-2 p-4 bg-white dark:bg-card-dark rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                            <span className="flex-1 min-w-0 text-sm font-bold text-slate-800 dark:text-white">{type.description}</span>
                            {canEdit(ROUTE) && (
                                <IconButton icon="edit" size="sm" variant="ghost" ariaLabel="Editar"
                                    onClick={() => setEditing({ id: type.id, description: type.description })} />
                            )}
                            {canDelete(ROUTE) && (
                                <IconButton icon="delete" size="sm" variant="ghost" ariaLabel="Excluir"
                                    onClick={() => setDeleting(type)} />
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <Modal
                isOpen={!!editing}
                onClose={() => setEditing(null)}
                title={editing?.id ? 'Editar tipo' : 'Novo tipo'}
                onConfirm={save}
                confirmLabel="Salvar"
                confirmLoading={busy}
                confirmLoadingLabel="Salvando..."
            >
                <Input
                    label="Descrição"
                    required
                    maxLength={120}
                    value={editing?.description ?? ''}
                    onChange={e => setEditing(current => current && { ...current, description: e.target.value })}
                />
            </Modal>

            <ConfirmDeleteModal
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={() => deleting && void run(() => dataService.deleteUnitDocumentType(deleting.id), () => setDeleting(null))}
                isLoading={busy}
                description={<>Excluir o tipo <strong>{deleting?.description}</strong>? Os documentos que já o usam continuam mostrando o nome.</>}
            />
        </div>
    );
};
