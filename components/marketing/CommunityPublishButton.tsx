import React from 'react';
import { useCommunityRules } from '../../hooks/useCommunityRules';
import { Button } from '../ui/Button';

/** Publicar na Comunidade exige o aceite das regras dela. Separado para só consultar o aceite nesse canal. */
export const CommunityPublishButton: React.FC<{ disabled: boolean; loading: boolean; onPublish: () => void }> = ({ disabled, loading, onPublish }) => {
    const rules = useCommunityRules();
    return (
        <>
            <Button size="sm" className="h-11 px-3! sm:px-4!" loading={loading} disabled={disabled} onClick={() => rules.requireAcceptance(onPublish)}>Publicar na Comunidade</Button>
            {rules.modal}
        </>
    );
};
