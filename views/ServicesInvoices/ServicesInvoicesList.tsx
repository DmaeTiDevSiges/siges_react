import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { Loading } from '../../components/ui/Loading';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../utils/formatters';
import { filterByMonth, monthLabel, shiftMonth } from '../../utils/invoiceReport';
import { InvoiceAttachmentButton } from '../Settings/Materials/Invoices/InvoiceAttachmentButton';
import { brl } from '../Settings/Materials/Invoices/format';
import { SERVICE_INVOICE_STATUS_LABEL, SERVICE_INVOICE_STATUS_STYLE } from './format';
import { ServiceInvoiceForm } from './ServiceInvoiceForm';
import { ServiceInvoiceDetailsModal } from './ServiceInvoiceDetailsModal';
import type { ServiceInvoice } from '../../types';

const MONTH_KEY = 'siges.nfs-servico.month';
const NO_INVOICES: ServiceInvoice[] = [];
const NO_COMPANIES: { id: string; name: string }[] = [];

export const ServicesInvoicesList: React.FC<{ onOpenVisit?: (visitId: string) => void }> = ({ onOpenVisit }) => {
    const { canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState<ServiceInvoice | 'new' | null>(null);
    const [selected, setSelected] = useState<ServiceInvoice | null>(null);
    const [deleting, setDeleting] = useState<ServiceInvoice | null>(null);
    const [removing, setRemoving] = useState(false);
    const [month, setMonth] = useState(() => localStorage.getItem(MONTH_KEY) || getBrazilDateInputValue().slice(0, 7));
    const { data: allInvoices = NO_INVOICES, isLoading, isError } = useQuery({ queryKey: ['servicesInvoices'], queryFn: () => dataService.getServiceInvoices() });
    // Empresas dos contratos em que o usuário é manager ou viewer, mais a dele.
    const { data: companies = NO_COMPANIES } = useQuery({ queryKey: ['materialProviderCompanies'], queryFn: () => dataService.getMaterialProviderCompanies() });
    // Filtra pela empresa prestadora; começa pela empresa do usuário.
    const { currentUser } = useAuth();
    const userCompanyId = String(currentUser?.companyId ?? '');
    const [pickedCompanyId, setCompanyId] = useState<string | null>(null);
    const companyId = pickedCompanyId || userCompanyId;
    // Empresa de outro contrato (manager/viewer): só consulta. O banco grava só na própria empresa.
    const canWrite = companyId === userCompanyId || !!currentUser?.isAdminSuper;
    const invoices = allInvoices.filter(n => n.providerCompanyId === companyId);
    const companyOptions = companies.map(c => ({ value: c.id, label: c.name }));

    if (editing) {
        const initial = editing === 'new' ? undefined : editing;
        return <ServiceInvoiceForm initial={initial} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />;
    }

    const stepMonth = (step: number) => {
        const next = shiftMonth(month, step);
        localStorage.setItem(MONTH_KEY, next);
        setMonth(next);
    };
    const filtered = filterByMonth(invoices, month);
    const total = filtered.filter(n => n.status === 'finalized').reduce((sum, n) => sum + n.amount, 0);

    const confirmDelete = async () => {
        if (!deleting) return;
        try {
            setRemoving(true);
            await dataService.cancelServiceInvoice(deleting.id);
            toast.success('NF excluída.');
            queryClient.invalidateQueries({ queryKey: ['servicesInvoices'] });
            setDeleting(null);
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao excluir a NF');
        } finally {
            setRemoving(false);
        }
    };

    return (
        <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="w-full sm:w-[28rem]">
                    <Select label="Empresa" value={companyId} onChange={(e) => setCompanyId(String(e.target.value || '') || null)}
                        options={companyOptions} placeholder="Selecione a empresa..." />
                </div>
                <div className="flex flex-wrap items-end gap-2 ml-auto">
                    <div>
                        <p className="ml-1 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">Mês de emissão</p>
                        <div className="mt-1.5 flex items-center h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                            <button type="button" aria-label="Mês anterior" onClick={() => stepMonth(-1)} className="flex h-full w-10 items-center justify-center text-slate-500 hover:text-primary">
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
                            </button>
                            <span className="min-w-[8.5rem] text-center text-sm font-bold text-slate-900 dark:text-white">{monthLabel(month)}</span>
                            <button type="button" aria-label="Próximo mês" onClick={() => stepMonth(1)} className="flex h-full w-10 items-center justify-center text-slate-500 hover:text-primary">
                                <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                            </button>
                        </div>
                    </div>
                    {canWrite && canCreate('services_invoices') && <Button size="sm" className="h-10" onClick={() => setEditing('new')}>Nova NF</Button>}
                </div>
            </div>
            {filtered.length > 0 && (
                <p className="text-right text-sm font-bold text-slate-700 dark:text-slate-200">
                    {filtered.length} {filtered.length === 1 ? 'NF' : 'NFs'} · finalizadas <span className="text-primary">{brl(total)}</span>
                </p>
            )}
            {isLoading && <Loading />}
            {isError && <p className="text-sm text-red-500">Erro ao carregar as NFs de serviço.</p>}
            {!isLoading && !isError && invoices.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhuma NF de serviço registrada.</p>}
            {!isLoading && !isError && invoices.length > 0 && filtered.length === 0 && <p className="text-center py-8 text-sm text-slate-400">Nenhuma NF emitida no mês.</p>}
            {filtered.map(n => (
                <div key={n.id} className="flex items-center gap-3 rounded-xl p-3 border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark">
                    <button type="button" onClick={() => setSelected(n)} className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left">
                        <span className="block min-w-0">
                            <span className="block text-sm font-bold text-slate-900 dark:text-white">NF {n.number} · {n.supplierName}</span>
                            <span className="block text-xs text-slate-500 truncate">{formatDateInBrazil(n.issuedAt, 'date')} · {n.description}</span>
                            <span className="block text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                Valor {brl(n.amount)} · Abatido {brl(n.used)} · <span className="text-primary">Saldo {brl(n.balance)}</span>
                            </span>
                        </span>
                        <StatusBadge size="sm" status={SERVICE_INVOICE_STATUS_STYLE[n.status]} label={SERVICE_INVOICE_STATUS_LABEL[n.status]} className="shrink-0" />
                    </button>
                    {n.filePath && <InvoiceAttachmentButton iconOnly filePath={n.filePath} invoiceNumber={n.number} />}
                </div>
            ))}
            <ServiceInvoiceDetailsModal
                invoice={selected}
                onClose={() => setSelected(null)}
                onOpenVisit={onOpenVisit}
                onEdit={canWrite && canEdit('services_invoices') ? (n) => { setSelected(null); setEditing(n); } : undefined}
                onDelete={canWrite && canDelete('services_invoices') ? (n) => { setSelected(null); setDeleting(n); } : undefined}
            />
            <ConfirmDeleteModal isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={confirmDelete} isLoading={removing}
                title={`Excluir a NF ${deleting?.number || ''}?`} confirmText="Excluir" cancelText="Voltar"
                description="A NF sai da lista e o número fica livre para um novo cadastro." />
        </div>
    );
};
