import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import { useOptionalAuth } from '../../../../contexts/AuthContext';
import { Textarea } from '../../../../components/ui/Textarea';
import { useBackToClose } from '../../../../hooks/useBackToClose';
import { Button } from '../../../../components/ui/Button';
import { Loading } from '../../../../components/ui/Loading';
import { Modal } from '../../../../components/ui/Modal';
import { ConfirmDeleteModal } from '../../../../components/ui/ConfirmDeleteModal';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../../../utils/formatters';
import type { Material, MaterialInvoice } from '../../../../types';
import { MaterialInvoiceForm } from './MaterialInvoiceForm';
import { MaterialInvoiceDetailsModal } from './MaterialInvoiceDetailsModal';
import { InvoiceAttachmentButton } from './InvoiceAttachmentButton';
import { clearInvoiceReturn, invoiceToReopen, rememberInvoice } from '../../../../utils/invoiceReturn';
import { invoiceUsage } from '../../../../utils/invoiceUsage';
import { entryTotal, filterByMonth, invoiceValue, monthLabel, shiftMonth } from '../../../../utils/invoiceReport';
import { MaterialInvoicesPDFButton } from '../../../../components/reports/MaterialInvoicesPDFButton';
import { brl, STATUS_LABEL, STATUS_STYLE } from './format';

const NO_INVOICES: MaterialInvoice[] = [];
const MONTH_KEY = 'siges.nfs.month';

export const MaterialInvoicesList: React.FC<{ onBack?(): void; embedded?: boolean; onSelectMaterial?(material: Material): void }> = ({ onBack, embedded = false, onSelectMaterial }) => {
    const { canCreate, canEdit, canDelete, canView } = usePermissions();
    const queryClient = useQueryClient();
    const currentUser = useOptionalAuth()?.currentUser;
    const [deleting, setDeleting] = useState<MaterialInvoice | null>(null);
    const [justification, setJustification] = useState('');
    const [removing, setRemoving] = useState(false);
    const [editing, setEditing] = useState<MaterialInvoice | 'new' | null>(null);
    const [selected, setSelected] = useState<MaterialInvoice | null>(null);
    const [cancelling, setCancelling] = useState<MaterialInvoice | null>(null);
    const [finalizing, setFinalizing] = useState<MaterialInvoice | null>(null);
    // Abre no último mês escolhido neste aparelho; sem registro, no atual.
    const [month, setMonth] = useState(() => localStorage.getItem(MONTH_KEY) || getBrazilDateInputValue().slice(0, 7));
    useBackToClose(!embedded || !!editing, () => (editing ? setEditing(null) : onBack?.()));
    const { data: allInvoices = NO_INVOICES, isLoading, isError } = useQuery({ queryKey: ['materialInvoices'], queryFn: () => dataService.getMaterialInvoices() });

    // Saldo inicial vale no estoque, mas não é uma NF de entrada.
    const invoices = allInvoices.filter(n => !n.isOpening);
    // Voltando do material: reabre a nota de onde ele foi aberto.
    useEffect(() => {
        const id = invoiceToReopen();
        if (!id || allInvoices.length === 0) return;
        clearInvoiceReturn();
        setSelected(allInvoices.find(n => n.id === id) ?? null);
    }, [allInvoices]);

    const stepMonth = (step: number) => {
        const next = shiftMonth(month, step);
        localStorage.setItem(MONTH_KEY, next);
        setMonth(next);
    };

    const filtered = filterByMonth(invoices, month);

    const isSuper = !!currentUser?.isAdminSuper;
    // Super admin exclui com consumo ainda não aprovado; os demais, quem acessa a página, só nota sem uso (migration 20261240).
    const mayDelete = (n: MaterialInvoice) => isSuper || (canView('materials_invoices')
        && invoiceUsage(n.status, n.items)?.state === 'unused' && !n.items.some(i => i.isAdjusted));

    if (editing) {
        const initial = editing === 'new' ? undefined : editing;
        return <MaterialInvoiceForm invoiceId={initial?.id} initial={initial} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />;
    }

    const confirmCancel = async () => {
        if (!cancelling) return;
        try {
            await dataService.cancelMaterialInvoice(cancelling.id);
            toast.success('Nota cancelada.');
            queryClient.invalidateQueries({ queryKey: ['materialInvoices'] });
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao cancelar a nota');
        } finally {
            setCancelling(null);
        }
    };

    // Só dá entrada com o PDF da nota (migration 20261241).
    const askFinalize = (n: MaterialInvoice) => {
        if (!n.filePath?.toLowerCase().endsWith('.pdf')) { toast.error('Anexe o PDF da NF para dar entrada (botão Editar).'); return; }
        setSelected(null);
        setFinalizing(n);
    };

    const confirmFinalize = async () => {
        if (!finalizing) return;
        const { id } = finalizing;
        setFinalizing(null);
        try {
            await dataService.finalizeMaterialInvoice(id);
            toast.success('Entrada no estoque realizada!');
            queryClient.invalidateQueries({ queryKey: ['materialInvoices'] });
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao dar entrada na nota');
        }
    };

    const attachFile = async (n: MaterialInvoice, file: File) => {
        if (!file.name.toLowerCase().endsWith('.pdf')) { toast.error('Escolha um arquivo PDF.'); return; }
        try {
            const filePath = await dataService.attachInvoiceFile(n.id, file);
            toast.success('PDF anexado.');
            setSelected(current => (current?.id === n.id ? { ...current, filePath, fileName: file.name } : current));
            queryClient.invalidateQueries({ queryKey: ['materialInvoices'] });
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao anexar o PDF');
        }
    };

    const openMaterial = async (materialId: string) => {
        try {
            const material = await dataService.getMaterialById(materialId);
            if (!material) { toast.error('Material não encontrado.'); return; }
            rememberInvoice(selected?.id ?? null);
            onSelectMaterial?.(material);
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao abrir o material');
        }
    };

    const confirmDelete = async () => {
        if (!deleting) return;
        if (!justification.trim()) { toast.error('Informe a justificativa.'); return; }
        try {
            setRemoving(true);
            await dataService.deleteFinalizedInvoice(deleting.id, justification.trim());
            toast.success('Nota excluída.');
            // Saldos, preços e valores das visitas mudam junto.
            queryClient.invalidateQueries();
            setDeleting(null);
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao excluir a nota');
        } finally {
            setRemoving(false);
        }
    };

    return (
        <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="flex items-end gap-2">
                    {!embedded && <Button size="sm" variant="secondary" onClick={onBack}>Voltar</Button>}
                    <div>
                        <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Mês de emissão</p>
                        <div className="mt-1 flex items-center h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                            <button type="button" aria-label="Mês anterior" onClick={() => stepMonth(-1)} className="flex h-full w-10 items-center justify-center text-slate-500 hover:text-primary">
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                            </button>
                            <span data-testid="invoices-month" className="min-w-[8.5rem] text-center text-sm font-bold text-slate-900 dark:text-white">{monthLabel(month)}</span>
                            <button type="button" aria-label="Próximo mês" onClick={() => stepMonth(1)} className="flex h-full w-10 items-center justify-center text-slate-500 hover:text-primary">
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                            </button>
                        </div>
                    </div>
                </div>
                {!embedded && <h2 className="text-lg font-black text-slate-900 dark:text-white">NFs de entrada</h2>}
                {canCreate('materials_invoices') ? <Button size="sm" onClick={() => setEditing('new')}>Nova NF</Button> : <span />}
            </div>
            {invoices.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-3">
                    <div className="flex items-center gap-3">
                        <p data-testid="invoices-summary" className="text-sm font-bold text-slate-700 dark:text-slate-200">
                            {filtered.length} {filtered.length === 1 ? 'NF' : 'NFs'} · <span className="text-primary">{brl(entryTotal(filtered))}</span>
                        </p>
                        <MaterialInvoicesPDFButton invoices={filtered} month={month} />
                    </div>
                </div>
            )}
            {!isLoading && !isError && invoices.length > 0 && filtered.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhuma NF emitida no mês.</p>}
            {isLoading && <Loading overlay={!embedded} />}
            {isError && <p className="text-sm text-red-500">Erro ao carregar as notas.</p>}
            {!isLoading && !isError && invoices.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhuma nota registrada.</p>}
            {filtered.map(n => (
                <div key={n.id} className="flex items-center gap-3 rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark">
                <button type="button" onClick={() => setSelected(n)} className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left">
                    <span className="block min-w-0">
                        <span className="block text-sm font-bold text-slate-900 dark:text-white">NF {n.number} · {n.supplierName}</span>
                        <span className="block text-xs text-slate-500">
                            {formatDateInBrazil(n.issuedAt, 'date')} · {n.warehouseName} · {brl(invoiceValue(n))}
                        </span>
                        {invoiceUsage(n.status, n.items) && <span className="block text-xs font-bold text-primary">{invoiceUsage(n.status, n.items)?.label}</span>}
                    </span>
                    <StatusBadge size="sm" status={STATUS_STYLE[n.status]} label={STATUS_LABEL[n.status]} className="shrink-0" />
                </button>
                {n.filePath && <InvoiceAttachmentButton iconOnly filePath={n.filePath} invoiceNumber={n.number} />}
                </div>
            ))}
            <MaterialInvoiceDetailsModal
                invoice={selected}
                onClose={() => setSelected(null)}
                onEdit={canEdit('materials_invoices') ? (n) => { setSelected(null); setEditing(n); } : undefined}
                onFinalize={canEdit('materials_invoices') ? askFinalize : undefined}
                onCancelInvoice={canDelete('materials_invoices') ? (n) => { setSelected(null); setCancelling(n); } : undefined}
                onOpenMaterial={onSelectMaterial ? openMaterial : undefined}
                onAttachFile={canCreate('materials_invoices') || canEdit('materials_invoices') ? attachFile : undefined}
                onDeleteInvoice={selected && mayDelete(selected) ? (n) => { setSelected(null); setJustification(''); setDeleting(n); } : undefined}
            />
            <ConfirmDeleteModal isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={confirmDelete} isLoading={removing}
                title={`Excluir a NF ${deleting?.number || ''}?`} confirmText="Excluir definitivamente" cancelText="Voltar"
                description={<div className="space-y-3">
                    <p>
                        {isSuper
                            ? 'Não há como desfazer. O material continua nos ativos das visitas e passa a usar o saldo de outra nota, ou fica pendente. A exclusão é recusada se houver consumo em visita com custos aprovados ou arquivada, ou ajuste de estoque ligado à nota.'
                            : 'Não há como desfazer. A entrada sai do estoque. A exclusão só é aceita se nada dela foi usado.'}
                    </p>
                    <div className="text-left"><Textarea label="Justificativa *" value={justification} onChange={(e) => setJustification(e.target.value)} /></div>
                </div>} />
            <Modal isOpen={!!finalizing} onClose={() => setFinalizing(null)} onConfirm={confirmFinalize} title="Dar entrada no estoque?"
                message={`${finalizing?.items.length} ${finalizing?.items.length === 1 ? 'item' : 'itens'}, ${brl(finalizing ? invoiceValue(finalizing) : 0)}. O saldo do almoxarifado será atualizado. Depois de finalizada, a nota não poderá ser editada nem cancelada.`} confirmLabel="Dar entrada" cancelLabel="Voltar" />
            <Modal isOpen={!!cancelling} onClose={() => setCancelling(null)} onConfirm={confirmCancel} title="Cancelar rascunho?"
                message="O rascunho é descartado. Ele ainda não deu entrada no estoque." confirmLabel="Cancelar nota" cancelLabel="Voltar" type="warning" />
        </div>
    );
};
