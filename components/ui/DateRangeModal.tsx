import React from 'react';
import { DateRangePicker, type DateRange } from './DateRangePicker';
import { Modal } from './Modal';

interface DateRangeModalProps {
    isOpen: boolean;
    onClose: () => void;
    value: DateRange | null;
    onChange: (range: DateRange) => void;
    onApply: () => void;
    applyLabel?: string;
}

/**
 * Modal "Informar período". Dimensionado para caber inteiro na tela do celular;
 * em tela muito baixa só o miolo rola e o botão de aplicar continua à vista.
 */
export const DateRangeModal: React.FC<DateRangeModalProps> = ({ isOpen, onClose, value, onChange, onApply, applyLabel = 'Aplicar Período' }) => (
    <Modal isOpen={isOpen} onClose={onClose} title="INFORMAR PERÍODO" maxWidth="sm" draggable compact noPadding>
        <div className="px-4 pt-3 pb-2">
            {value && <DateRangePicker value={value} onChange={onChange} />}
        </div>
        <div className="sticky bottom-0 z-20 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark px-4 py-2.5">
            <button
                type="button"
                onClick={onApply}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-white shadow-lg shadow-primary/20 transition-all hover:bg-primary-dark active:scale-95"
            >
                <span aria-hidden="true" className="material-symbols-outlined">check</span>
                {applyLabel}
            </button>
        </div>
    </Modal>
);
