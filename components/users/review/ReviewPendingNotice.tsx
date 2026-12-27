import React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../../../types';
import { usersReviewKey } from '../../../hooks/useUsersReviewActions';
import { dataService } from '../../../services/dataService';
import { reviewProgress } from '../../../utils/usersReview';
import { ListRow } from '../../ui/ListRow';

/** Só o administrador da empresa: o super precisa escolher a empresa na própria tela. */
const isCompanyAdmin = (user?: User | null) => user?.isAdmin === true && !user.isAdminSuper;

/** Quem ainda não foi confirmado ou teve a confirmação vencida. Sem resposta do banco, 0. */
const usePendingCount = (): number => {
    const { data } = useQuery({
        queryKey: usersReviewKey(),
        queryFn: () => dataService.getUsersReviewBoard(undefined),
        refetchOnMount: 'always',
    });
    const { total, confirmed } = reviewProgress(data?.people ?? []);
    return total - confirmed;
};

const pendingText = (count: number) => `${count} ${count === 1 ? 'pessoa' : 'pessoas'} para revisar`;

const Notice: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
    const count = usePendingCount();
    if (!count) return null;
    return (
        <div className="shrink-0 px-4 pb-3">
            <ListRow
                icon="fact_check"
                iconClassName="bg-warning-soft text-warning-strong"
                title={pendingText(count)}
                subtitle="Abrir a Revisão da equipe"
                onClick={onOpen}
                className="rounded-card bg-surface"
            />
        </div>
    );
};

const Badge: React.FC = () => {
    const count = usePendingCount();
    if (!count) return null;
    return (
        <span role="img" aria-label={pendingText(count)} className="min-w-6 rounded-full bg-warning-soft px-2 py-0.5 text-center text-label font-semibold text-warning-strong">
            {count}
        </span>
    );
};

/** Cartão no topo do Meu Painel que leva o administrador à Revisão da equipe. */
export const ReviewPendingNotice: React.FC<{ currentUser?: User | null; onOpen: () => void }> = ({ currentUser, onOpen }) =>
    isCompanyAdmin(currentUser) ? <Notice onOpen={onOpen} /> : null;

/** Número de pendentes no item "Revisão da equipe" de Ajustes. */
export const ReviewPendingBadge: React.FC<{ currentUser?: User | null }> = ({ currentUser }) =>
    isCompanyAdmin(currentUser) ? <Badge /> : null;
