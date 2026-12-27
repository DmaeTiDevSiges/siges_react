import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { ReviewPerson } from '../../../services/users/usersReviewService';
import { missingText, shiftText } from '../../../utils/usersReview';
import { Button } from '../../ui/Button';
import { UserAvatar } from '../../ui/UserAvatar';

interface ReviewPersonCardProps {
    person: ReviewPerson;
    onOpen: (person: ReviewPerson) => void;
    onMove: (person: ReviewPerson) => void;
    disabled?: boolean;
}

const Tag: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-caption text-fg-muted">{children}</span>
);

/** Situação da revisão: palavra e ícone, nunca só a cor. */
const ReviewStatus: React.FC<{ person: ReviewPerson }> = ({ person }) => {
    if (person.missing.length) return <p className="text-caption text-warning-strong">falta: {missingText(person.missing)}</p>;
    if (person.statusId !== 2 || person.isAdmin) return null;
    return person.isConfirmed
        ? <p className="text-caption text-success-strong">confirmado</p>
        : <p className="text-caption text-info-strong">pronto para confirmar</p>;
};

export const ReviewPersonCard: React.FC<ReviewPersonCardProps> = ({ person, onOpen, onMove, disabled: isOff }) => {
    // Sem versão, uma mudança da pessoa ainda está sendo gravada.
    const disabled = isOff || !person.version;
    const isActive = person.statusId === 2;
    const canDrag = !disabled && !person.inVisit;
    // Sem `attributes`: no teclado, o caminho é o botão "Mover".
    const { listeners, setNodeRef, isDragging } = useDraggable({ id: person.id, disabled: !canDrag });
    return (
        <li
            ref={setNodeRef}
            aria-label={person.name}
            // Mouse arrasta pelo cartão todo; toque, só pela alça, para a lista rolar.
            onMouseDown={canDrag ? listeners?.onMouseDown as React.MouseEventHandler : undefined}
            className={`rounded-card border border-line bg-surface p-3 ${canDrag ? 'sm:cursor-grab' : ''} ${isDragging ? 'opacity-40' : ''}`}
        >
            <div className="flex items-start gap-2">
                {canDrag && (
                    <span
                        aria-hidden="true"
                        data-testid="drag-handle"
                        onTouchStart={listeners?.onTouchStart as React.TouchEventHandler}
                        className="material-symbols-outlined -ml-2 flex h-11 w-8 shrink-0 cursor-grab touch-none select-none items-center justify-center text-[20px] text-fg-subtle"
                    >
                        drag_indicator
                    </span>
                )}
                <button
                    type="button"
                    disabled={!person.version}
                    onClick={() => onOpen(person)}
                    aria-label={`Abrir ficha de ${person.name}`}
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                    <UserAvatar src={person.avatarUrl} name={person.name} size="sm" />
                    <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-label font-semibold text-fg">
                            <span className="truncate">{person.name}</span>
                            {person.isTeamLeader && (
                                <span role="img" aria-label="Líder" title="Líder" className="material-symbols-outlined shrink-0 text-[18px] text-brand">star</span>
                            )}
                        </span>
                        <span className="block text-caption text-fg-muted">{shiftText(person)}</span>
                        {person.isTeamLeader && (
                            <span className="block truncate text-caption text-fg-muted">
                                {`Veículo: ${person.vehicleLabel || (person.hasNoVehicle ? 'não usa' : 'definir')}`}
                            </span>
                        )}
                    </span>
                </button>
            </div>

            {(person.homeTeamId || person.inVisit || person.isAdmin || person.hasNoMobile) && (
                <div className="mt-2 flex flex-wrap gap-1">
                    {person.homeTeamId && <Tag>{`emprestado de ${person.homeTeamName || 'outra equipe'}`}</Tag>}
                    {person.inVisit && <Tag>em visita</Tag>}
                    {person.hasNoMobile && <Tag>sem celular</Tag>}
                    {person.isAdmin && <Tag>administrador</Tag>}
                </div>
            )}

            <div className="mt-2 flex items-center justify-between gap-2">
                <div className="min-w-0"><ReviewStatus person={person} /></div>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="shrink-0"
                    disabled={disabled || (isActive && person.inVisit)}
                    title={isActive && person.inVisit ? 'Em visita: só pode mudar de equipe depois de encerrar' : undefined}
                    aria-label={`${isActive ? 'Mover' : 'Ativar'} ${person.name}`}
                    onClick={() => (isActive ? onMove : onOpen)(person)}
                >
                    {isActive ? 'Mover' : 'Ativar'}
                </Button>
            </div>
        </li>
    );
};
