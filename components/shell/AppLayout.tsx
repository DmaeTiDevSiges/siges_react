import React from 'react';
import { usePermissions } from '../../contexts/PermissionsContext';
import { Layout, type LayoutProps } from './Layout';
import { getManagementItems, type ManagementItem } from './managementNav';

/** Layout do App: resolve as telas de Gestão permitidas (o App fica acima do PermissionsProvider). */

interface AppLayoutProps extends Omit<LayoutProps, 'management'> {
    /** Só nas telas de Gestão com o visual novo ligado. */
    managementNav?: { activeId: string | null; isAdminSuper: boolean; onSelect: (item: ManagementItem) => void };
}

export const AppLayout: React.FC<AppLayoutProps> = ({ managementNav, ...layoutProps }) => {
    const { canView } = usePermissions();
    const management = managementNav && {
        items: getManagementItems(canView, managementNav.isAdminSuper),
        activeId: managementNav.activeId,
        onSelect: managementNav.onSelect,
    };
    return <Layout {...layoutProps} management={management} />;
};
