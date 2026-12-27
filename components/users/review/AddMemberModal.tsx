import React, { useState } from 'react';
import type { ReviewPerson, ReviewTeam } from '../../../services/users/usersReviewService';
import { matchesName } from '../../../utils/usersReview';
import { Modal } from '../../ui/Modal';
import { SearchInput } from '../../ui/SearchInput';
import { ReviewOption } from './ReviewOption';

interface AddMemberModalProps {
    team: ReviewTeam;
    teams: ReviewTeam[];
    /** Todas as pessoas da empresa. */
    people: ReviewPerson[];
    onClose: () => void;
    onSelect: (person: ReviewPerson) => void;
}

/** "+ Integrante": traz para a equipe alguém de outra equipe, em análise ou inativo. */
export const AddMemberModal: React.FC<AddMemberModalProps> = ({ team, teams, people, onClose, onSelect }) => {
    const [search, setSearch] = useState('');
    const codeOf = new Map(teams.map(t => [t.id, t.code]));
    const describe = (person: ReviewPerson) => {
        if (person.statusId === 3) return 'Inativo';
        if (person.statusId === 1) return 'Em análise';
        const code = (person.teamId && codeOf.get(person.teamId)) || 'Sem equipe';
        return person.inVisit ? `${code} · em visita` : code;
    };
    const found = people
        .filter(p => !(p.statusId === 2 && p.teamId === team.id) && matchesName(p, search))
        .sort((a, b) => Number(a.statusId === 3) - Number(b.statusId === 3) || a.name.localeCompare(b.name, 'pt-BR'));

    return (
        <Modal isOpen onClose={onClose} title={`Incluir na ${team.code}`} maxWidth="md" hideCancelButton compact>
            <div className="space-y-3">
                <SearchInput placeholder="Buscar pessoa" value={search} onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} />
                {found.length === 0 && <p className="py-6 text-center text-label text-fg-muted">Ninguém encontrado</p>}
                {found.map(person => (
                    <ReviewOption
                        key={person.id}
                        icon="person"
                        label={person.name}
                        description={describe(person)}
                        disabled={person.inVisit}
                        onClick={() => onSelect(person)}
                    />
                ))}
            </div>
        </Modal>
    );
};
