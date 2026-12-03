/**
 * Confirmação de lançamento na visita: sugere o A/D padrão do contrato
 * (serviços, materiais ou Km rodado) e deixa editar antes de incluir.
 */
import React, { useEffect, useRef, useState } from 'react';
import { dataService } from '../../../services/dataService';
import { sanitizeCostNumber } from '../../../hooks/useCostRowEditor';
import type { ContractAdFactors } from '../../../types';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { AD_TOOLTIP, AdjustHint, NumberInput } from './CostFields';

interface LaunchAdModalProps {
    isOpen: boolean;
    visitId: string;
    kind: keyof ContractAdFactors;
    itemLabel: string;
    onClose: () => void;
    onConfirm: (discount: number) => Promise<void>;
}

/** A/D padrão do contrato da visita; sem contrato vale 1. Lança se não der para ler. */
export const loadVisitAdFactor = async (visitId: string, kind: keyof ContractAdFactors): Promise<number> => {
    const visit = await dataService.getOrderVisitById(visitId);
    if (!visit) throw new Error('Visita indisponível');
    return visit.contractId ? (await dataService.getContractAdFactors(visit.contractId))[kind] : 1;
};

export const LaunchAdModal: React.FC<LaunchAdModalProps> = ({ isOpen, visitId, kind, itemLabel, onClose, onConfirm }) => {
    const [text, setText] = useState('');
    const [loading, setLoading] = useState(false);
    const [unavailable, setUnavailable] = useState(false);
    const [saving, setSaving] = useState(false);
    // Trava síncrona: o segundo toque chega antes do estado "saving".
    const savingRef = useRef(false);

    useEffect(() => {
        if (!isOpen) return;
        let active = true;
        setText('');
        setUnavailable(false);
        setSaving(false);
        savingRef.current = false;
        setLoading(true);
        (async () => {
            try {
                const factor = await loadVisitAdFactor(visitId, kind);
                if (active) setText(String(factor).replace('.', ','));
            } catch (error) {
                console.error('Error loading contract A/D:', error);
                if (active) setUnavailable(true);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, [isOpen, visitId, kind, itemLabel]);

    const value = sanitizeCostNumber(text, 4).value;
    const valid = !loading && value !== null && value > 0;

    const confirm = async () => {
        if (!valid || savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        try {
            await onConfirm(value);
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Incluir na visita">
            <div className="space-y-4">
                <p className="text-sm font-black text-slate-900 dark:text-white uppercase">{itemLabel}</p>
                <div title={AD_TOOLTIP}>
                    <NumberInput
                        label="A / D (fator)"
                        value={text}
                        disabled={loading}
                        onChange={(t) => setText(sanitizeCostNumber(t, 4).display)}
                        onBlur={() => undefined}
                    />
                    {value !== null && <AdjustHint factor={value} />}
                </div>
                {unavailable && (
                    <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        Padrão do contrato indisponível. Informe o A/D.
                    </p>
                )}
                <Button type="button" fullWidth onClick={confirm} disabled={!valid} loading={saving}>
                    Incluir
                </Button>
            </div>
        </Modal>
    );
};
