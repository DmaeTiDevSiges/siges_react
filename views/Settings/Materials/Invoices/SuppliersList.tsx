import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import { useBackToClose } from '../../../../hooks/useBackToClose';
import { Button } from '../../../../components/ui/Button';
import { IconButton } from '../../../../components/ui/IconButton';
import { AlertModal } from '../../../../components/ui/AlertModal';
import { Loading } from '../../../../components/ui/Loading';
import { SearchInput } from '../../../../components/ui/SearchInput';
import { ConfirmDeleteModal } from '../../../../components/ui/ConfirmDeleteModal';
import type { Supplier } from '../../../../types';
import { SupplierFormModal } from './SupplierFormModal';
import { filterSuppliers } from './supplierSearch';
import { maskCpfCnpj } from '../../../../utils/masks';

/** `embedded`: dentro das abas do painel de materiais (sem Voltar nem título). */
export const SuppliersList: React.FC<{ onBack?(): void; embedded?: boolean }> = ({ onBack, embedded = false }) => {
    const { canView, canCreate, canEdit, canDelete } = usePermissions();
    const allowed = canView('materials_invoices');
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState<Partial<Supplier> | null>(null);
    const [deleting, setDeleting] = useState<Supplier | null>(null);
    const [blocked, setBlocked] = useState<Supplier | null>(null);
    const [search, setSearch] = useState('');
    useBackToClose(!embedded, () => onBack?.());
    const { data: suppliers = [], isLoading, isError } = useQuery({ queryKey: ['materialSuppliers'], queryFn: () => dataService.getSuppliers(), enabled: allowed });
    const filtered = filterSuppliers(suppliers, search);
    const refresh = () => queryClient.invalidateQueries({ queryKey: ['materialSuppliers'] });

    const requestDelete = async (s: Supplier) => {
        try {
            const total = await dataService.countSupplierInvoices(s.id);
            if (total > 0) setBlocked(s); else setDeleting(s);
        } catch {
            toast.error('Erro ao verificar as NFs do fornecedor');
        }
    };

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

    // A tela tem endereço próprio: confere a permissão também aqui.
    if (!allowed) return <p className="p-6 text-center text-sm text-slate-500">Sem permissão para ver os fornecedores.</p>;

    return (
        <div className="p-4 space-y-3">
            {!embedded && (
                <div className="flex items-center gap-3">
                    <Button size="sm" variant="secondary" onClick={onBack}>Voltar</Button>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Fornecedores</h2>
                </div>
            )}
            <div data-testid="supplier-toolbar" className="flex items-center justify-end gap-2">
                {suppliers.length > 0 && (
                    <SearchInput containerClassName="flex-1 min-w-0" placeholder="Pesquisar fornecedor" value={search} onChange={(e) => setSearch(e.target.value)} onClear={() => setSearch('')} />
                )}
                {canCreate('materials_invoices') && <Button onClick={() => setEditing({})} className="shrink-0">Novo</Button>}
            </div>
            {isLoading && <Loading overlay={!embedded} />}
            {isError && <p className="text-sm text-red-500">Erro ao carregar os fornecedores.</p>}
            {!isLoading && !isError && suppliers.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhum fornecedor cadastrado.</p>}
            {suppliers.length > 0 && filtered.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhum fornecedor encontrado para "{search}".</p>}
            {filtered.map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark">
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{s.name}{!s.isAvailable && ' (inativo)'}</p>
                        <p className="text-xs text-slate-500 truncate">{[maskCpfCnpj(s.document || ''), s.contactName, s.phone].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                        {canEdit('materials_invoices') && <IconButton ariaLabel="Editar fornecedor" icon="edit" size="sm" onClick={() => setEditing(s)} className="text-slate-400 hover:text-blue-500 hover:bg-blue-500/10 rounded-xl border-none" />}
                        {canDelete('materials_invoices') && <IconButton ariaLabel="Excluir fornecedor" icon="delete" size="sm" onClick={() => requestDelete(s)} className="bg-red-600 text-white hover:bg-red-700 rounded-xl border-none" />}
                    </div>
                </div>
            ))}
            {editing && <SupplierFormModal supplier={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
            <AlertModal
                isOpen={!!blocked}
                onClose={() => setBlocked(null)}
                title="Exclusão não permitida"
                icon="block"
                description={`Existem NFs de entrada registradas para ${blocked?.name}. Não é possível excluir o fornecedor.`}
                primaryAction={{ label: 'Entendi', onClick: () => setBlocked(null), variant: 'primary' }}
            />
            <ConfirmDeleteModal isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} title="Excluir fornecedor" description={`Excluir ${deleting?.name}? As notas já registradas são mantidas.`} />
        </div>
    );
};
