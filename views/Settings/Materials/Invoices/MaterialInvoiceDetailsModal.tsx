import React from 'react';
import { Modal } from '../../../../components/ui/Modal';
import { Button } from '../../../../components/ui/Button';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { InvoiceAttachmentButton } from './InvoiceAttachmentButton';
import { invoiceUsage } from '../../../../utils/invoiceUsage';
import { formatDateInBrazil } from '../../../../utils/formatters';
import type { MaterialInvoice } from '../../../../types';
import { brl, qty, STATUS_LABEL, STATUS_STYLE } from './format';

interface Props {
    invoice: MaterialInvoice | null;
    onClose(): void;
    onEdit?: (invoice: MaterialInvoice) => void;
    onFinalize?: (invoice: MaterialInvoice) => void;
    onCancelInvoice?: (invoice: MaterialInvoice) => void;
    onDeleteInvoice?: (invoice: MaterialInvoice) => void;
    onOpenMaterial?: (materialId: string) => void;
    onAttachFile?: (invoice: MaterialInvoice, file: File) => void;
}

const Field: React.FC<{ label: string; value: string }> = ({ label, value }) => (
    <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase text-slate-400 dark:text-slate-500">{label}</p>
        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{value}</p>
    </div>
);

export const MaterialInvoiceDetailsModal: React.FC<Props> = ({ invoice, onClose, onEdit, onFinalize, onCancelInvoice, onDeleteInvoice, onAttachFile, onOpenMaterial }) => {
    if (!invoice) return null;
    // Nota finalizada não se edita (migration 20261230); só a exclusão pela função das migrations 20261236/20261239.
    const editable = !invoice.isOpening && invoice.status === 'draft';
    const total = invoice.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    const usage = invoiceUsage(invoice.status, invoice.items);
    const canAttach = !!onAttachFile && invoice.status === 'finalized' && !invoice.isOpening && !invoice.filePath;
    const series = /[0-9a-z]/i.test(invoice.series) ? invoice.series : '';

    return (
        <Modal isOpen onClose={onClose} title={invoice.isOpening ? 'Saldo inicial' : `NF ${invoice.number}`} cancelLabel="Fechar" maxWidth="lg" hideCancelButton>
            <div className="space-y-4">
                <header data-testid="invoice-header" className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-base font-bold text-slate-900 dark:text-white">{invoice.supplierName || 'Sem fornecedor'}</p>
                        <StatusBadge size="sm" status={STATUS_STYLE[invoice.status]} label={STATUS_LABEL[invoice.status]} className="shrink-0" />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <Field label="Emissão" value={formatDateInBrazil(invoice.issuedAt, 'date')} />
                        <Field label="Almoxarifado" value={invoice.warehouseName} />
                        {series && <Field label="Série" value={series} />}
                    </div>
                    {(usage || invoice.filePath || canAttach) && (
                        <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-bold text-primary">{usage?.label}</p>
                            {invoice.filePath && <InvoiceAttachmentButton filePath={invoice.filePath} invoiceNumber={invoice.number} />}
                            {canAttach && (
                                <label className="flex items-center gap-2 px-3 py-1.5 text-xs font-black uppercase tracking-tight rounded-[8px] bg-red-500/10 border border-red-500/30 text-red-500 hover:bg-red-500/20 cursor-pointer">
                                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">upload_file</span>
                                    Anexar PDF
                                    <input type="file" accept="application/pdf" aria-label="Anexar PDF" className="sr-only"
                                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onAttachFile!(invoice, f); }} />
                                </label>
                            )}
                        </div>
                    )}
                </header>

                <section className="space-y-2 max-h-[45vh] overflow-y-auto" aria-label="Materiais da nota">
                    <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Materiais ({invoice.items.length})</h3>
                    {invoice.items.map(i => (
                        <div key={i.id || i.materialId} data-testid="invoice-item"
                            {...(onOpenMaterial && {
                                role: 'button', tabIndex: 0, 'aria-label': `Abrir ${i.materialDescription}`,
                                onClick: () => onOpenMaterial(i.materialId),
                                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenMaterial(i.materialId); } },
                            })}
                            className={`${onOpenMaterial ? 'cursor-pointer hover:border-primary ' : ''}flex items-center justify-between gap-3 rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark`}>
                            <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-white">{i.materialDescription}</p>
                                {i.isAdjusted && <p className="text-[11px] font-bold uppercase text-amber-600">Ajustado</p>}
                                <p className="text-xs text-slate-500">
                                    {qty(i.quantity)}{i.unit && ` ${i.unit}`} × {brl(i.unitPrice)}
                                    {invoice.status === 'finalized' && i.balance !== undefined && ` · saldo ${qty(i.balance)}${i.unit ? ` ${i.unit}` : ''}`}
                                </p>
                            </div>
                            <p className="shrink-0 text-sm font-black text-primary tabular-nums">{brl(i.quantity * i.unitPrice)}</p>
                        </div>
                    ))}
                </section>

                <footer data-testid="invoice-footer" className="flex flex-wrap items-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {editable && onFinalize && <Button size="sm" onClick={() => onFinalize(invoice)}>Dar entrada</Button>}
                    {editable && onEdit && <Button size="sm" variant={onFinalize ? 'secondary' : 'primary'} onClick={() => onEdit(invoice)}>Editar</Button>}
                    {editable && onCancelInvoice && <Button size="sm" variant="secondary" onClick={() => onCancelInvoice(invoice)}>Cancelar nota</Button>}
                    {invoice.status === 'finalized' && !invoice.isOpening && onDeleteInvoice && <Button size="sm" variant="danger" onClick={() => onDeleteInvoice(invoice)}>Excluir NF</Button>}
                    <div className="ml-auto text-right">
                        <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Total da NF</p>
                        <p className="text-xl font-black text-primary tabular-nums">{brl(total)}</p>
                    </div>
                </footer>
            </div>
        </Modal>
    );
};
