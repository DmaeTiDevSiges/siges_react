/**
 * Ajuste de inventário de um material em um almoxarifado: saída, entrada ou
 * correção de preço do saldo restante. Definitivo.
 */
import React, { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { newOfflineUuid } from '../../../../services/offline/offlineUuid';
import { Modal } from '../../../../components/ui/Modal';
import { Input } from '../../../../components/ui/Input';
import { Select } from '../../../../components/ui/Select';
import { Textarea } from '../../../../components/ui/Textarea';
import { Loading } from '../../../../components/ui/Loading';
import { ADJUSTMENT_REASONS } from '../../../../utils/adjustmentLabels';
import { invoiceTitle } from '../../../../utils/launchOrigins';
import type { AdjustmentInput, AdjustmentReason, Material } from '../../../../types';
import { brl, caretAtEnd, maskedNumber, qty, twoDecimals } from './format';

interface Props {
    material: Material;
    warehouse: { id: string; description: string; quantity: number };
    onClose(): void;
    onSaved(): void;
}

type Type = AdjustmentInput['type'];
const TYPES: { id: Type; label: string }[] = [
    { id: 'out', label: 'Saída' },
    { id: 'in', label: 'Entrada' },
    { id: 'price', label: 'Correção de preço' },
];

export const MaterialAdjustModal: React.FC<Props> = ({ material, warehouse, onClose, onSaved }) => {
    const lots = useQuery({ queryKey: ['materialLots', material.id], queryFn: () => dataService.getMaterialLots(material.id) });
    const warehouseLots = (lots.data || []).filter(l => l.warehouseId === warehouse.id);
    const [type, setType] = useState<Type>('out');
    const [itemId, setItemId] = useState('');
    const [quantity, setQuantity] = useState(0);
    const [price, setPrice] = useState(0);
    const [reason, setReason] = useState('');
    const [justification, setJustification] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);
    const sendingRef = useRef(false);
    // A mesma chave em todas as tentativas desta janela: se a resposta se perder, repetir não duplica.
    const [requestKey] = useState(newOfflineUuid);

    /** O que vale quando nenhuma nota é escolhida. */
    const noLotLabel = type === 'out' ? 'A mais antiga (PEPS)' : type === 'in' ? 'Sem nota (sobra)' : 'Selecione...';
    const lot = warehouseLots.find(l => l.id === itemId);
    const after = type === 'out' ? warehouse.quantity - quantity : type === 'in' ? warehouse.quantity + quantity : warehouse.quantity;
    const available = lot ? lot.balance || 0 : warehouse.quantity;

    const chooseLot = (id: string) => {
        setItemId(id);
        const chosen = warehouseLots.find(l => l.id === id);
        if (type !== 'out') setPrice(chosen ? chosen.unitPrice : type === 'in' ? material.priceUnit || 0 : 0);
    };

    const problem = (): string | null => {
        if (type === 'price' && !lot) return 'Escolha a nota com saldo para corrigir o preço.';
        if (type === 'price' && price === lot?.unitPrice) return 'Informe um preço diferente do atual.';
        if (type !== 'price' && !(quantity > 0)) return 'Informe a quantidade.';
        // Lote a zero cobraria R$ 0 nas visitas.
        if (type !== 'out' && !(price > 0)) return 'Informe um valor unitário maior que zero.';
        if (type === 'out' && quantity > available) return `Saldo insuficiente: há ${qty(available)}.`;
        if (!reason || !justification.trim()) return 'Informe o motivo e a justificativa.';
        return null;
    };

    const review = () => {
        const message = problem();
        if (message) { toast.error(message); return; }
        setConfirming(true);
    };

    const send = async () => {
        // Toque duplo: o estado ainda não atualizou, a referência sim.
        if (sendingRef.current) return;
        sendingRef.current = true;
        setSaving(true);
        try {
            await dataService.adjustMaterialStock({
                requestKey,
                type,
                warehouseId: warehouse.id,
                materialId: material.id,
                quantity: type === 'price' ? undefined : quantity,
                unitPrice: type === 'out' ? undefined : price,
                invoiceItemId: itemId || undefined,
                reason: reason as AdjustmentReason,
                justification: justification.trim(),
            });
            toast.success('Estoque ajustado.');
            // A referência fica travada: depois de gravado, esta janela não envia de novo.
            setConfirming(false);
            onSaved();
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao ajustar o estoque');
            setConfirming(false);
            sendingRef.current = false;
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <Modal isOpen onClose={onClose} onConfirm={review} title="Ajuste de inventário" confirmLabel="Ajustar estoque" maxWidth="lg">
                {lots.isLoading ? <Loading overlay={false} /> : (
                    <div className="space-y-4 max-h-[60vh] overflow-y-auto">
                        <div className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                            <p className="text-base font-bold text-slate-900 dark:text-white">{material.description}</p>
                            <p className="text-xs text-slate-500">{material.code} · {warehouse.description}</p>
                        </div>

                        <div role="radiogroup" aria-label="Tipo de ajuste" className="grid grid-cols-3 gap-2">
                            {TYPES.map(t => (
                                <label key={t.id} className={`cursor-pointer rounded-xl border p-2 text-center text-xs font-bold ${type === t.id ? 'border-primary text-primary bg-primary/10' : 'border-slate-200 dark:border-slate-700 text-slate-500'}`}>
                                    <input type="radio" name="adjust-type" className="sr-only" checked={type === t.id} onChange={() => { setType(t.id); setItemId(''); setPrice(t.id === 'in' ? material.priceUnit || 0 : 0); setQuantity(0); }} />
                                    {t.label}
                                </label>
                            ))}
                        </div>

                        <Select label={type === 'price' ? 'Nota *' : 'Nota (opcional)'} placeholder={noLotLabel} value={itemId} onChange={(e) => chooseLot(e.target.value)}>
                            <option value="">{noLotLabel}</option>
                            {warehouseLots.map(l => <option key={l.id} value={l.id!}>{`${invoiceTitle(l.invoiceNumber || '')} · saldo ${qty(l.balance || 0)} · ${brl(l.unitPrice)}`}</option>)}
                        </Select>

                        <div className="grid grid-cols-2 gap-3">
                            {type !== 'price' && <Input label="Quantidade *" inputMode="numeric" className="text-right" onFocus={caretAtEnd} onClick={caretAtEnd} value={twoDecimals(quantity)} onChange={(e) => setQuantity(maskedNumber(e.target.value))} />}
                            {type !== 'out' && <Input label="Valor unitário *" inputMode="numeric" className="text-right" onFocus={caretAtEnd} onClick={caretAtEnd} value={twoDecimals(price)} onChange={(e) => setPrice(maskedNumber(e.target.value))} />}
                        </div>

                        <Select label="Motivo *" value={reason} onChange={(e) => setReason(e.target.value)}>
                            <option value="">Selecione...</option>
                            {Object.entries(ADJUSTMENT_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                        </Select>
                        <Textarea label="Justificativa *" value={justification} onChange={(e) => setJustification(e.target.value)} />

                        <div data-testid="adjust-preview" className="rounded-xl p-3 border border-slate-100 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white">
                            {type === 'price'
                                ? <>Saldo {qty(warehouse.quantity)} sem mudança{lot && ` · ${qty(lot.balance || 0)} un. de ${brl(lot.unitPrice)} para ${brl(price)}`}</>
                                : <>Saldo: {qty(warehouse.quantity)} → <span className={after < 0 ? 'text-red-500' : 'text-primary'}>{qty(after)}</span></>}
                        </div>
                    </div>
                )}
            </Modal>
            <Modal isOpen={confirming} onClose={() => setConfirming(false)} onConfirm={send} confirmLoading={saving} title="Confirmar o ajuste?"
                message="O ajuste é definitivo. Um erro só se corrige com outro ajuste." confirmLabel="Confirmar ajuste" cancelLabel="Voltar" type="warning" />
        </>
    );
};
