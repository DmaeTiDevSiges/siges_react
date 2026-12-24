import React from 'react';
import { getPriorityColor, getStatusConfig } from '../../utils/formatters';

/** Topo dos cartões de visita, OS e SS no visual novo: número e prioridade, ações à direita e situações por extenso. */

export interface Situation { icon: string; label: string; chip: string; iconColor: string }

export const TONES = {
    neutral: { chip: 'bg-surface-2', iconColor: 'text-fg-muted' },
    green: { chip: 'bg-emerald-500/15', iconColor: 'text-emerald-600 dark:text-emerald-400' },
    amber: { chip: 'bg-amber-500/15', iconColor: 'text-amber-600 dark:text-amber-400' },
    red: { chip: 'bg-red-500/15', iconColor: 'text-red-600 dark:text-red-400' },
    blue: { chip: 'bg-blue-500/15', iconColor: 'text-blue-600 dark:text-blue-400' },
};

/** Situação da OS e da SS (ids 1 a 8). As demais usam o ícone geral do status, em tom neutro. */
const ORDER_SITUATIONS: Record<number, Situation> = {
    1: { icon: 'assignment_late', label: 'Pendente', ...TONES.amber },
    2: { icon: 'assignment_late', label: 'Avaliação', ...TONES.amber },
    3: { icon: 'check_circle', label: 'Autorizada', ...TONES.blue },
    4: { icon: 'calendar_today', label: 'Agendada', ...TONES.blue },
    5: { icon: 'play_arrow', label: 'Execução', ...TONES.green },
    6: { icon: 'pause', label: 'Suspensa', ...TONES.amber },
    7: { icon: 'cancel', label: 'Cancelada', ...TONES.red },
    8: { icon: 'stop_circle', label: 'Concluída', ...TONES.neutral },
};

export const orderSituation = (statusId?: number | string | null): Situation | null => {
    const id = Number(statusId);
    if (!id) return null;
    const config = getStatusConfig(id);
    return ORDER_SITUATIONS[id] ?? { icon: config.icon, label: config.label, ...TONES.neutral };
};

/** O banco manda parte das descrições em maiúsculas: "EXECUÇÃO" → "Execução". */
const sentenceCase = (text: string) => {
    const lower = text.trim().toLocaleLowerCase('pt-BR');
    return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
};

interface SituationChipProps {
    subject: 'OS' | 'SS' | 'Visita';
    /** O cartão já é deste assunto: o nome fica só para o leitor de tela. */
    isOwnSubject?: boolean;
    situation: Situation;
    description?: string;
    /** Complemento ao lado da situação (ex.: motivo da suspensão). */
    detail?: string;
}

export const SituationChip: React.FC<SituationChipProps> = ({ subject, isOwnSubject, situation, description, detail }) => (
    <li className={`flex min-w-0 max-w-full items-center gap-1 rounded-2xl py-1 pl-1.5 pr-2.5 text-caption text-fg ${situation.chip}`}>
        <span aria-hidden="true" className={`material-symbols-outlined shrink-0 text-[16px] ${situation.iconColor}`}>{situation.icon}</span>
        <span className="min-w-0 break-words">
            <span className={isOwnSubject ? 'sr-only' : 'text-fg-muted'}>{subject}:</span> <span className="font-semibold">{sentenceCase(description || situation.label)}</span>
            {detail && <> · {sentenceCase(detail)}</>}
        </span>
    </li>
);

interface RecordCardHeaderProps {
    mask?: string;
    /** Tipo/subtipo/finalidade. */
    types: string;
    priorityCode?: string;
    priorityColor?: string;
    /** À direita do número: PDF, logo da empresa, seguir... */
    actions?: React.ReactNode;
    /** SituationChip de cada situação. */
    children?: React.ReactNode;
}

export const RecordCardHeader: React.FC<RecordCardHeaderProps> = ({ mask, types, priorityCode, priorityColor, actions, children }) => (
    <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 gap-3">
                <span aria-hidden="true" className="w-1.5 shrink-0 rounded-full" style={{ backgroundColor: getPriorityColor(priorityColor || priorityCode || 'AT') }} />
                <div className="min-w-0">
                    <p className="break-words text-title max-[429px]:text-headline font-semibold tabular-nums leading-tight text-fg">{mask}</p>
                    <p className="text-caption text-fg-muted">
                        <span>{types}</span>{priorityCode && <> · <span>Prioridade {priorityCode}</span></>}
                    </p>
                </div>
            </div>
            {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </div>
        {React.Children.toArray(children).length > 0 && (
            <ul aria-label="Situação" className="flex flex-wrap gap-1.5">{children}</ul>
        )}
    </div>
);
