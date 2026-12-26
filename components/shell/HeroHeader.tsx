import React from 'react';
import { User } from '../../types';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { ConnectionStrip } from '../offline/ConnectionStrip';
import type { HeaderFilterEntry } from '../../contexts/HeaderFilterContext';
import { HeaderIconButton, HeaderLogo, NotificationBell, ProfileButton, QualityWarning } from './headerParts';

/** Topo de Gestão no visual novo: menu de telas, logo, nome da tela, filtro (encolhido), sino e foto. Demais telas: InnerHeader. */

interface HeroHeaderProps {
    currentUser?: Partial<User> | null;
    onProfileClick?: () => void;
    onNotificationsClick?: () => void;
    arrival?: ArrivalShow | null;
    /** Nome da área: não aparece escrito, é o texto do logo para leitor de tela. */
    title: string;
    collapsed?: boolean;
    /** A tela tem menu lateral: com ele visível, o logo sai do topo. */
    hasSidebar?: boolean;
    /** Nome da tela atual, ao lado do logo. */
    screenLabel?: string;
    /** Ícone da tela atual, o mesmo do menu "Telas de Gestão". */
    screenIcon?: string;
    /** Menu à esquerda do título, abre a lista de telas. */
    onOpenScreens?: () => void;
    /** Filtro da tela: com o topo encolhido, fica ao lado do sino. */
    filter?: HeaderFilterEntry | null;
}

export const HeroHeader: React.FC<HeroHeaderProps> = ({
    currentUser, onProfileClick, onNotificationsClick, arrival,
    title, collapsed = false, hasSidebar = false, screenLabel, screenIcon, onOpenScreens, filter,
}) => {
    const { isConnected: rawConnected, isLoading: networkLoading } = useNetworkStatus();
    const isConnected = rawConnected || networkLoading;

    // Encolhido divide a linha com o filtro: fica só o nome da tela.
    const titleText = (
        <>
            {/* No celular não cabem logo, ícone e nome: o ícone da tela fica no lugar do logo. */}
            {!(collapsed && screenLabel) && (
                <span className={screenLabel && screenIcon ? 'contents max-[429px]:hidden' : 'contents'}>
                    <HeaderLogo alt={title} hasSidebar={hasSidebar} />
                </span>
            )}
            {/* Sem o logo, o nome da área continua existindo para leitor de tela. */}
            {hasSidebar && !screenLabel && <span className="sr-only max-md:hidden">{title}</span>}
            {screenLabel && screenIcon && <span aria-hidden="true" className={`material-symbols-outlined shrink-0 text-[24px] ${collapsed ? 'max-[399px]:hidden!' : ''}`}>{screenIcon}</span>}
            {screenLabel && <span className="truncate">{screenLabel}</span>}
        </>
    );

    return (
        <header className="season-trim sticky top-0 z-20 bg-hero text-on-hero">
            <div className="flex min-h-14 items-center gap-x-2 px-3">
                <h1 className={`min-w-0 flex-1 ${collapsed ? 'text-headline' : 'text-title max-[429px]:text-headline'}`}>
                    {onOpenScreens ? (
                        <button
                            type="button"
                            onClick={onOpenScreens}
                            aria-label={`${screenLabel ? `${title}, ${screenLabel}` : title}, trocar de tela`}
                            aria-haspopup="dialog"
                            className="flex h-11 max-w-full items-center gap-2 rounded-full pl-1 pr-3 transition-colors cursor-pointer hover:bg-white/10 active:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[24px]">more_vert</span>
                            {titleText}
                        </button>
                    ) : titleText}
                </h1>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    {collapsed && filter && (
                        <HeaderIconButton icon="tune" label={filter.count > 0 ? `Filtros, ${filter.count} em uso` : 'Filtros'} onClick={filter.open}>
                            {filter.count > 0 && (
                                <span className="absolute top-0.5 right-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1 text-caption font-semibold text-slate-900">
                                    {filter.count}
                                </span>
                            )}
                        </HeaderIconButton>
                    )}
                    <NotificationBell count={currentUser?.notificationsAmount || 0} onClick={onNotificationsClick} arrival={arrival} />
                    <QualityWarning isConnected={isConnected} />
                    {currentUser && <ProfileButton user={currentUser} compact={collapsed} onClick={onProfileClick} />}
                </div>
            </div>

            <ConnectionStrip isConnected={isConnected} />
        </header>
    );
};
