import React from 'react';
import { Modal } from '../../../../components/ui/Modal';
import { Button } from '../../../../components/ui/Button';
import { r2PublicUrl } from '../../../../services/media/r2PublicUrl';
import { formatDateInBrazil } from '../../../../utils/formatters';
import type { MaterialInvoice } from '../../../../types';
import { brl, qty, STATUS_LABEL } from './format';

interface Props {
    invoice: MaterialInvoice | null;
    onClose(): void;
    onEdit?: (invoice: MaterialInvoice) => void;
    onCancelInvoice?: (invoice: MaterialInvoice) => void;
}

const fileUrl = (path: string) => {
    const cut = path.lastIndexOf('/');
    return r2PublicUrl(path.slice(0, cut), path.slice(cut + 1));
};

export const MaterialInvoiceDetailsModal: React.FC<Props> = ({ invoice, onClose, onEdit, onCancelInvoice }) => {
    if (!invoice) return null;
    const editable = !invoice.isOpening && invoice.status !== 'cancelled';
    const total = invoice.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    return (
        <Modal isOpen onClose={onClose} title={invoice.isOpening ? 'Saldo inicial' : `NF ${invoice.number}`} cancelLabel="Fechar" maxWidth="lg">
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
                <p>{STATUS_LABEL[invoice.status]} · {formatDateInBrazil(invoice.issuedAt, 'date')} · {invoice.warehouseName}</p>
                {invoice.supplierName && <p>{invoice.supplierName}{invoice.series ? ` · série ${invoice.series}` : ''}</p>}
                {invoice.filePath && <a className="text-primary underline" href={fileUrl(invoice.filePath)} target="_blank" rel="noreferrer">{invoice.fileName || 'Anexo'}</a>}
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {invoice.items.map(i => (
                        <li key={i.id || i.materialId} className="py-2">
                            <p className="font-bold">{i.materialDescription}</p>
                            <p className="text-xs">{qty(i.quantity)} × {brl(i.unitPrice)} = {brl(i.quantity * i.unitPrice)}
                                {invoice.status === 'finalized' && i.balance !== undefined && ` · saldo ${qty(i.balance)}`}</p>
                        </li>
                    ))}
                </ul>
                <p className="font-bold">Total: {brl(total)}</p>
                {editable && (
                    <div className="flex gap-2">
                        {onEdit && <Button size="sm" onClick={() => onEdit(invoice)}>Editar</Button>}
                        {onCancelInvoice && <Button size="sm" variant="secondary" onClick={() => onCancelInvoice(invoice)}>Cancelar nota</Button>}
                    </div>
                )}
            </div>
        </Modal>
    );
};
