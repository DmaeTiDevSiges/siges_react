import React from 'react';
import type { ReviewPerson, ReviewTeam } from '../../../services/users/usersReviewService';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { ReviewOption } from './ReviewOption';

interface MovePersonModalProps {
    person: ReviewPerson;
    teams: ReviewTeam[];
    onClose: () => void;
    onSelect: (teamId: string) => void;
    onInactivate: () => void;
}

/** Alternativa ao arraste, para celular e teclado: troca de equipe, empréstimo e inativação. */
export const MovePersonModal: React.FC<MovePersonModalProps> = ({ person, teams, onClose, onSelect, onInactivate }) => {
    const current = teams.find(t => t.id === person.teamId);
    const home = person.homeTeamId ? teams.find(t => t.id === person.homeTeamId && t.isAvailable) : undefined;
    const options = teams.filter(t => t.isAvailable && t.id !== person.teamId);

    return (
        <Modal isOpen onClose={onClose} title={`Mover ${person.name}`} maxWidth="md" hideCancelButton compact>
            <div className="space-y-4">
                {current && <p className="text-label text-fg-muted">{`Equipe atual: ${current.code}`}</p>}

                {person.homeTeamId && (
                    <div className="space-y-2">
                        {current?.isAvailable && (
                            <ReviewOption icon="check" label={`Tornar definitivo em ${current.code}`} description="Encerra o empréstimo" onClick={() => onSelect(current.id)} />
                        )}
                        {home && <ReviewOption icon="undo" label={`Devolver a ${home.name}`} description="Equipe de origem" onClick={() => onSelect(home.id)} />}
                    </div>
                )}

                <div className="space-y-2">
                    <h4 className="text-label font-semibold text-fg">Mover para a equipe</h4>
                    {options.length === 0 && <p className="text-label text-fg-muted">Nenhuma outra equipe ativa.</p>}
                    {options.map(team => (
                        <ReviewOption key={team.id} label={team.code} description={team.name} onClick={() => onSelect(team.id)} />
                    ))}
                </div>

                {!person.isSelf && (
                    <Button type="button" variant="danger" fullWidth onClick={onInactivate}>Inativar</Button>
                )}
            </div>
        </Modal>
    );
};
