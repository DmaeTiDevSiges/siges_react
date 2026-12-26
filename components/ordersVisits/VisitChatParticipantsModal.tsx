import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { OrderVisitChatParticipant } from '../../types';
import { dataService } from '../../services/dataService';
import { Loading } from '../ui/Loading';
import { Modal } from '../ui/Modal';
import { SearchInput } from '../ui/SearchInput';
import { UserAvatar } from '../ui/UserAvatar';

interface Person { id: string; name: string; email?: string; avatarUrl?: string }

interface VisitChatParticipantsModalProps {
    isOpen: boolean;
    onClose: () => void;
    participants: OrderVisitChatParticipant[];
    currentUserId?: string;
    /** Pessoa sendo incluída ou removida: os botões esperam. */
    updatingUserId: string | null;
    onToggle: (userId: string) => void;
}

const ACTIVE_STATUS = '2';

/** "joao" encontra "João". */
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const byName = (a: Person, b: Person) => a.name.localeCompare(b.name, 'pt-BR');

const PersonRow: React.FC<{ person: Person; isParticipant: boolean; isUpdating: boolean; disabled: boolean; onToggle: () => void }> = ({ person, isParticipant, isUpdating, disabled, onToggle }) => (
    <li className="flex min-h-14 items-center gap-3 py-1.5">
        <UserAvatar src={person.avatarUrl} name={person.name} size="sm" />
        <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-fg">{person.name}</p>
            {person.email && <p className="truncate text-xs text-fg-muted">{person.email}</p>}
        </div>
        <button
            type="button"
            onClick={onToggle}
            disabled={disabled}
            aria-label={`${isParticipant ? 'Remover' : 'Adicionar'} ${person.name}`}
            className={`flex h-11 min-w-24 shrink-0 cursor-pointer items-center justify-center rounded-full border-y-4 border-transparent bg-clip-padding px-3.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 disabled:cursor-default disabled:opacity-60 ${isParticipant ? 'bg-surface-2 text-fg hover:text-danger' : 'bg-brand text-on-brand hover:bg-brand-strong'}`}
        >
            {isUpdating ? <Loading size="xs" /> : isParticipant ? 'Remover' : 'Adicionar'}
        </button>
    </li>
);

/** Quem recebe aviso das mensagens do chat da visita: participantes em cima, demais usuários ativos embaixo. */
export const VisitChatParticipantsModal: React.FC<VisitChatParticipantsModalProps> = ({ isOpen, onClose, participants, currentUserId, updatingUserId, onToggle }) => {
    const [search, setSearch] = useState('');
    const { data: users = [], isPending, isError, refetch } = useQuery({
        queryKey: ['users', 'visit-chat-participants'],
        queryFn: () => dataService.getUsers(),
        enabled: isOpen,
    });

    const { members, others } = useMemo(() => {
        const isMe = (id: string) => String(id) === String(currentUserId);
        const memberIds = new Set(participants.map(p => String(p.userId)));
        const term = normalize(search);
        const matches = (person: Person, fullName = '') => !term || normalize(`${person.name} ${fullName} ${person.email ?? ''}`).includes(term);
        // Vem da lista de participantes (e não da de usuários): quem foi desativado também pode ser removido.
        const fullNames = new Map(users.map(u => [String(u.id), u.nameFull]));
        return {
            members: participants
                .filter(p => !isMe(p.userId))
                .map(p => ({ id: String(p.userId), name: p.userName || 'Usuário', email: p.userEmail, avatarUrl: p.userAvatarUrl }))
                .filter(p => matches(p, fullNames.get(p.id)))
                .sort(byName),
            others: users
                .filter(u => String(u.statusId) === ACTIVE_STATUS && !isMe(u.id) && !memberIds.has(String(u.id)))
                .map(u => ({ person: { id: String(u.id), name: u.nameShort || u.nameFull || 'Usuário', email: u.email, avatarUrl: u.avatarUrl }, fullName: u.nameFull }))
                .filter(({ person, fullName }) => matches(person, fullName))
                .map(({ person }) => person)
                .sort(byName),
        };
    }, [participants, users, search, currentUserId]);

    const close = () => {
        setSearch('');
        onClose();
    };

    const group = (title: string, people: Person[], isParticipant: boolean, empty: React.ReactNode) => (
        <section aria-label={title}>
            <h3 className="py-2 text-xs font-semibold text-fg-muted">{title} ({people.length})</h3>
            {people.length === 0 ? <div className="pb-3 text-sm text-fg-muted">{empty}</div> : (
                <ul className="divide-y divide-fg/5">
                    {people.map(person => (
                        <PersonRow
                            key={person.id}
                            person={person}
                            isParticipant={isParticipant}
                            isUpdating={String(updatingUserId) === person.id}
                            disabled={updatingUserId !== null}
                            onToggle={() => onToggle(person.id)}
                        />
                    ))}
                </ul>
            )}
        </section>
    );

    return (
        <Modal isOpen={isOpen} onClose={close} title="Quem recebe avisos" maxWidth="md" compact>
            <div className="flex h-[65vh] max-h-[600px] flex-col gap-2">
                <p className="text-sm text-fg-muted">Estas pessoas são notificadas a cada nova mensagem deste chat.</p>
                <SearchInput placeholder="Buscar por nome ou e-mail" value={search} onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} />
                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                    {group('Participantes', members, true, search ? 'Nenhum participante com esse nome.' : 'Ninguém ainda. Adicione alguém da lista abaixo.')}
                    {isPending ? <div className="flex justify-center py-6"><Loading size="md" /></div>
                        : isError ? (
                            <p className="py-6 text-center text-sm text-fg-muted">
                                Não foi possível carregar os usuários.{' '}
                                <button type="button" onClick={() => refetch()} className="min-h-11 cursor-pointer font-semibold text-brand">Tentar de novo</button>
                            </p>
                        ) : group('Adicionar', others, false, search ? 'Ninguém encontrado.' : 'Todos já participam.')}
                </div>
            </div>
        </Modal>
    );
};
