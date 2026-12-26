/**
 * NF de serviço de um serviço da visita (no lugar das antigas observações).
 * Escolhe-se só a NF: o abatido é quantidade × valor unitário do próprio serviço,
 * sem o A/D, e acompanha as mudanças. O banco confere saldo e permissões (20261256).
 */
import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../services/dataService';
import { Select } from '../../ui/Select';
import { ConfirmDeleteModal } from '../../ui/ConfirmDeleteModal';
import { availableBalance, serviceInvoiceAmount } from '../../../utils/serviceInvoices';
import { appLabelClass, brl } from './CostFields';
import type { OrderVisitService, ServiceInvoice, ServiceInvoiceLink } from '../../../types';

interface Props {
    service: OrderVisitService;
    link?: ServiceInvoiceLink;
    /** NFs finalizadas da prestadora da OS; `undefined` enquanto carregam. */
    invoices?: ServiceInvoice[];
    /** Pode incluir, trocar e remover (permissão e visita aberta). */
    canLink: boolean;
    isOnline: boolean;
    /** NFs da visita já lidas: antes disso não se sabe se o serviço tem NF. */
    loaded: boolean;
    /** Edição do serviço ainda não gravada: o banco calcularia sobre o valor antigo. */
    busy?: boolean;
    onChanged(): void;
}

/** Serviço incluído sem internet ainda tem id provisório. */
const isSynced = (id: string) => /^\d+$/.test(id);

export const VisitServiceInvoice: React.FC<Props> = ({ service, link, invoices, canLink, isOnline, loaded, busy, onChanged }) => {
    const queryClient = useQueryClient();
    const [choosing, setChoosing] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [working, setWorking] = useState(false);
    const amount = serviceInvoiceAmount(service.amount, service.valueUnit);
    const editable = canLink && isOnline && isSynced(service.id);
    const showPicker = editable && loaded && choosing;

    // Só NF com saldo para o serviço inteiro (a atual soma de volta o que este serviço já abate).
    const options = (invoices ?? []).filter(i => availableBalance(i, link?.invoiceId, amount) >= amount && availableBalance(i, link?.invoiceId, amount) > 0);

    const done = () => {
        queryClient.invalidateQueries({ queryKey: ['servicesInvoices'] });
        onChanged();
    };

    const choose = async (invoiceId: string) => {
        const invoice = options.find(i => i.id === invoiceId);
        if (!invoice || invoiceId === link?.invoiceId) { setChoosing(false); return; }
        try {
            setWorking(true);
            await dataService.linkServiceInvoice(service.id, invoiceId);
            setChoosing(false);
            done();
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao associar a NF');
            queryClient.invalidateQueries({ queryKey: ['servicesInvoices'] });
        } finally {
            setWorking(false);
        }
    };

    const remove = async () => {
        try {
            setWorking(true);
            await dataService.unlinkServiceInvoice(service.id);
            setRemoving(false);
            done();
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao remover a NF');
        } finally {
            setWorking(false);
        }
    };

    // Fechado por padrão: só ocupa uma linha até alguém querer associar.
    if (editable && loaded && !link && !choosing) {
        // Sem NF da prestadora não há o que associar; quem avisa, uma vez só, é a lista.
        if (invoices?.length === 0) return null;
        return (
            <button type="button" onClick={() => setChoosing(true)} disabled={busy || working}
                aria-label={`Associar NF a ${service.serviceDescription}`}
                className="-ml-2 flex h-11 cursor-pointer items-center gap-1 rounded-xl px-2 text-sm font-bold text-primary hover:bg-primary/10 disabled:opacity-50">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
                Associar NF
            </button>
        );
    }

    return (
        <div>
            {!showPicker && <span className={appLabelClass}>NF de serviço</span>}
            {link && !choosing && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <span className="min-w-[10rem] flex-1 text-sm font-bold text-slate-800 dark:text-slate-100">NF {link.invoiceNumber} · {link.supplierName}</span>
                    <span data-testid="service-invoice-amount" className="text-sm font-black text-primary tabular-nums">Abatido {brl(amount)}</span>
                    {editable && (
                        <span className="flex gap-1">
                            <button type="button" onClick={() => setChoosing(true)} disabled={busy || working} aria-label={`Trocar NF ${link.invoiceNumber}`} title="Trocar NF"
                                className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center disabled:opacity-50">
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">swap_horiz</span>
                            </button>
                            <button type="button" onClick={() => setRemoving(true)} disabled={working} aria-label={`Remover NF ${link.invoiceNumber}`} title="Remover NF"
                                className="w-9 h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center disabled:opacity-50">
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">link_off</span>
                            </button>
                        </span>
                    )}
                </div>
            )}
            {showPicker && (
                <Select label="NF de serviço" value={link?.invoiceId || ''} disabled={busy || working} placeholder="Selecionar NF..."
                    onChange={(e) => choose(String(e.target.value))}
                    options={options.map(i => ({
                        value: i.id,
                        label: `NF ${i.number} · ${i.supplierName} · saldo ${brl(availableBalance(i, link?.invoiceId, amount))}`,
                    }))} />
            )}
            {showPicker && invoices && options.length === 0 && (
                <p className="mt-1 text-xs text-slate-500">{`Nenhuma NF da prestadora desta OS com saldo para ${brl(amount)}.`}</p>
            )}
            {!isOnline && <p className="text-xs font-bold text-slate-500">{canLink ? 'Associar NF exige conexão.' : 'NF de serviço disponível só com conexão.'}</p>}
            {isOnline && loaded && !link && !showPicker && <p className="text-xs text-slate-400">Sem NF associada.</p>}
            {choosing && <button type="button" onClick={() => setChoosing(false)} className="mt-1 min-h-9 cursor-pointer text-xs font-bold text-slate-500">{link ? 'Cancelar troca' : 'Cancelar'}</button>}
            <ConfirmDeleteModal isOpen={removing} onClose={() => { if (!working) setRemoving(false); }} onConfirm={remove} isLoading={working}
                title="Remover NF do serviço" confirmText="Remover" cancelText="Voltar"
                description={`O valor de ${brl(amount)} volta para o saldo da NF ${link?.invoiceNumber || ''}.`} />
        </div>
    );
};
