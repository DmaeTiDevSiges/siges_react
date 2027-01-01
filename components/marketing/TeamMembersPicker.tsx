import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import { MembersChecklist } from '../community/MembersChecklist';
import { Button } from '../ui/Button';
import { Loading } from '../ui/Loading';

/** Integrantes da minha equipe com acesso à Comunidade, menos eu. */
export const useCommunityTeam = (enabled: boolean) =>
    useQuery({ queryKey: ['community', 'team'], queryFn: () => dataService.getCommunityTeam(), enabled });

interface TeamMembersPickerProps {
    /** Quem foi desmarcado: não vê a publicação. */
    hiddenIds: string[];
    onChange: (hiddenIds: string[]) => void;
}

/** Escolhe quem da equipe vê a publicação. */
export const TeamMembersPicker: React.FC<TeamMembersPickerProps> = ({ hiddenIds, onChange }) => {
    const { data: people, isError, refetch } = useCommunityTeam(true);

    if (isError) {
        return (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-label text-danger-strong">
                Não foi possível listar a equipe.
                <Button size="sm" variant="ghost" onClick={() => void refetch()}>Tentar de novo</Button>
            </div>
        );
    }
    if (!people) return <Loading size="sm" />;
    if (!people.length) return <p className="text-label text-fg-muted">Ninguém mais da sua equipe tem acesso à Comunidade.</p>;

    return <MembersChecklist label="Integrantes da equipe" people={people} hiddenIds={hiddenIds} onChange={onChange} />;
};
