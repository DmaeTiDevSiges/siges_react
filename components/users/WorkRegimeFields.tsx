import React from 'react';
import { Input } from '../ui/Input';
import type { WorkRegime } from '../../types';

const OPTIONS: { value: WorkRegime; label: string }[] = [
    { value: 'SEG_SEX', label: 'Segunda a sexta' },
    { value: '12X36', label: '12x36' },
];

interface WorkRegimeFieldsProps {
    regime: WorkRegime | null;
    onRegimeChange: (value: WorkRegime) => void;
    referenceDate: string;
    onReferenceDateChange: (value: string) => void;
    disabled?: boolean;
}

/** Regime de trabalho e, no 12x36, o dia de referência da escala. */
export const WorkRegimeFields: React.FC<WorkRegimeFieldsProps> = ({ regime, onRegimeChange, referenceDate, onReferenceDateChange, disabled }) => {
    const id = React.useId();

    return (
        <>
            <fieldset disabled={disabled} className="flex flex-col gap-1.5 w-full min-w-0">
                <legend className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1 mb-1.5">
                    Regime de trabalho
                </legend>
                <div className="flex flex-wrap gap-3">
                    {OPTIONS.map(option => (
                        <label
                            key={option.value}
                            className="flex items-center gap-2 h-12 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e293b] text-slate-900 dark:text-slate-100 cursor-pointer"
                        >
                            <input
                                type="radio"
                                name={`${id}-regime`}
                                value={option.value}
                                checked={regime === option.value}
                                onChange={() => onRegimeChange(option.value)}
                                className="text-primary focus:ring-primary"
                            />
                            {option.label}
                        </label>
                    ))}
                </div>
            </fieldset>

            {regime === '12X36' && (
                <div className="space-y-1.5">
                    <Input
                        label="Dia de referência da escala 12x36"
                        type="date"
                        required
                        value={referenceDate}
                        onChange={(e) => onReferenceDateChange(e.target.value)}
                        disabled={disabled}
                        aria-describedby={`${id}-help`}
                    />
                    <p id={`${id}-help`} className="text-xs text-slate-500 dark:text-slate-400 ml-1">
                        Informe um dia em que a pessoa trabalhou. No turno da noite, o dia em que ele começou.
                    </p>
                </div>
            )}
        </>
    );
};
