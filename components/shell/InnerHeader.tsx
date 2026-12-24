import React from 'react';
import type { User } from '../../types';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { ConnectionStrip } from '../offline/ConnectionStrip';
import { HeaderIconButton, NotificationBell, ProfileButton, QualityWarning } from './headerParts';

/** Topo claro das telas internas no visual novo: voltar, ações, foto (sem voltar) e título grande embaixo. */

interface InnerHeaderProps {
    title: string;
    collapsed: boolean;
    showBackButton?: boolean;
    onBackClick?: () => void;
    onMenuClick?: () => void;
    currentUser?: Partial<User> | null;
    onProfileClick?: () => void;
    onNotificationsClick?: () => void;
    arrival?: ArrivalShow | null;
    rightAction?: React.ReactNode;
    titleRightElement?: React.ReactNode;
}

export const InnerHeader: React.FC<InnerHeaderProps> = ({
    title, collapsed, showBackButton, onBackClick, onMenuClick, currentUser,
    onProfileClick, onNotificationsClick, arrival, rightAction, titleRightElement,
}) => {
    const { isConnected: rawConnected, isLoading } = useNetworkStatus();
    const isConnected = rawConnected || isLoading;

    return (
        <header className="season-trim sticky top-0 z-20 bg-surface text-fg">
            {/* Celular: o título desce para a segunda linha; no computador e encolhido, linha única. */}
            <div className={`flex items-center gap-x-2 px-3 min-h-14 ${collapsed ? '' : 'flex-wrap py-1.5 md:flex-nowrap'}`}>
                {showBackButton && <HeaderIconButton icon="arrow_back" label="Voltar" tone="surface" onClick={onBackClick} />}
                <h1 className={`min-w-0 truncate ${collapsed ? 'flex-1 text-headline' : 'order-last w-full px-1 pb-1 text-title md:order-none md:w-auto md:flex-1 md:pb-0'}`}>
                    {title}
                </h1>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    {titleRightElement}
                    {rightAction}
                    <QualityWarning isConnected={isConnected} />
                    {currentUser && (
                        <NotificationBell count={currentUser.notificationsAmount || 0} tone="surface" onClick={onNotificationsClick} arrival={arrival} />
                    )}
                    {onMenuClick && <HeaderIconButton icon="menu" label="Abrir menu" tone="surface" onClick={onMenuClick} />}
                    {!showBackButton && currentUser && <ProfileButton user={currentUser} tone="surface" compact={collapsed} onClick={onProfileClick} />}
                </div>
            </div>
            <ConnectionStrip isConnected={isConnected} />
        </header>
    );
};
