import React, { useEffect } from 'react';
import { usePermissions } from '../../contexts/PermissionsContext';
import { Loading } from '../ui/Loading';

interface CommunityGateProps {
    /** Sem a permissão: quem abriu leva a pessoa para outra tela e explica. */
    onDenied(): void;
    children: React.ReactNode;
}

/** As telas da Comunidade também abrem por endereço e pela última aba salva: a permissão é conferida aqui. */
export const CommunityGate: React.FC<CommunityGateProps> = ({ onDenied, children }) => {
    const { canView, loading } = usePermissions();
    const isAllowed = canView('community');
    const isDenied = !isAllowed && !loading;

    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDenied muda a cada render do App
    useEffect(() => { if (isDenied) onDenied(); }, [isDenied]);

    return isAllowed ? <>{children}</> : <Loading size="md" overlay={false} />;
};
