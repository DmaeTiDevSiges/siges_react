import React from 'react';
import { getPriorityColor, getTextColorForBg } from '../../utils/formatters';

interface OrderSealButtonProps {
    orderMask: string;
    typeCode?: string;
    typeSubCode?: string;
    objectCode?: string;
    priorityCode?: string;
    onClick: () => void;
}

/** Selo da OS como botão (mesmo visual dos cartões de OS): número, códigos e cor da prioridade. */
export const OrderSealButton: React.FC<OrderSealButtonProps> = ({ orderMask, typeCode, typeSubCode, objectCode, priorityCode, onClick }) => {
    const background = getPriorityColor(priorityCode || '');
    const codes = [typeCode, typeSubCode, objectCode].filter(Boolean).join('/');
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={`Abrir OS ${orderMask}`}
            title="Abrir OS"
            style={{ backgroundColor: background }}
            className={`shrink-0 flex flex-col gap-0.5 px-3 py-2 rounded-[14px] shadow-md min-w-[120px] text-left hover:opacity-90 active:scale-95 transition-all ${getTextColorForBg(background)}`}
        >
            <span className="text-[16px] font-black leading-none tracking-tight">{orderMask || '—'}</span>
            <span className="flex justify-between items-center gap-2 w-full mt-0.5">
                <span className="text-[9px] font-bold opacity-90 uppercase tracking-tighter">{['OS', codes].filter(Boolean).join(' ')}</span>
                {priorityCode && <span className="text-[9px] font-black opacity-80">{priorityCode}</span>}
            </span>
        </button>
    );
};
