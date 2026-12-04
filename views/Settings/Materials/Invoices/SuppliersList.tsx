import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import { useBackToClose } from '../../../../hooks/useBackToClose';
import { Button } from '../../../../components/ui/Button';
import { Loading } from '../../../../components/ui/Loading';
import { ConfirmDeleteModal } from '../../../../components/ui/ConfirmDeleteModal';
import type { Supplier } from '../../../../types';
import { SupplierFormModal } from './SupplierFormModal';

export const SuppliersList: React.FC<{ onBack(): void }> = ({ onBack }) => {
    const { canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState<Partial<Supplier> | null>(null);
    const [deleting, setDeleting] = useState<Supplier | null>(null);
    useBackToClose(true, onBack);
    const { data: suppliers = [], isLoading, isError } = useQuery({ queryKey: ['materialSuppliers'], queryFn: () => dataService.getSuppliers() });
    const refresh = () => queryClient.invalidateQueries({ queryKey: ['materialSuppliers'] });

    const remove = async () => {
        if (!deleting) return;
        try {
            await dataService.deleteSupplier(deleting.id);
            refresh();
        } catch {
            toast.error('Erro ao excluir o fornecedor');
        } finally {
            setDeleting(null);
        }
    };

    return (
        <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <Button size="sm" variant="secondary" onClick={onBack}>Voltar</Button>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">Fornecedores</h2>
                {canCreate('materials_invoices') ? <Button size="sm" onClick={() => setEditing({})}>Novo</Button> : <span />}
            </div>
            {isLoading && <Loading />}
            {isError && <p className="text-sm text-red-500">Erro ao carregar os fornecedores.</p>}
            {!isLoading && !isError && suppliers.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhum fornecedor cadastrado.</p>}
            {suppliers.map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark">
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{s.name}{!s.isAvailable && ' (inativo)'}</p>
                        <p className="text-xs text-slate-500 truncate">{[s.document, s.contactName, s.phone].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                        {canEdit('materials_invoices') && <Button size="xs" variant="secondary" onClick={() => setEditing(s)}>Editar</Button>}
                        {canDelete('materials_invoices') && <Button size="xs" variant="ghost" onClick={() => setDeleting(s)}>Excluir</Button>}
                    </div>
                </div>
            ))}
            {editing && <SupplierFormModal supplier={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
            <ConfirmDeleteModal isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} title="Excluir fornecedor" description={`Excluir ${deleting?.name}? As notas já registradas são mantidas.`} />
        </div>
    );
};
