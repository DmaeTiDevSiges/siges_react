import React from 'react';
import { UserJobCode } from '../ui/UserJobCode';
import { User } from '../../types';
import type { UserStatus } from '../ui/UserAvatar';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { ConnectionStrip } from '../offline/ConnectionStrip';
import { useUiVersion } from '../../contexts/UiVersionContext';
import type { HeaderFilterEntry } from '../../contexts/HeaderFilterContext';
import { CollapsibleArea, HeaderIconButton, NotificationBell, ProfileButton, QualityWarning, getUserStatus } from './headerParts';

/**
 * Topo na cor da marca do visual novo (v2). Sem `title` é o Início (saudação e situação);
 * com `title` é Gestão. As demais telas usam o InnerHeader (ver Layout).
 */

interface HeroHeaderProps {
    currentUser?: Partial<User> | null;
    onProfileClick?: () => void;
    onNotificationsClick?: () => void;
    arrival?: ArrivalShow | null;
    /** Ex.: badge de gamificação. */
    userLeftElement?: React.ReactNode;
    /** Ex.: modal de histórico de gamificação. */
    titleRightElement?: React.ReactNode;
    title?: string;
    collapsed?: boolean;
    /** Início: nome mostrado na linha única. */
    collapsedTitle: string;
    /** Gestão: nome da tela atual, ao lado do título. */
    screenLabel?: string;
    /** Gestão: menu à esquerda do título, abre a lista de telas. */
    onOpenScreens?: () => void;
    /** Filtro da tela: com o topo encolhido, fica ao lado do sino. */
    filter?: HeaderFilterEntry | null;
}

const STATUS_LABEL: Record<UserStatus, string> = {
    available: 'Disponível',
    busy: 'Em atendimento',
    unavailable: 'Indisponível',
};

const STATUS_DOT: Record<UserStatus, string> = {
    available: 'bg-green-400',
    busy: 'bg-amber-300',
    unavailable: 'bg-white/50',
};

const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
};

export const HeroHeader: React.FC<HeroHeaderProps> = ({
    currentUser, onProfileClick, onNotificationsClick, arrival, userLeftElement, titleRightElement,
    title, collapsed = false, collapsedTitle, screenLabel, onOpenScreens, filter,
}) => {
    const { isConnected: rawConnected, isLoading: networkLoading } = useNetworkStatus();
    const isConnected = rawConnected || networkLoading;
    const { hideValues, toggleHideValues } = useUiVersion();

    const isHome = title === undefined;
    const status = getUserStatus(currentUser);
    const firstName = (currentUser?.nameFull || '').trim().split(/\s+/)[0] || '';

    // Encolhido divide a linha com o filtro: fica só o nome da tela.
    const titleText = (
        <>
            {!(collapsed && screenLabel) && <span className="shrink-0">{title}</span>}
            {screenLabel && <span className="truncate">{screenLabel}</span>}
        </>
    );

    return (
        <header className="season-trim sticky top-0 z-20 bg-hero text-on-hero">
            <div className="flex min-h-14 items-center gap-x-2 px-3">
                <div className="flex shrink-0 items-center gap-2 empty:hidden">
                    {userLeftElement}
                    {titleRightElement}
                </div>
                {isHome ? collapsed && (
                    <h1 className="min-w-0 flex-1 truncate text-headline">{collapsedTitle}</h1>
                ) : (
                    <h1 className={`min-w-0 flex-1 ${collapsed ? 'text-headline' : 'text-title max-[379px]:text-headline'}`}>
                        {onOpenScreens ? (
                            <button
                                type="button"
                                onClick={onOpenScreens}
                                aria-label={`${screenLabel ? `${title}, ${screenLabel}` : title}, trocar de tela`}
                                aria-haspopup="dialog"
                                className="flex h-11 max-w-full items-center gap-2 rounded-full pl-1 pr-3 transition-colors cursor-pointer hover:bg-white/10 active:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[24px]">more_horiz</span>
                                {titleText}
                            </button>
                        ) : titleText}
                    </h1>
                )}
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    {isHome && (
                        <HeaderIconButton
                            icon={hideValues ? 'visibility_off' : 'visibility'}
                            label={hideValues ? 'Mostrar valores' : 'Ocultar valores'}
                            tone="hero"
                            onClick={toggleHideValues}
                        />
                    )}
                    {collapsed && filter && (
                        <HeaderIconButton icon="tune" label={filter.count > 0 ? `Filtros, ${filter.count} em uso` : 'Filtros'} tone="hero" onClick={filter.open}>
                            {filter.count > 0 && (
                                <span className="absolute top-0.5 right-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1 text-caption font-semibold text-slate-900">
                                    {filter.count}
                                </span>
                            )}
                        </HeaderIconButton>
                    )}
                    <NotificationBell count={currentUser?.notificationsAmount || 0} tone="hero" onClick={onNotificationsClick} arrival={arrival} />
                    <QualityWarning isConnected={isConnected} />
                    {currentUser && <ProfileButton user={currentUser} tone="hero" compact={collapsed} onClick={onProfileClick} />}
                </div>
            </div>

            {isHome && (
                <CollapsibleArea collapsed={collapsed}>
                    <div className="px-4 pt-3 pb-5">
                        <h1 className="text-title">
                            {greeting()}{firstName ? `, ${firstName}` : ''}
                        </h1>
                        <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-black/15 px-3 py-1 text-label">
                            <span className={`w-2 h-2 rounded-full ${STATUS_DOT[status]}`} />
                            {STATUS_LABEL[status]}
                        </div>
                        <UserJobCode userId={currentUser?.id} className="mt-1 text-on-hero! dark:text-on-hero!" />
                    </div>
                </CollapsibleArea>
            )}

            <ConnectionStrip isConnected={isConnected} />
        </header>
    );
};
