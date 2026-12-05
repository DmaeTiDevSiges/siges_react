import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import { useBackToClose } from '../../../../hooks/useBackToClose';
import { Button } from '../../../../components/ui/Button';
import { Loading } from '../../../../components/ui/Loading';
import { Modal } from '../../../../components/ui/Modal';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { formatDateInBrazil } from '../../../../utils/formatters';
import type { MaterialInvoice } from '../../../../types';
import { MaterialInvoiceForm } from './MaterialInvoiceForm';
import { MaterialInvoiceDetailsModal } from './MaterialInvoiceDetailsModal';
import { InvoiceAttachmentButton } from './InvoiceAttachmentButton';
import { invoiceUsage } from '../../../../utils/invoiceUsage';
import { brl, STATUS_LABEL, STATUS_STYLE } from './format';

export const MaterialInvoicesList: React.FC<{ onBack?(): void; embedded?: boolean }> = ({ onBack, embedded = false }) => {
    const { canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState<MaterialInvoice | 'new' | null>(null);
    const [selected, setSelected] = useState<MaterialInvoice | null>(null);
    const [cancelling, setCancelling] = useState<MaterialInvoice | null>(null);
    useBackToClose(!embedded || !!editing, () => (editing ? setEditing(null) : onBack?.()));
    const { data: invoices = [], isLoading, isError } = useQuery({ queryKey: ['materialInvoices'], queryFn: () => dataService.getMaterialInvoices() });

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

    return (
        <div className="p-4 space-y-3">
            <div className={`flex items-center gap-2 ${embedded ? 'justify-end' : 'justify-between'}`}>
                {!embedded && <Button size="sm" variant="secondary" onClick={onBack}>Voltar</Button>}
                {!embedded && <h2 className="text-lg font-black text-slate-900 dark:text-white">Notas de entrada</h2>}
                {canCreate('materials_invoices') ? <Button size="sm" onClick={() => setEditing('new')}>Nova nota</Button> : <span />}
            </div>
            {isLoading && <Loading overlay={!embedded} />}
            {isError && <p className="text-sm text-red-500">Erro ao carregar as notas.</p>}
            {!isLoading && !isError && invoices.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhuma nota registrada.</p>}
            {invoices.map(n => (
                <div key={n.id} className="flex items-center gap-3 rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark">
                <button type="button" onClick={() => setSelected(n)} className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left">
                    <span className="block min-w-0">
                        <span className="block text-sm font-bold text-slate-900 dark:text-white">{n.isOpening ? 'Saldo inicial' : `NF ${n.number} · ${n.supplierName}`}</span>
                        <span className="block text-xs text-slate-500">
                            {formatDateInBrazil(n.issuedAt, 'date')} · {n.warehouseName} · {brl(n.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0))}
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
                onCancelInvoice={canDelete('materials_invoices') ? (n) => { setSelected(null); setCancelling(n); } : undefined}
            />
            <Modal isOpen={!!cancelling} onClose={() => setCancelling(null)} onConfirm={confirmCancel} title="Cancelar rascunho?"
                message="O rascunho é descartado. Ele ainda não deu entrada no estoque." confirmLabel="Cancelar nota" cancelLabel="Voltar" type="warning" />
        </div>
    );
};
