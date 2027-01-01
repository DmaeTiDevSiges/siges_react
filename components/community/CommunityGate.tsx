import React from 'react';
import { usePermissions } from '../../contexts/PermissionsContext';
import { EmptyState } from '../ui/EmptyState';
import { Loading } from '../ui/Loading';

/** As telas da Comunidade também abrem por endereço e pela última aba salva: a permissão é conferida aqui. */
export const CommunityGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { canView, loading } = usePermissions();
    if (canView('community')) return <>{children}</>;
    if (loading) return <Loading size="md" overlay={false} />;
    return <EmptyState icon="lock" message="Seu perfil ainda não tem acesso à Comunidade." />;
};
