import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import { Button } from '../ui/Button';
import { Loading } from '../ui/Loading';
import { Select } from '../ui/Select';
import { GroupEditorModal } from './GroupEditorModal';
import { MembersChecklist } from './MembersChecklist';

/** O grupo escolhido em "Quem pode ver" e quem dele vai ver esta publicação. */
export const useGroupAudience = (enabled: boolean) => {
    const query = useQuery({ queryKey: ['community', 'groups'], queryFn: () => dataService.getCommunityGroups(), enabled });
    const [groupId, setGroupId] = useState('');
    const [hiddenIds, setHiddenIds] = useState<string[]>([]);
    const group = query.data?.find(g => g.id === groupId);
    const viewerIds = (group?.people ?? []).filter(p => p.alwaysSees || !hiddenIds.includes(p.id)).map(p => p.id);
    return {
        query, groupId, group, hiddenIds, setHiddenIds, viewerIds,
        select: (id: string) => {
            setGroupId(id);
            setHiddenIds([]);
        },
        /** O que impede de publicar para o grupo, ou null. */
        problem: !group ? 'Escolha um grupo.' : !viewerIds.length ? 'Escolha pelo menos uma pessoa do grupo.' : null,
    };
};

interface GroupPickerProps {
    choice: ReturnType<typeof useGroupAudience>;
    disabled?: boolean;
}

export const GroupPicker: React.FC<GroupPickerProps> = ({ choice, disabled }) => {
    const { query, groupId, group, hiddenIds, setHiddenIds, select } = choice;
    const [editing, setEditing] = useState<'new' | 'current' | null>(null);

    if (query.isError && !query.data) {
        return (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-label text-danger-strong">
                Não foi possível listar os grupos.
                <Button type="button" size="sm" variant="ghost" onClick={() => void query.refetch()}>Tentar de novo</Button>
            </div>
        );
    }
    if (!query.data) return <Loading size="sm" />;

    return (
        <div className="space-y-2">
            {query.data.length > 0
                ? <Select label="Grupo" placeholder="Escolha um grupo" options={query.data.map(g => ({ value: g.id, label: g.name }))} value={group ? groupId : ''} disabled={disabled} onChange={e => select(e.target.value)} />
                : <p className="text-label text-fg-muted">Você ainda não tem grupos.</p>}
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" className="h-11" disabled={disabled} onClick={() => setEditing('new')}>Novo grupo</Button>
                {group && <Button type="button" size="sm" variant="ghost" className="h-11" disabled={disabled} onClick={() => setEditing('current')}>Editar grupo</Button>}
            </div>
            {group && (group.people.length
                ? <MembersChecklist label="Pessoas do grupo" people={group.people} hiddenIds={hiddenIds} onChange={setHiddenIds} disabled={disabled} />
                : <p className="text-label text-fg-muted">Ninguém deste grupo tem acesso à Comunidade agora.</p>)}
            {editing && (
                <GroupEditorModal
                    group={editing === 'current' ? group : undefined}
                    onClose={() => setEditing(null)}
                    onSaved={id => { if (id !== groupId) select(id); setEditing(null); }}
                    onDeleted={() => { select(''); setEditing(null); }}
                />
            )}
        </div>
    );
};
