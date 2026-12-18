import type { WorkRegime } from '../types';

/**
 * Regime e expediente do usuário. O regime é informado no cadastro (users.work_regime);
 * quem decide os dias de trabalho é fn_leader_shift_due (migration 20261254).
 */
export const SHIFT_REFERENCE_REQUIRED_MESSAGE = 'Informe o dia de referência da escala 12x36.';

/** Dia de referência a gravar: só existe na escala 12x36. */
export const shiftReferenceDateToSave = (regime: WorkRegime | null, date: string): string | null =>
    regime === '12X36' && date ? date : null;

interface ShiftFields {
    shiftStart?: string;
    shiftEnd?: string;
    workRegime?: WorkRegime | null;
    shiftReferenceDate?: string | null;
}

const hourMinute = (time?: string): string => (time || '').slice(0, 5);

/** Expediente ou regime mudou? Ignora o formato da hora ("08:00" = "08:00:00"). */
export const isShiftChanged = (a: ShiftFields, b: ShiftFields): boolean =>
    hourMinute(a.shiftStart) !== hourMinute(b.shiftStart) ||
    hourMinute(a.shiftEnd) !== hourMinute(b.shiftEnd) ||
    (a.workRegime || null) !== (b.workRegime || null) ||
    (a.shiftReferenceDate || null) !== (b.shiftReferenceDate || null);
