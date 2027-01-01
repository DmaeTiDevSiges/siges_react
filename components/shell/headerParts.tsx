import React, { useEffect, useState } from 'react';
import type { User } from '../../types';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';
import { dataQualityService, type DataQualityStatus } from '../../services/core/dataQualityService';
import { DataQualityIndicator } from '../ui/DataQualityIndicator';
import { SigesLogo } from '../ui/SigesLogo';
import { UserAvatar, type UserStatus } from '../ui/UserAvatar';
import { photoNeed } from '../../utils/profilePhotoReminder';

/** Peças comuns aos topos do visual novo (HeroHeader e InnerHeader). */

const ON_HERO_BUTTON = 'text-on-hero hover:bg-white/10 active:bg-white/20 focus-visible:ring-white/60';

const isTrue = (v: unknown) => v === true || v === 1 || v === 'true';

export const getUserStatus = (u?: Partial<User> | null): UserStatus => {
    if (!u) return 'unavailable';
    if (isTrue(u.isAvailable ?? (u as any).is_available)) return 'available';
    if (isTrue(u.isOvInProgress ?? (u as any).is_ov_in_progress)) return 'busy';
    return 'unavailable';
};

/** Abaixo desta nota o indicador deixa de ter as 3 barras. */
const GOOD_QUALITY_SCORE = 67;

export const hasQualityProblem = (isConnected: boolean, { overallScore, currentMetrics }: DataQualityStatus): boolean => {
    if (!isConnected) return true;
    const notMeasured = overallScore === 0 && currentMetrics.latency === 0 && currentMetrics.bandwidth === 0;
    return !notMeasured && overallScore < GOOD_QUALITY_SCORE;
};

/** Sinal de conexão: só aparece quando há problema. */
export const QualityWarning: React.FC<{ isConnected: boolean }> = ({ isConnected }) => {
    const [status, setStatus] = useState(() => dataQualityService.getStatus());
    useEffect(() => {
        const unsubscribe = dataQualityService.subscribe(setStatus);
        return () => unsubscribe();
    }, []);
    if (!hasQualityProblem(isConnected, status)) return null;
    const label = isConnected ? `Conexão fraca, qualidade ${status.overallScore} de 100` : 'Sem conexão';
    return (
        <span role="img" aria-label={label} className="mx-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white">
            <DataQualityIndicator size="medium" showDetails={false} isConnected={isConnected} />
        </span>
    );
};

/** Logo do app no topo. Fundo branco: o azul do logo some sobre a cor da marca. */
export const HeaderLogo: React.FC<{
    alt?: string;
    /** A tela tem menu lateral: onde ele aparece (md+, ver Sidebar), o logo já está no rodapé dele. */
    hasSidebar?: boolean;
}> = ({ alt = '', hasSidebar = false }) => (
    <span className={`shrink-0 rounded-full bg-white ${hasSidebar ? 'md:hidden' : ''}`}>
        <SigesLogo className="h-9 w-9" alt={alt} />
    </span>
);

interface HeaderIconButtonProps {
    icon: string;
    label: string;
    onClick?: () => void;
    /** Animação do ícone; trocar a `iconKey` faz a animação recomeçar. */
    iconClassName?: string;
    iconKey?: string;
    /** Tamanho do ícone; precisa de `!` para vencer os 24 px do fonts.css, que está fora das camadas do Tailwind. */
    iconSize?: string;
    children?: React.ReactNode;
}

export const HeaderIconButton: React.FC<HeaderIconButtonProps> = ({ icon, label, onClick, iconClassName = '', iconKey, iconSize = 'text-[24px]', children }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className={`relative shrink-0 w-11 h-11 flex items-center justify-center rounded-full transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 ${ON_HERO_BUTTON}`}
    >
        <span key={iconKey} aria-hidden="true" className={`material-symbols-outlined ${iconSize} ${iconClassName}`}>{icon}</span>
        {children}
    </button>
);

interface NotificationBellProps {
    count: number;
    onClick?: () => void;
    /** Chegada de notificação em curso (balança o sino e pulsa o número). */
    arrival?: ArrivalShow | null;
}

/** Só aparece com avisos não lidos ou durante a chegada de um. */
export const NotificationBell: React.FC<NotificationBellProps> = ({ count, onClick, arrival }) => {
    if (count <= 0 && !arrival) return null;
    return (
        <HeaderIconButton
            icon="notifications"
            iconSize="text-[32px]!"
            label={count > 0 ? `Notificações, ${count} não lidas` : 'Notificações'}
            onClick={onClick}
            iconKey={arrival ? `bell-${arrival.key}` : 'bell'}
            iconClassName={arrival ? 'animate-notif-bell' : ''}
        >
            {count > 0 && (
                <span
                    key={arrival ? `badge-${arrival.key}` : 'badge'}
                    className={`absolute top-0.5 right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-caption font-semibold flex items-center justify-center ${arrival ? 'animate-notif-badge' : ''}`}
                >
                    {count > 99 ? '99+' : count}
                </span>
            )}
        </HeaderIconButton>
    );
};

interface ProfileButtonProps {
    user: Partial<User>;
    /** Topo encolhido: foto menor, mesma área de toque. */
    compact: boolean;
    onClick?: () => void;
}

export const ProfileButton: React.FC<ProfileButtonProps> = ({ user, compact, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={photoNeed(user) ? 'Abrir perfil. Falta a sua foto' : 'Abrir perfil'}
        className={`relative shrink-0 min-w-11 h-11 flex items-center justify-center rounded-full cursor-pointer active:scale-95 transition-transform motion-reduce:transition-none focus:outline-none focus-visible:ring-2 ${ON_HERO_BUTTON}`}
    >
        <UserAvatar
            src={user.avatarUrl}
            name={user.nameFull || 'Usuário'}
            size="sm"
            status={getUserStatus(user)}
            isOvInProgress={user.isOvInProgress}
            // Só medidas em colchetes substituem o tamanho padrão do UserAvatar.
            className={compact ? 'w-[36px] h-[36px]' : 'w-[44px] h-[44px]'}
        />
        {photoNeed(user) && (
            <span aria-hidden="true" className="absolute bottom-0 right-0 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-surface text-brand shadow-sm">
                <span className="material-symbols-outlined text-[13px]">add_a_photo</span>
            </span>
        )}
    </button>
);

/** Área que recolhe com animação. Recolhida, sai do toque, do teclado e do leitor de tela. */
export const CollapsibleArea: React.FC<{ collapsed: boolean; children: React.ReactNode }> = ({ collapsed, children }) => (
    <div
        className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}
        aria-hidden={collapsed || undefined}
        inert={collapsed}
    >
        <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
);
