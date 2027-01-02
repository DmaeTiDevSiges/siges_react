import React, { useState } from 'react';
import type { CommunityAudience, CommunityPerson } from '../../types/community';
import { CommunityPills } from './CommunityPills';
import { GroupPicker, useGroupAudience } from './GroupPicker';
import { PeoplePicker } from './PeoplePicker';

/** COMPANY e TEAM não são mais oferecidos: só existem em postagens antigas. */
const OPTIONS: { value: CommunityAudience; label: string }[] = [
    { value: 'ALL', label: 'Público' }, { value: 'PRIVATE', label: 'Privado' }, { value: 'GROUP', label: 'Grupo' },
];
/** O mesmo limite do banco (migration 20261322). */
const MAX_PRIVATE_PEOPLE = 200;
/** Quem modera vê o que não é público (fc_community_can_view): quem posta precisa saber antes. */
const NOTICES: Partial<Record<CommunityAudience, string>> = {
    PRIVATE: 'Só você e as pessoas escolhidas veem. Administradores só veem se alguém denunciar.',
    GROUP: 'Administradores também podem ver esta postagem.',
};

/** Quem pode ver a postagem. `enabled` false = não busca nada. */
export const useAudienceChoice = (enabled: boolean) => {
    const [audience, setAudience] = useState<CommunityAudience>(OPTIONS[0].value);
    const [people, setPeople] = useState<CommunityPerson[]>([]);
    const group = useGroupAudience(enabled && audience === 'GROUP');
    const visibleUserIds = audience === 'GROUP' ? group.viewerIds : people.map(p => p.id);
    return {
        enabled, audience, setAudience, people, setPeople, group,
        /** Para publicar e para a busca do @. */
        target: audience === 'ALL' ? { audience } : { audience, visibleUserIds },
        /** O que impede de publicar, ou null. */
        problem: audience === 'GROUP' ? group.problem
            : audience !== 'PRIVATE' ? null
            : !people.length ? 'Escolha quem vai ver a postagem.'
            : people.length > MAX_PRIVATE_PEOPLE ? 'Escolha até 200 pessoas.' : null,
        reset: () => {
            setAudience(OPTIONS[0].value);
            setPeople([]);
            group.select('');
        },
    };
};

interface AudiencePickerProps {
    choice: ReturnType<typeof useAudienceChoice>;
    onChange?: () => void;
    disabled?: boolean;
}

export const AudiencePicker: React.FC<AudiencePickerProps> = ({ choice, onChange, disabled }) => {
    const { enabled, audience, setAudience, people, setPeople, group } = choice;
    return (
        <div className="flex flex-col gap-2">
            <CommunityPills label="Quem pode ver" options={OPTIONS} value={audience} disabled={disabled} onChange={next => { setAudience(next); onChange?.(); }} />
            {NOTICES[audience] && <p className="text-label text-fg-muted">{NOTICES[audience]}</p>}
            {enabled && audience === 'PRIVATE' && (
                <PeoplePicker label="Para quem" countLabel={count => (count === 1 ? '1 pessoa vai ver' : `${count} pessoas vão ver`)} removeFrom="da postagem" searchOnType chosen={people} disabled={disabled} onChange={next => { setPeople(next); onChange?.(); }} />
            )}
            {enabled && audience === 'GROUP' && <GroupPicker choice={group} disabled={disabled} />}
        </div>
    );
};
