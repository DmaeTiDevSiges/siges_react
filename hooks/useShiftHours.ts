import { useState } from 'react';

const KEYS = { normal: 'team_shifts_hours_normal', extra: 'team_shifts_hours_extra' } as const;
const DEFAULT_HOURS = '11';

/**
 * Horas por turno normal e extra, usadas com as quantidades lançadas para calcular
 * a disponibilidade. Persistidas no navegador.
 */
export const useShiftHours = () => {
    const [normalShiftHours, setNormalShiftHours] = useState(() => localStorage.getItem(KEYS.normal) || DEFAULT_HOURS);
    const [extraShiftHours, setExtraShiftHours] = useState(() => localStorage.getItem(KEYS.extra) || DEFAULT_HOURS);

    const setHoursField = (field: 'normal' | 'extra', rawValue: string) => {
        const clean = rawValue.replace(/[^\d.,]/g, '');
        (field === 'normal' ? setNormalShiftHours : setExtraShiftHours)(clean);
        localStorage.setItem(KEYS[field], clean);
    };

    return { normalShiftHours, extraShiftHours, setHoursField };
};
