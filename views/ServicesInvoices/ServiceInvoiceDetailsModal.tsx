import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Loading } from '../../components/ui/Loading';
import { dataService } from '../../services/dataService';
import { formatDateInBrazil } from '../../utils/formatters';
import { InvoiceAttachmentButton } from '../Settings/Materials/Invoices/InvoiceAttachmentButton';
import { brl, qty } from '../Settings/Materials/Invoices/format';
import { SERVICE_INVOICE_STATUS_LABEL, SERVICE_INVOICE_STATUS_STYLE } from './format';
import type { ServiceInvoice } from '../../types';

interface Props {
    invoice: ServiceInvoice | null;
    onClose(): void;
    onEdit?: (invoice: ServiceInvoice) => void;
    onDelete?: (invoice: ServiceInvoice) => void;
    onOpenVisit?: (visitId: string) => void;
}

const Value: React.FC<{ label: string; value: number }> = ({ label, value }) => (
    <div>
        <p className="text-[11px] font-bold uppercase text-slate-400">{label}</p>
        <p className="text-sm font-black text-slate-900 dark:text-white tabular-nums">{brl(value)}</p>
    </div>
);

export const ServiceInvoiceDetailsModal: React.FC<Props> = ({ invoice, onClose, onEdit, onDelete, onOpenVisit }) => {
    const { data: uses = [], isLoading, isError } = useQuery({
        queryKey: ['servicesInvoices', 'uses', invoice?.id],
        queryFn: () => dataService.getServiceInvoiceUses(invoice!.id),
        enabled: !!invoice && invoice.status === 'finalized',
    });
    if (!invoice) return null;
    const isDraft = invoice.status === 'draft';
    // O banco recusa excluir NF usada (migration 20261256).
    const canDelete = invoice.used === 0;

    return (
        <Modal isOpen onClose={onClose} title={`NF ${invoice.number}`} maxWidth="lg" hideCancelButton>
            <div className="space-y-4">
                <header className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-base font-bold text-slate-900 dark:text-white">{invoice.supplierName}</p>
                            <p className="text-xs text-slate-500">{formatDateInBrazil(invoice.issuedAt, 'date')} · {invoice.description}</p>
                        </div>
                        <StatusBadge size="sm" status={SERVICE_INVOICE_STATUS_STYLE[invoice.status]} label={SERVICE_INVOICE_STATUS_LABEL[invoice.status]} className="shrink-0" />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        <Value label="Valor" value={invoice.amount} />
                        <Value label="Abatido" value={invoice.used} />
                        <Value label="Saldo" value={invoice.balance} />
                    </div>
                    {invoice.filePath && <InvoiceAttachmentButton filePath={invoice.filePath} invoiceNumber={invoice.number} />}
                </header>

                {invoice.status === 'finalized' && (
                    <section className="space-y-2 max-h-[45vh] overflow-y-auto" aria-label="Serviços que abatem da NF">
                        <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Usada em ({uses.length})</h3>
                        {isLoading && <Loading size="xs" />}
                        {isError && <p className="text-sm text-red-500">Erro ao carregar onde a NF foi usada.</p>}
                        {!isLoading && !isError && uses.length === 0 && <p className="text-sm text-slate-400">Ainda não associada a nenhum serviço.</p>}
                        {uses.map(u => (
                            <div key={u.ovsId} data-testid="service-invoice-use" className="flex items-center justify-between gap-3 rounded-xl p-3 border border-slate-100 dark:border-slate-800">
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white">{u.serviceDescription}</p>
                                    <p className="text-xs text-slate-500">
                                        {onOpenVisit && u.visitId ? (
                                            <button type="button" onClick={() => onOpenVisit(u.visitId)} title="Abrir a visita" className="font-bold text-primary underline underline-offset-2">
                                                Visita {u.visitMask || u.visitId}
                                            </button>
                                        ) : <>Visita {u.visitMask || u.visitId}</>} · {qty(u.quantity)} × {brl(u.unitPrice)}
                                    </p>
                                </div>
                                <p className="shrink-0 text-sm font-black text-primary tabular-nums">{brl(u.amount)}</p>
                            </div>
                        ))}
                    </section>
                )}

                <footer className="flex flex-wrap gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {isDraft && onEdit && <Button size="sm" onClick={() => onEdit(invoice)}>Editar</Button>}
                    {canDelete && onDelete && <Button size="sm" variant="danger" onClick={() => onDelete(invoice)}>Excluir NF</Button>}
                    <Button size="sm" variant="secondary" className="ml-auto" onClick={onClose}>Fechar</Button>
                </footer>
            </div>
        </Modal>
    );
};
