import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../../../types';
import { dataService } from '../../../services/dataService';
import { useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { buildReviewColumns, reviewProgress, type ReviewFilter } from '../../../utils/usersReview';
import { ReviewColumn } from '../../../components/users/review/ReviewColumn';
import { Button } from '../../../components/ui/Button';
import { CountFilterChip } from '../../../components/ui/CountFilterChip';
import { Loading } from '../../../components/ui/Loading';
import { SearchInput } from '../../../components/ui/SearchInput';
import { Select } from '../../../components/ui/Select';

export const usersReviewKey = (companyId?: string) => ['users-review', companyId ?? 'own'];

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
            <div className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-24 sm:snap-none">
                {columns.map(column => (
                    <ReviewColumn
                        key={column.id}
                        column={column}
                        onOpenPerson={() => undefined}
                        onMovePerson={() => undefined}
                        onAddMember={column.kind === 'team' && column.acceptsDrop ? () => undefined : undefined}
                        onConfirmTeam={column.kind === 'team' && column.acceptsDrop && filter !== 'confirmed' ? () => undefined : undefined}
                        disabled={disabled}
                    />
                ))}
            </div>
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
        </div>
    );
};
