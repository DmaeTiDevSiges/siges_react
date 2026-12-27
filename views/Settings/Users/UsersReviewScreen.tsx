import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import type { User } from '../../../types';
import { dataService } from '../../../services/dataService';
import { useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { useUsersReviewActions, usersReviewKey, type ReviewLeftOut } from '../../../hooks/useUsersReviewActions';
import type { ReviewPerson } from '../../../services/users/usersReviewService';
import {
    buildReviewColumns, leavesTeamWithoutLeader, leftOutText, pendingOfTeam, resolveDrop, reviewProgress,
    type ReviewColumn as ReviewColumnData, type ReviewFilter,
} from '../../../utils/usersReview';
import { AddMemberModal } from '../../../components/users/review/AddMemberModal';
import { MovePersonModal } from '../../../components/users/review/MovePersonModal';
import { ReviewColumn } from '../../../components/users/review/ReviewColumn';
import { ReviewPersonSheet } from '../../../components/users/review/ReviewPersonSheet';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { CountFilterChip } from '../../../components/ui/CountFilterChip';
import { Loading } from '../../../components/ui/Loading';
import { Modal } from '../../../components/ui/Modal';
import { SearchInput } from '../../../components/ui/SearchInput';
import { Select } from '../../../components/ui/Select';

const Message: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="flex flex-col items-center gap-4 px-4 py-12 text-center text-body text-fg-muted">{children}</div>
);

/** Ajustes › Revisão da equipe: o administrador confere e confirma os dados de cada pessoa. */
export const UsersReviewScreen: React.FC<{ currentUser: User }> = ({ currentUser }) => {
    const { isConnected } = useNetworkStatus();
    const isSuper = currentUser.isAdminSuper === true;
    const [selectedCompanyId, setSelectedCompanyId] = useState('');
    const [filter, setFilter] = useState<ReviewFilter>('pending');
    const [search, setSearch] = useState('');
    // Administrador comum: o banco usa a empresa dele.
    const companyId = isSuper ? selectedCompanyId : undefined;
    const isReady = !isSuper || !!selectedCompanyId;

    const { data: companies = [] } = useQuery({
        queryKey: ['companies', 'for-jobs'],
        queryFn: () => dataService.getCompanies(),
        enabled: isSuper,
    });
    const { data: board, error, isFetching, refetch } = useQuery({
        queryKey: usersReviewKey(companyId),
        queryFn: () => dataService.getUsersReviewBoard(companyId),
        enabled: isReady,
        refetchOnMount: 'always',
    });

    const actions = useUsersReviewActions(companyId);
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [moving, setMoving] = useState<ReviewPerson | null>(null);
    const [addingTo, setAddingTo] = useState<ReviewColumnData | null>(null);
    /** Mudança que deixa a equipe sem líder, à espera de confirmação. */
    const [leaderMove, setLeaderMove] = useState<{ person: ReviewPerson; teamId: string } | null>(null);
    const [inactivating, setInactivating] = useState<ReviewPerson | null>(null);
    const [sheet, setSheet] = useState<{ person: ReviewPerson; teamId?: string } | null>(null);
    const [leftOut, setLeftOut] = useState<ReviewLeftOut[]>([]);
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 100, tolerance: 8 } }),
    );

    const columns = useMemo(() => (board ? buildReviewColumns(board, filter, search) : []), [board, filter, search]);
    const progress = reviewProgress(board?.people ?? []);
    const activeCount = board?.people.filter(p => p.statusId === 2).length ?? 0;
    const chips: { id: ReviewFilter; label: string; count: number }[] = [
        { id: 'pending', label: 'Pendentes', count: progress.total - progress.confirmed },
        { id: 'confirmed', label: 'Confirmados', count: progress.confirmed },
        { id: 'all', label: 'Todos', count: activeCount },
    ];
    const isEmpty = !!board && board.teams.length === 0 && board.people.length === 0;
    const disabled = !isConnected;

    const dragging = board?.people.find(p => p.id === draggingId) ?? null;
    const teamCode = (teamId: string | null) => board?.teams.find(t => t.id === teamId)?.code ?? '';

    const openPerson = (person: ReviewPerson, teamId?: string) => setSheet({ person, teamId });
    // Acompanha o quadro recarregado; quem saiu da empresa mantém a ficha, com a mensagem do banco.
    const sheetPerson = sheet && (board?.people.find(p => p.id === sheet.person.id) ?? sheet.person);
    /** Arraste, "Mover" e "+ Integrante" passam por aqui. */
    const moveTo = (person: ReviewPerson, teamId: string) => {
        setMoving(null);
        setAddingTo(null);
        if (person.statusId !== 2) { openPerson(person, teamId); return; }
        if (board && person.teamId !== teamId && leavesTeamWithoutLeader(board, person)) setLeaderMove({ person, teamId });
        else void actions.move(person, teamId);
    };
    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        setDraggingId(null);
        const person = board?.people.find(p => p.id === String(active.id));
        const target = over && columns.find(c => c.id === String(over.id));
        if (!person || !target || disabled) return;
        const result = resolveDrop(person, target);
        if (result === 'move' || result === 'activate') moveTo(person, target.id);
        else if (result === 'inactivate') setInactivating(person);
    };
    const confirmTeam = async (column: ReviewColumnData) => {
        if (board) setLeftOut(await actions.confirm(pendingOfTeam(board, column.id)));
    };

    const renderBoard = () => {
        if (!isReady) return <Message>Selecione uma empresa.</Message>;
        if (!board) {
            if (!error || isFetching) return <div className="flex justify-center py-12"><Loading size="md" /></div>;
            return (
                <Message>
                    <p>{(error instanceof Error && error.message) || 'Não foi possível carregar a equipe.'}</p>
                    <Button type="button" variant="secondary" onClick={() => void refetch()}>Tentar de novo</Button>
                </Message>
            );
        }
        if (isEmpty) return <Message>Nenhuma equipe cadastrada nesta empresa.</Message>;
        return (
            <DndContext
                sensors={sensors}
                collisionDetection={pointerWithin}
                onDragStart={({ active }) => setDraggingId(String(active.id))}
                onDragCancel={() => setDraggingId(null)}
                onDragEnd={handleDragEnd}
            >
                <div className={`flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-24 ${dragging ? '' : 'snap-x snap-mandatory sm:snap-none'}`}>
                    {columns.map(column => {
                        const isOpenTeam = column.kind === 'team' && column.acceptsDrop;
                        return (
                            <ReviewColumn
                                key={column.id}
                                column={column}
                                onOpenPerson={person => openPerson(person)}
                                onMovePerson={setMoving}
                                onAddMember={isOpenTeam ? setAddingTo : undefined}
                                onConfirmTeam={isOpenTeam && filter !== 'confirmed' ? confirmTeam : undefined}
                                canConfirm={isOpenTeam && !actions.isPending && pendingOfTeam(board, column.id).length > 0}
                                drop={dragging ? resolveDrop(dragging, column) : undefined}
                                disabled={disabled}
                            />
                        );
                    })}
                </div>
                {createPortal(
                    <DragOverlay zIndex={1000}>
                        {dragging && (
                            <div className="w-[260px] rounded-card border border-brand bg-surface p-3 text-label font-semibold text-fg shadow-xl">{dragging.name}</div>
                        )}
                    </DragOverlay>,
                    document.body,
                )}
            </DndContext>
        );
    };

    return (
        <div className="flex h-full flex-col bg-bg">
            <div className="space-y-3 p-4">
                {isSuper && (
                    <Select pill aria-label="Empresa" value={selectedCompanyId} onChange={e => setSelectedCompanyId(e.target.value)}>
                        <option value="">Selecione uma empresa...</option>
                        {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
                    </Select>
                )}
                {board && !isEmpty && (
                    <>
                        <p className="text-label text-fg-muted">{`${progress.confirmed} de ${progress.total} confirmados`}</p>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                            <div className="no-scrollbar flex gap-3 overflow-x-auto pt-2">
                                {chips.map(chip => (
                                    <CountFilterChip
                                        key={chip.id}
                                        label={chip.label}
                                        count={chip.count}
                                        isSelected={filter === chip.id}
                                        onClick={() => setFilter(chip.id)}
                                        memoryKey={`users-review-${chip.id}`}
                                    />
                                ))}
                            </div>
                            <SearchInput
                                containerClassName="flex-1"
                                placeholder="Buscar pessoa"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                onClear={() => setSearch('')}
                            />
                        </div>
                    </>
                )}
                {disabled && <p role="status" className="text-label text-warning-strong">Sem internet. Conecte-se para alterar a equipe.</p>}
            </div>
            {renderBoard()}

            {moving && board && (
                <MovePersonModal
                    person={moving}
                    teams={board.teams}
                    onClose={() => setMoving(null)}
                    onSelect={teamId => moveTo(moving, teamId)}
                    onInactivate={() => { setInactivating(moving); setMoving(null); }}
                />
            )}
            {addingTo?.team && board && (
                <AddMemberModal
                    team={addingTo.team}
                    teams={board.teams}
                    people={board.people}
                    onClose={() => setAddingTo(null)}
                    onSelect={person => moveTo(person, addingTo.id)}
                />
            )}
            {sheet && sheetPerson && board && (
                <ReviewPersonSheet
                    key={sheet.person.id}
                    person={sheetPerson}
                    people={board.people}
                    teams={board.teams}
                    companyId={isSuper ? selectedCompanyId : currentUser.companyId}
                    initialTeamId={sheet.teamId}
                    onClose={() => setSheet(null)}
                    onSaved={actions.reload}
                />
            )}
            {leaderMove && (
                <Modal
                    isOpen
                    onClose={() => setLeaderMove(null)}
                    title={`Mover ${leaderMove.person.name}`}
                    type="warning"
                    message={`${teamCode(leaderMove.person.teamId)} ficará sem líder.`}
                    confirmLabel="Mover mesmo assim"
                    onConfirm={() => { void actions.move(leaderMove.person, leaderMove.teamId); setLeaderMove(null); }}
                />
            )}
            <ConfirmDeleteModal
                isOpen={!!inactivating}
                onClose={() => setInactivating(null)}
                onConfirm={() => { if (inactivating) void actions.inactivate(inactivating); setInactivating(null); }}
                title="Inativar pessoa"
                description={inactivating && board && (
                    `${inactivating.name} passará para Inativos.${leavesTeamWithoutLeader(board, inactivating) ? ` ${teamCode(inactivating.teamId)} ficará sem líder.` : ''}`
                )}
                confirmText="INATIVAR"
            />
            {leftOut.length > 0 && (
                <Modal isOpen onClose={() => setLeftOut([])} title="Ainda não confirmados" maxWidth="md" compact>
                    <ul className="space-y-2 text-body text-fg">
                        {leftOut.map(({ person, missing }) => <li key={person.id}>{`${person.name}: ${leftOutText(missing)}`}</li>)}
                    </ul>
                </Modal>
            )}
        </div>
    );
};
