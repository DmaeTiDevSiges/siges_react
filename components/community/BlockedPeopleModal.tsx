import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import type { CommunityPerson } from '../../types/community';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { Skeleton } from '../ui/Skeleton';
import { UserAvatar } from '../ui/UserAvatar';
import { getPersonDetails } from './PeopleSuggestions';

export const BlockedPeopleModal: React.FC<{ isOpen: boolean; onClose(): void }> = ({ isOpen, onClose }) => {
    const client = useQueryClient();
    const [savingId, setSavingId] = useState<string | null>(null);
    const { data: people, isLoading, error, refetch } = useQuery({
        queryKey: ['community', 'blocked'],
        queryFn: () => dataService.getCommunityBlocked(),
        enabled: isOpen,
    });

    const unblock = async (person: CommunityPerson) => {
        setSavingId(person.id);
        try {
            await dataService.setCommunityBlock(person.id, false);
            toast.success(`Você desbloqueou ${person.name}.`);
            await client.invalidateQueries({ queryKey: ['community'] });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível desbloquear. Tente de novo.');
        } finally {
            setSavingId(null);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Pessoas bloqueadas" compact>
            {isLoading && <Skeleton count={2} height={48} variant="rectangular" />}
            {error && !people && <EmptyState icon="cloud_off" message={error.message} action={{ label: 'Tentar de novo', onClick: () => void refetch() }} />}
            {people?.length === 0 && <EmptyState icon="block" message="Você não bloqueou ninguém" />}
            <ul className="flex flex-col gap-3">
                {people?.map(person => (
                    <li key={person.id} className="flex items-center gap-3">
                        <UserAvatar src={person.avatarUrl ?? undefined} name={person.name} size="xs" visitOpen={false} />
                        <span className="min-w-0 flex-1 text-left">
                            <span className="block truncate text-label text-fg">{person.name}</span>
                            <span className="block truncate text-caption text-fg-muted">{getPersonDetails(person)}</span>
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-11 shrink-0"
                            aria-label={`Desbloquear ${person.name}`}
                            loading={savingId === person.id}
                            disabled={savingId !== null}
                            onClick={() => unblock(person)}
                        >
                            Desbloquear
                        </Button>
                    </li>
                ))}
            </ul>
        </Modal>
    );
};
