import React from 'react';
import { formatDateTime } from '../../../utils/formatters';

interface VisitPeriodProps {
    startedAt?: string | null;
    endedAt?: string | null;
    durationHours?: number | null;
}

/** "19/11/2026 14:41 h" → { date, time }; sem data válida, null. */
const parts = (value?: string | null) => {
    const [date, time] = formatDateTime(value).split(' ');
    return time ? { date, time } : null;
};

/** Data, horário e duração da visita, em partes; só repete a data quando termina em outro dia. */
export const visitPeriodChunks = (startedAt?: string | null, endedAt?: string | null, durationHours?: number | null): string[] => {
    const start = parts(startedAt);
    const end = parts(endedAt);
    const chunks: string[] = [];
    if (!start) chunks.push(end ? `Término em ${end.date} às ${end.time}` : 'Não iniciada');
    else if (!end) chunks.push(start.date, `início às ${start.time}`);
    else if (start.date === end.date) chunks.push(start.date, `${start.time} às ${end.time}`);
    else chunks.push(`${start.date} ${start.time}`, `até ${end.date} ${end.time}`);
    if (durationHours && durationHours > 0) chunks.push(`${durationHours.toFixed(1).replace('.', ',')} h`);
    return chunks;
};

/** Período da visita em uma linha. */
export const VisitPeriod: React.FC<VisitPeriodProps> = ({ startedAt, endedAt, durationHours }) => {
    const chunks = visitPeriodChunks(startedAt, endedAt, durationHours);

    return (
        <p className="flex items-center gap-1.5 text-caption font-medium text-fg-muted tabular-nums">
            <span className="material-symbols-outlined shrink-0 text-[16px] leading-none" aria-hidden="true">schedule</span>
            <span>
                {chunks.map((chunk, index) => (
                    // Só quebra entre uma informação e outra, nunca no meio.
                    <React.Fragment key={chunk}>{index > 0 && ' · '}<span className="whitespace-nowrap">{chunk}</span></React.Fragment>
                ))}
            </span>
        </p>
    );
};
