import React from 'react';
import type { User } from '../../types';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { ConnectionStrip } from '../offline/ConnectionStrip';
import { HeaderIconButton, HeaderLogo, NotificationBell, ProfileButton, QualityWarning } from './headerParts';

/** Topo do Início e das telas internas no visual novo, no mesmo padrão de Gestão: voltar, logo, título, ações, sino e foto. */

/** Acima disto o título não cabe em uma linha no celular, ao lado do logo. */
const LONG_TITLE = 10;

interface InnerHeaderProps {
    title: string;
    collapsed: boolean;
    /** A tela tem menu lateral: com ele visível, o logo sai do topo. */
    hasSidebar?: boolean;
    showBackButton?: boolean;
    onBackClick?: () => void;
    onMenuClick?: () => void;
    currentUser?: Partial<User> | null;
    onProfileClick?: () => void;
    onNotificationsClick?: () => void;
    arrival?: ArrivalShow | null;
    rightAction?: React.ReactNode;
    /** Ex.: posição da equipe no ranking (Início). */
    userLeftElement?: React.ReactNode;
    titleRightElement?: React.ReactNode;
}

export const InnerHeader: React.FC<InnerHeaderProps> = ({
    title, collapsed, hasSidebar = false, showBackButton, onBackClick, onMenuClick, currentUser,
    onProfileClick, onNotificationsClick, arrival, rightAction, userLeftElement, titleRightElement,
}) => {
    const { isConnected: rawConnected, isLoading } = useNetworkStatus();
    const isConnected = rawConnected || isLoading;

    const titleStyle = collapsed ? 'truncate text-headline'
        : title.length > LONG_TITLE ? 'line-clamp-2 text-headline md:text-title' : 'truncate text-title max-[429px]:text-headline';

    return (
        <header className="season-trim sticky top-0 z-20 bg-hero text-on-hero">
            <div className="flex min-h-14 items-center gap-x-2 px-3">
                {showBackButton && <HeaderIconButton icon="arrow_back" label="Voltar" onClick={onBackClick} />}
                <HeaderLogo hasSidebar={hasSidebar} />
                <h1 className={`min-w-0 flex-1 ${titleStyle}`}>{title}</h1>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    {/* Alertas de Ativos: no escuro, o vermelho translúcido some sobre a cor da marca. */}
                    <div className="empty:hidden dark:[&>button]:bg-red-100! dark:[&>button]:text-red-700!">{titleRightElement}</div>
                    {/* As ações das telas foram feitas para fundo claro. */}
                    {rightAction && (
                        <div className="[&_button]:text-on-hero! [&_button]:hover:bg-white/10!">{rightAction}</div>
                    )}
                    {userLeftElement}
                    <QualityWarning isConnected={isConnected} />
                    {currentUser && (
                        <NotificationBell count={currentUser.notificationsAmount || 0} onClick={onNotificationsClick} arrival={arrival} />
                    )}
                    {onMenuClick && <HeaderIconButton icon="menu" label="Abrir menu" onClick={onMenuClick} />}
                    {currentUser && <ProfileButton user={currentUser} compact={collapsed} onClick={onProfileClick} />}
                </div>
            </div>
            <ConnectionStrip isConnected={isConnected} />
        </header>
    );
};
