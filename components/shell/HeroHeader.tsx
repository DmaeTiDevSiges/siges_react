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
    /** Nome mostrado na linha única. */
    collapsedTitle: string;
    /** Gestão: o título encolhido abre a lista de telas. */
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
    title, collapsed = false, collapsedTitle, onOpenScreens, filter,
}) => {
    const { isConnected: rawConnected, isLoading: networkLoading } = useNetworkStatus();
    const isConnected = rawConnected || networkLoading;
    const { hideValues, toggleHideValues } = useUiVersion();

    const isHome = title === undefined;
    const status = getUserStatus(currentUser);
    const firstName = (currentUser?.nameFull || '').trim().split(/\s+/)[0] || '';

    return (
        <header className="season-trim sticky top-0 z-20 bg-hero text-on-hero">
            {/* Celular: o título desce para a segunda linha; no computador e encolhido, linha única. */}
            <div className={`flex items-center gap-x-2 px-3 min-h-14 ${collapsed || isHome ? '' : 'flex-wrap py-2 md:flex-nowrap'}`}>
                <div className="flex shrink-0 items-center gap-2">
                    {currentUser && <ProfileButton user={currentUser} tone="hero" compact={collapsed} onClick={onProfileClick} />}
                    {userLeftElement}
                    {titleRightElement}
                </div>
                {collapsed ? (
                    <h1 className="min-w-0 flex-1 text-headline">
                        {onOpenScreens ? (
                            <button
                                type="button"
                                onClick={onOpenScreens}
                                aria-label={`${collapsedTitle}, trocar de tela`}
                                className="flex h-11 max-w-full items-center gap-1 rounded-full pr-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                            >
                                <span className="truncate">{collapsedTitle}</span>
                                <span aria-hidden="true" className="material-symbols-outlined text-[24px]">expand_more</span>
                            </button>
                        ) : (
                            <span className="block truncate">{collapsedTitle}</span>
                        )}
                    </h1>
                ) : !isHome && (
                    <h1 className="order-last w-full truncate px-1 pt-2 pb-1 text-title md:order-none md:w-auto md:flex-1 md:py-0">{title}</h1>
                )}
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    <HeaderIconButton
                        icon={hideValues ? 'visibility_off' : 'visibility'}
                        label={hideValues ? 'Mostrar valores' : 'Ocultar valores'}
                        tone="hero"
                        onClick={toggleHideValues}
                    />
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
