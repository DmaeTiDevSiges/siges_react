import React, { useState } from 'react';
import { toast } from 'sonner';
import { MaterialInvoiceDetailsModal } from './MaterialInvoiceDetailsModal';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../../../services/dataService';
import { Modal } from '../../../../components/ui/Modal';
import { Loading } from '../../../../components/ui/Loading';
import { formatDateInBrazil } from '../../../../utils/formatters';
import { invoiceTitle } from '../../../../utils/launchOrigins';
import { buildLedger, type LedgerRow } from '../../../../utils/materialLedger';
import { ADJUSTMENT_REASONS } from '../../../../utils/adjustmentLabels';
import type { Material, MaterialInvoice } from '../../../../types';
import { brl, qty } from './format';

interface Props {
    material: Material;
    warehouse: { id: string; description: string; quantity: number };
    onClose(): void;
    onOpenVisitAsset?: (ovaId: string) => void;
}

const box = 'rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark';
const caption = 'text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500';
// Data e tipo | histórico | movimento | saldo
const columns = 'grid grid-cols-[5.5rem_minmax(0,1fr)_3rem_3rem] items-start gap-2 px-3';

const Tile: React.FC<{ label: string; value: string; tone?: string }> = ({ label, value, tone = 'text-slate-900 dark:text-white' }) => (
    <div className={`${box} p-3 flex flex-col justify-between gap-1`}>
        <p className={caption}>{label}</p>
        <p className={`self-end text-right text-lg font-black tabular-nums ${tone}`}>{value}</p>
    </div>
);

const AdjustmentRow: React.FC<{ row: LedgerRow; link: (number: string, id: string | undefined, className: string) => React.ReactNode }> = ({ row, link }) => {
    const isPrice = row.kind === 'price';
    const sign = row.kind === 'adjust_in' ? '+' : '−';
    return (
        <div data-testid="material-statement" className={`${columns} py-2.5`}>
            <div className="tabular-nums">
                <p className="text-xs text-slate-500">{formatDateInBrazil(row.date, 'date', 'pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>
                <p className="text-xs font-bold text-amber-600">{isPrice ? 'Preço' : 'Ajuste'}</p>
            </div>
            <div className="min-w-0 text-[11px] text-slate-500">
                {row.invoiceNumber && <p>{link(row.invoiceNumber, row.invoiceId, 'font-bold')}</p>}
                {isPrice && <p className="font-bold text-slate-700 dark:text-slate-200">{brl(row.oldPrice || 0)} → {brl(row.unitPrice)}</p>}
                {row.kind === 'adjust_in' && <p>Vlr unit: {brl(row.unitPrice)}</p>}
                <p className="font-bold text-slate-700 dark:text-slate-200">{row.reason ? ADJUSTMENT_REASONS[row.reason] : 'Ajuste'}</p>
                <p className="break-words">{row.justification}{row.userName && ` · ${row.userName}`}</p>
            </div>
            <span className="text-right text-sm font-black tabular-nums text-amber-600">{isPrice ? '—' : `${sign}${qty(row.quantity)}`}</span>
            <span className="text-right text-sm font-bold text-slate-900 dark:text-white tabular-nums">{qty(row.balance)}</span>
        </div>
    );
};

/** Extrato do material em um almoxarifado: resumo, saldo por nota e movimentos. */
export const MaterialStatementModal: React.FC<Props> = ({ material, warehouse, onClose, onOpenVisitAsset }) => {
    const lots = useQuery({ queryKey: ['materialLots', material.id], queryFn: () => dataService.getMaterialLots(material.id) });
    const statement = useQuery({ queryKey: ['materialStatement', material.id], queryFn: () => dataService.getMaterialStatement(material.id) });
    const ofWarehouse = <T extends { warehouseId?: string }>(list?: T[]) => (list || []).filter(e => e.warehouseId === warehouse.id);
    const adjustments = useQuery({ queryKey: ['materialAdjustments', material.id], queryFn: () => dataService.getMaterialAdjustments(material.id) });
    const balances = ofWarehouse(lots.data);
    const ledger = buildLedger([...ofWarehouse(statement.data), ...ofWarehouse(adjustments.data)]);
    const stockValue = balances.reduce((sum, l) => sum + (l.balance || 0) * l.unitPrice, 0);
    const loading = lots.isLoading || statement.isLoading || adjustments.isLoading;
    const failed = lots.isError || statement.isError || adjustments.isError;
    const [openInvoice, setOpenInvoice] = useState<MaterialInvoice | null>(null);

    const showInvoice = async (invoiceId: string) => {
        try {
            // Fora do perfil (nota de outra empresa): visualização pública, só leitura (fn_launch_invoice).
            const found = (await dataService.getMaterialInvoices(invoiceId)).find(n => n.id === invoiceId)
                ?? await dataService.getLaunchInvoice(invoiceId);
            if (found) setOpenInvoice(found);
            else toast.error('Nota não disponível para o seu perfil.');
        } catch {
            toast.error('Erro ao abrir a nota');
        }
    };
    const invoiceLink = (number: string, invoiceId: string | undefined, className: string) => (invoiceId
        ? <button type="button" onClick={() => showInvoice(invoiceId)} className={`${className} text-primary underline`}>{invoiceTitle(number)}</button>
        : <span className={className}>{invoiceTitle(number)}</span>);

    return (
        <Modal isOpen onClose={onClose} title="Extrato do material" maxWidth="2xl" hideCancelButton>
            <div className="space-y-4 max-h-[70vh] overflow-y-auto">
                <header data-testid="statement-header" className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="text-base font-bold text-slate-900 dark:text-white">{material.description}</h2>
                            <p className="text-xs text-slate-500">{material.code} · {material.unit}</p>
                        </div>
                        <div className="shrink-0 text-right">
                            <p className={caption}>Almoxarifado</p>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{warehouse.description}</p>
                        </div>
                    </div>
                </header>

                {loading && <Loading overlay={false} />}
                {failed && <p className="text-sm text-red-500">Erro ao carregar o extrato.</p>}

                {!loading && !failed && (
                    <>
                        <div data-testid="statement-summary" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                            <Tile label="Entradas" value={qty(ledger.entries)} tone="text-emerald-600" />
                            <Tile label="Saídas" value={qty(ledger.uses)} tone="text-indigo-600" />
                            <Tile label="Ajustes" value={`${ledger.adjustments > 0 ? '+' : ledger.adjustments < 0 ? '−' : ''}${qty(Math.abs(ledger.adjustments))}`} tone="text-amber-600" />
                            <Tile label="Saldo atual" value={qty(warehouse.quantity)} tone="text-primary" />
                            <Tile label="Valor em estoque" value={brl(stockValue)} />
                        </div>

                        <section className="space-y-2">
                            <h3 className={caption}>Saldo por nota</h3>
                            {balances.length === 0 && <p className="text-xs text-slate-400">Sem saldo.</p>}
                            {balances.map(l => (
                                <div key={l.id} data-testid="material-lot" className={`${box} p-3 space-y-2`}>
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p>{invoiceLink(l.invoiceNumber || '', l.invoiceId, 'text-sm font-bold')}</p>
                                            <p className="text-xs text-slate-500">{[l.supplierName, brl(l.unitPrice)].filter(Boolean).join(' · ')}</p>
                                        </div>
                                        <div className="shrink-0 text-right tabular-nums">
                                            <p className="text-sm font-black text-primary">{qty(l.balance || 0)} de {qty(l.quantity)}</p>
                                            <p className="text-[11px] text-slate-500">{brl((l.balance || 0) * l.unitPrice)}</p>
                                        </div>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
                                        <div className="h-full bg-primary" style={{ width: `${Math.min(100, ((l.balance || 0) / (l.quantity || 1)) * 100)}%` }} />
                                    </div>
                                </div>
                            ))}
                        </section>

                        <section className="space-y-2">
                            <h3 className={caption}>Movimentos</h3>
                            {ledger.rows.length === 0 ? <p className="text-xs text-slate-400">Sem movimentos.</p> : (
                                <div className={`${box} overflow-hidden`}>
                                    <div className={`${columns} py-2 bg-slate-50 dark:bg-slate-800/60 ${caption}`}>
                                        <span>Data / tipo</span><span>Histórico</span><span className="text-right">Qtde</span><span className="text-right">Saldo</span>
                                    </div>
                                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {ledger.rows.map((e, i) => {
                                            if (e.kind !== 'entry' && e.kind !== 'use') return <AdjustmentRow key={i} row={e} link={invoiceLink} />;
                                            const isEntry = e.kind === 'entry';
                                            return (
                                                <div key={i} data-testid="material-statement" className={`${columns} py-2.5`}>
                                                    <div className="tabular-nums">
                                                        <p className="text-xs text-slate-500">{e.date ? formatDateInBrazil(e.date, 'date', 'pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'}</p>
                                                        <p className={`text-xs font-bold ${isEntry ? 'text-emerald-600' : 'text-indigo-600'}`}>{isEntry ? 'Entrada' : 'Uso'}</p>
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-[11px] text-slate-500">{invoiceLink(e.invoiceNumber, e.invoiceId, 'font-bold')} - Vlr unit: {brl(e.unitPrice)}</p>
                                                        {e.visitId && (e.ovaId && onOpenVisitAsset ? (
                                                            <button type="button" onClick={() => onOpenVisitAsset(e.ovaId!)} className="block text-left text-[11px] font-bold text-primary underline">
                                                                Visita {e.visitMask || e.visitId}
                                                            </button>
                                                        ) : (
                                                            <p className="text-[11px] text-slate-500">Visita {e.visitMask || e.visitId}</p>
                                                        ))}
                                                        {(e.assetCode || e.assetDescription) && (
                                                            <p className="text-[11px] text-slate-500 break-words">{[e.assetCode, e.assetDescription].filter(Boolean).join(' - ')}</p>
                                                        )}
                                                    </div>
                                                    <span className={`text-right text-sm font-black tabular-nums ${isEntry ? 'text-emerald-600' : 'text-indigo-600'}`}>{isEntry ? '+' : '−'}{qty(e.quantity)}</span>
                                                    <span className="text-right text-sm font-bold text-slate-900 dark:text-white tabular-nums">{qty(e.balance)}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </section>
                    </>
                )}
            </div>
            <MaterialInvoiceDetailsModal invoice={openInvoice} onClose={() => setOpenInvoice(null)} />
        </Modal>
    );
};
