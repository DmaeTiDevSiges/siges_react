import React from 'react';
import { Input } from '../ui/Input';
import { isTwelveHourShift } from '../../utils/shiftSchedule';

interface ShiftReferenceDateFieldProps {
    shiftStart: string;
    shiftEnd: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
}

/** Dia de referência do 12x36. Não aparece em expediente menor que 12h. */
export const ShiftReferenceDateField: React.FC<ShiftReferenceDateFieldProps> = ({ shiftStart, shiftEnd, value, onChange, disabled }) => {
    const helpId = React.useId();
    if (!isTwelveHourShift(shiftStart, shiftEnd)) return null;

    return (
        <div className="space-y-1.5">
            <Input
                label="Dia de referência da escala 12x36"
                type="date"
                required
                value={value}
                onChange={(e) => onChange(e.target.value)}
                disabled={disabled}
                aria-describedby={helpId}
            />
            <p id={helpId} className="text-xs text-slate-500 dark:text-slate-400 ml-1">
                Informe um dia em que a pessoa trabalhou. No turno da noite, o dia em que ele começou.
            </p>
        </div>
    );
};
