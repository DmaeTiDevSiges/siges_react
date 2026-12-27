import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../services/dataService';
import type { ReviewBoard, ReviewMissing, ReviewPerson } from '../services/users/usersReviewService';
import { applyMove } from '../utils/usersReview';

export const usersReviewKey = (companyId?: string) => ['users-review', companyId ?? 'own'];

export interface ReviewLeftOut {
    person: ReviewPerson;
    missing: ReviewMissing[];
}

const showError = (error: unknown) =>
    toast.error((error instanceof Error && error.message) || 'Não foi possível salvar. Tente de novo.');

/** Gravações da revisão da equipe. O banco decide; ao terminar, o quadro é recarregado. */
export const useUsersReviewActions = (companyId?: string) => {
    const queryClient = useQueryClient();
    const queryKey = usersReviewKey(companyId);
    const mutationKey = ['users-review-action', companyId ?? 'own'];
    const updateBoard = (change: (board: ReviewBoard) => ReviewBoard) =>
        queryClient.setQueryData<ReviewBoard>(queryKey, board => board && change(board));
    // Com outra gravação em andamento, recarregar agora traria a posição antiga dela: a última recarrega.
    const reload = () => {
        if (queryClient.isMutating({ mutationKey }) <= 1) void queryClient.invalidateQueries({ queryKey });
    };

    const move = useMutation({
        mutationKey,
        mutationFn: ({ person, teamId }: { person: ReviewPerson; teamId: string }) => dataService.moveUserReview(person.id, teamId, person.version),
        onMutate: async ({ person, teamId }) => {
            await queryClient.cancelQueries({ queryKey });
            updateBoard(board => applyMove(board, person.id, teamId));
        },
        onSuccess: (version, { person }) => {
            updateBoard(board => ({ ...board, people: board.people.map(p => (p.id === person.id ? { ...p, version } : p)) }));
        },
        // Só a pessoa recusada volta: outra mudança feita no meio continua valendo.
        onError: (error, { person }) => {
            updateBoard(board => ({ ...board, people: board.people.map(p => (p.id === person.id ? person : p)) }));
            showError(error);
        },
        onSettled: reload,
    });
    const inactivate = useMutation({
        mutationKey,
        mutationFn: (person: ReviewPerson) => dataService.inactivateUserReview(person.id),
        onSuccess: (_, person) => { toast.success(`${person.name} passou para Inativos`); },
        onError: showError,
        onSettled: reload,
    });
    const confirm = useMutation({
        mutationKey,
        mutationFn: (people: ReviewPerson[]) => dataService.confirmUsersReview(people.map(p => p.id)),
        onSuccess: results => {
            const count = results.filter(r => r.isConfirmed).length;
            if (count) toast.success(count === 1 ? '1 pessoa confirmada' : `${count} pessoas confirmadas`);
        },
        onError: showError,
        onSettled: reload,
    });

    return {
        /** Recarrega o quadro (depois de gravar pela ficha). */
        reload: () => { void queryClient.invalidateQueries({ queryKey }); },
        /** Falso quando o banco recusou (a mensagem já foi mostrada). */
        move: (person: ReviewPerson, teamId: string): Promise<boolean> =>
            move.mutateAsync({ person, teamId }).then(() => true, () => false),
        inactivate: (person: ReviewPerson): Promise<boolean> =>
            inactivate.mutateAsync(person).then(() => true, () => false),
        /** Devolve quem ficou de fora, com o que falta. */
        confirm: (people: ReviewPerson[]): Promise<ReviewLeftOut[]> =>
            confirm.mutateAsync(people).then(
                results => results.filter(r => !r.isConfirmed).flatMap(r => {
                    const person = people.find(p => p.id === r.userId);
                    return person ? [{ person, missing: r.missing }] : [];
                }),
                () => [],
            ),
        isPending: inactivate.isPending || confirm.isPending,
    };
};
