import React from 'react';
import { getPriorityColor, getStatusConfig } from '../../utils/formatters';
import { priorityLabel } from '../../utils/orderAttention';

/** Topo dos cartões de visita, OS e SS no visual novo: número e prioridade, ações à direita e, situações por extenso na visita e nos cartões de OS e SS (as telas de detalhe mostram a situação no rodapé). */

export interface Situation { icon: string; label: string; chip: string; iconColor: string }

export const TONES = {
    neutral: { chip: 'bg-surface-2', iconColor: 'text-fg-muted' },
    green: { chip: 'bg-emerald-500/15', iconColor: 'text-emerald-600 dark:text-emerald-400' },
    amber: { chip: 'bg-amber-500/15', iconColor: 'text-amber-600 dark:text-amber-400' },
    red: { chip: 'bg-red-500/15', iconColor: 'text-red-600 dark:text-red-400' },
    blue: { chip: 'bg-blue-500/15', iconColor: 'text-blue-600 dark:text-blue-400' },
};

/** Situação da OS (ids 4 a 8). As demais usam o ícone geral do status, em tom neutro. */
const ORDER_SITUATIONS: Record<number, Situation> = {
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
export const sentenceCase = (text: string) => {
    const lower = text.trim().toLocaleLowerCase('pt-BR');
    return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
};

interface SituationChipProps {
    subject: 'OS' | 'SS' | 'Visita' | 'Custos' | 'Avaliação' | 'Chat';
    /** O cartão já é deste assunto: o nome fica só para o leitor de tela. */
    isOwnSubject?: boolean;
    situation: Situation;
    description?: string;
    /** Complemento ao lado da situação (ex.: motivo da suspensão). */
    detail?: string;
    /** À direita, dentro da etiqueta, que passa a ocupar a linha toda (ex.: data em que a situação começou). */
    trailing?: string;
    /** Informação extra ao passar o mouse. */
    title?: string;
}

export const SituationChip: React.FC<SituationChipProps> = ({ subject, isOwnSubject, situation, description, detail, trailing, title }) => (
    <li title={title} className={`flex min-w-0 max-w-full items-center gap-1 rounded-2xl py-1 pl-1.5 pr-2.5 text-caption text-fg ${trailing ? 'w-full' : ''} ${situation.chip}`}>
        <span aria-hidden="true" className={`material-symbols-outlined shrink-0 text-[16px] ${situation.iconColor}`}>{situation.icon}</span>
        <span className="min-w-0 break-words">
            <span className={isOwnSubject ? 'sr-only' : 'text-fg-muted'}>{subject}:</span> <span className="font-semibold">{sentenceCase(description || situation.label)}</span>
            {detail && <> · {sentenceCase(detail)}</>}
        </span>
        {trailing && <span className="ml-auto shrink-0 pl-2 tabular-nums">{trailing}</span>}
    </li>
);

/**
 * Realce do cartão de SS/OS ao passar o mouse, igual ao da lista. Sem mover o cartão:
 * `transform` nele deslocaria os modais e fotos que abrem dentro.
 */
export const RECORD_CARD_HOVER = 'group/card hover:bg-brand-soft hover:shadow-xl hover:ring-2 hover:ring-inset hover:ring-brand/40';

interface RecordCardHeaderProps {
    mask?: string;
    /** Torna o número um botão (ex.: abrir a OS da visita). */
    onMaskClick?: () => void;
    /** Fonte do número; o padrão é o dos cartões de OS e SS. */
    maskClassName?: string;
    /** Tipo/subtipo/finalidade. */
    types: string;
    priorityCode?: string;
    priorityColor?: string;
    /** Prioridade em linha própria, abaixo do tipo (cartões das listas de SS e OS). */
    priorityBelow?: boolean;
    /** À direita do número: PDF, logo da empresa, seguir... */
    actions?: React.ReactNode;
    /** SituationChip de cada situação (visita e cartões de OS e SS). */
    children?: React.ReactNode;
}

/** Número da OS/SS: mesma fonte, peso e cor da identificação da unidade, em tamanho maior. */
const MASK_TEXT = 'text-2xl max-[429px]:text-xl font-black leading-tight text-slate-900 dark:text-white';

export const RecordCardHeader: React.FC<RecordCardHeaderProps> = ({ mask, onMaskClick, maskClassName = MASK_TEXT, types, priorityCode, priorityColor, priorityBelow, actions, children }) => (
    <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 gap-3">
                <span aria-hidden="true" className="w-1.5 shrink-0 origin-left rounded-full transition-transform duration-150 group-hover/card:scale-x-[1.8] motion-reduce:transition-none" style={{ backgroundColor: getPriorityColor(priorityColor || priorityCode || 'AT') }} />
                <div className="min-w-0">
                    {onMaskClick ? (
                        <button type="button" onClick={onMaskClick} className={`break-words ${maskClassName} cursor-pointer rounded text-left hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary`}>{mask}</button>
                    ) : <p className={`break-words transition-colors duration-150 group-hover/card:text-brand ${maskClassName}`}>{mask}</p>}
                    <p className="text-caption text-fg-muted">
                        <span>{types}</span>{priorityCode && <>{!priorityBelow && ' · '}<span className={priorityBelow ? 'block' : 'whitespace-nowrap'}>Prioridade {priorityLabel(priorityCode)}</span></>}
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

const ACTION_BUTTON = 'flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** Seguir a SS. O cartão inteiro abre o registro: o toque para aqui. */
export const FollowButton: React.FC<{ isFollowed?: boolean; onToggle: (e: React.MouseEvent) => void }> = ({ isFollowed = false, onToggle }) => (
    <button
        type="button"
        aria-label={isFollowed ? 'Deixar de seguir' : 'Seguir'}
        aria-pressed={isFollowed}
        onClick={(e) => { e.stopPropagation(); onToggle(e); }}
        className={`${ACTION_BUTTON} ${isFollowed ? 'text-yellow-500' : 'text-fg-muted'}`}
    >
        <span
            key={isFollowed ? 'followed' : 'unfollowed'}
            aria-hidden="true"
            className={`material-symbols-outlined text-[28px] ${isFollowed ? 'animate-star-pop' : ''}`}
            style={{ fontVariationSettings: isFollowed ? "'FILL' 1" : "'FILL' 0" }}
        >
            star
        </span>
    </button>
);

/** Copiar o cartão como imagem (`onCopy` já interrompe o toque no cartão). */
export const CopyImageButton: React.FC<{ subject: 'OS' | 'SS'; isCopying: boolean; onCopy: (e: React.MouseEvent) => void }> = ({ subject, isCopying, onCopy }) => (
    <button
        type="button"
        title={isCopying ? 'Gerando imagem...' : `Copiar imagem da ${subject} (Ctrl+C)`}
        aria-label={`Copiar imagem da ${subject}`}
        disabled={isCopying}
        onClick={onCopy}
        className={`${ACTION_BUTTON} disabled:opacity-60 ${isCopying ? 'text-primary' : 'text-fg-muted'}`}
    >
        <span aria-hidden="true" className={`material-symbols-outlined text-[24px] ${isCopying ? 'animate-spin' : ''}`}>{isCopying ? 'progress_activity' : 'content_copy'}</span>
    </button>
);
