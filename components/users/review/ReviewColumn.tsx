import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { ReviewPerson } from '../../../services/users/usersReviewService';
import type { ReviewColumn as ReviewColumnData, ReviewDrop } from '../../../utils/usersReview';
import { Button } from '../../ui/Button';
import { ReviewPersonCard } from './ReviewPersonCard';

const TITLE = { 'no-team': 'Sem equipe', analysis: 'Em análise', inactive: 'Inativos' } as const;

interface ReviewColumnProps {
    column: ReviewColumnData;
    onOpenPerson: (person: ReviewPerson) => void;
    onMovePerson: (person: ReviewPerson) => void;
    /** Ausentes = a coluna não oferece a ação. */
    onConfirmTeam?: (column: ReviewColumnData) => void;
    onAddMember?: (column: ReviewColumnData) => void;
    /** Há alguém pendente na equipe (mesmo fora da busca). */
    canConfirm?: boolean;
    /** Durante um arraste: o que soltar aqui faria. */
    drop?: ReviewDrop;
    disabled?: boolean;
}

export const columnTitle = (column: ReviewColumnData): string =>
    column.kind === 'team' ? column.team!.code || column.team!.name : TITLE[column.kind];

/** Uma equipe (ou Sem equipe, Em análise, Inativos) da revisão. No celular ocupa a largura da tela. */
export const ReviewColumn: React.FC<ReviewColumnProps> = ({ column, onOpenPerson, onMovePerson, onConfirmTeam, onAddMember, canConfirm, drop, disabled }) => {
    const { setNodeRef, isOver } = useDroppable({ id: column.id });
    const { team, people } = column;
    const title = columnTitle(column);
    const count = `${people.length} ${people.length === 1 ? 'pessoa' : 'pessoas'}`;

    const stateClass = drop === 'blocked' ? 'opacity-40' : isOver && drop && drop !== 'none' ? 'ring-2 ring-brand' : '';

    return (
        <section
            ref={setNodeRef}
            aria-label={title}
            className={`flex max-h-full w-[calc(100vw-3rem)] max-w-[320px] shrink-0 snap-center flex-col rounded-card border border-line bg-surface-2/60 sm:snap-align-none ${stateClass}`}
        >
            <header className="border-b border-line p-3">
                <div className="flex items-baseline justify-between gap-2">
                    <h3 className="truncate text-headline text-fg">{title}</h3>
                    <span className="shrink-0 text-caption text-fg-muted">{count}</span>
                </div>
                {team && team.name && team.name !== title && <p className="truncate text-caption text-fg-muted">{team.name}</p>}
                {team && !team.isAvailable && <p className="text-caption text-warning-strong">Equipe desativada</p>}
            </header>

            <div className="min-h-[120px] flex-1 overflow-y-auto p-2">
                {people.length > 0 ? (
                    <ul className="space-y-2">
                        {people.map(person => (
                            <ReviewPersonCard key={person.id} person={person} onOpen={onOpenPerson} onMove={onMovePerson} disabled={disabled} />
                        ))}
                    </ul>
                ) : (
                    <p className="py-8 text-center text-caption text-fg-muted">Ninguém neste filtro</p>
                )}
            </div>

            {(onAddMember || onConfirmTeam) && (
                <footer className="flex gap-2 border-t border-line p-2">
                    {onAddMember && (
                        <Button type="button" size="sm" variant="secondary" className="flex-1" disabled={disabled} onClick={() => onAddMember(column)}>
                            <span aria-hidden="true" className="material-symbols-outlined mr-1 text-[18px]">add</span>
                            Integrante
                        </Button>
                    )}
                    {onConfirmTeam && (
                        <Button type="button" size="sm" className="flex-1 whitespace-nowrap" disabled={disabled || !canConfirm} onClick={() => onConfirmTeam(column)}>
                            Confirmar equipe
                        </Button>
                    )}
                </footer>
            )}
        </section>
    );
};
