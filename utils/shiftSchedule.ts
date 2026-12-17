/**
 * Escala pelo expediente (users.shift_start/shift_end): 12h ou mais = 12x36.
 * A mesma regra está no banco, em fn_leader_shift_due (migration 20261254).
 */
const toMinutes = (time?: string): number | null => {
    const match = /^(\d{1,2}):(\d{2})/.exec(time || '');
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** Expediente "HH:mm[:ss]" de 12h ou mais, inclusive o que vira a noite (19:00–07:00). */
export const isTwelveHourShift = (start?: string, end?: string): boolean => {
    const from = toMinutes(start);
    const to = toMinutes(end);
    if (from === null || to === null) return false;
    return (to - from + 1440) % 1440 >= 720;
};

/** Dia de referência a gravar: só existe na escala 12x36. */
export const shiftReferenceDateToSave = (start: string, end: string, date: string): string | null =>
    isTwelveHourShift(start, end) && date ? date : null;

export const SHIFT_REFERENCE_REQUIRED_MESSAGE = 'Informe o dia de referência da escala 12x36.';

interface ShiftFields {
    shiftStart?: string;
    shiftEnd?: string;
    shiftReferenceDate?: string | null;
}

/** O expediente mudou? Ignora o formato da hora ("08:00" = "08:00:00"). */
export const isShiftChanged = (a: ShiftFields, b: ShiftFields): boolean =>
    toMinutes(a.shiftStart) !== toMinutes(b.shiftStart) ||
    toMinutes(a.shiftEnd) !== toMinutes(b.shiftEnd) ||
    (a.shiftReferenceDate || null) !== (b.shiftReferenceDate || null);
