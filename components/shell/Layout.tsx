import React from 'react';
import { Header } from './Header';
import { NotificationArrivalToast } from '../notifications/NotificationArrivalToast';
import { useNotificationArrival } from '../../hooks/useNotificationArrival';
import { HeroHeader } from './HeroHeader';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { UserProfileHeader } from '../ui/UserProfileHeader';
import { Loading } from '../ui/Loading';
import { ScrollToTopButton } from '../ui/ScrollToTopButton';
import { AppNoticeTicker } from '../appNotices/AppNoticeTicker';
import { AppTipBanner } from '../appTips/AppTipBanner';
import { AIAssistantBubble } from '../ai/AIAssistantBubble';
import { User } from '../../types';

interface LayoutProps {
  children: React.ReactNode;
  title: string;
  onMenuClick?: () => void;
  showBackButton?: boolean;
  onBackClick?: () => void;
  rightAction?: React.ReactNode;
  currentUser?: Partial<User> | null;
  showUserHeader?: boolean;
  onProfileClick?: () => void;
  onNotificationsClick?: () => void;
  onStatusChange?: (isAvailable: boolean, ovIdInProgress: string) => Promise<void>;
  userLeftElement?: React.ReactNode;
  sidebar?: React.ReactNode;
  hidePadding?: boolean;
  tabNavigation?: React.ReactNode;
  hideHeaderBorder?: boolean;
  isDashboard?: boolean;
  loading?: boolean;
  loadingText?: string;
  titleRightElement?: React.ReactNode;
  hideHeader?: boolean;
  dashboard?: string;
  currentScreen?: string;
}

export const Layout: React.FC<LayoutProps> = ({
  children,
  title,
  onMenuClick,
  showBackButton,
  onBackClick,
  rightAction,
  currentUser,
  showUserHeader = true,
  onProfileClick,
  onNotificationsClick,
  onStatusChange,
  userLeftElement,
  sidebar,
  hidePadding = false,
  tabNavigation,
  hideHeaderBorder,
  isDashboard = false,
  loading = false,
  loadingText,
  titleRightElement,
  hideHeader = false,
  dashboard,
  currentScreen
}) => {
  const mainRef = React.useRef<HTMLElement>(null);
  const arrival = useNotificationArrival();
  const { isV2 } = useUiVersion();
  // Visual novo: a home usa o topo "hero" na cor da marca.
  const useHero = isV2 && currentScreen === 'dashboard';

  // Scroll to top when title changes (likely a navigation)
  React.useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [title]);

  return (
    <div className="flex h-screen w-full bg-background-light dark:bg-background-dark overflow-hidden relative safe-area-left safe-area-right">
      {sidebar}

      <div className="flex flex-col flex-1 min-w-0">
        {!hideHeader && (
          <div className={`safe-area-top ${useHero ? 'bg-hero' : 'bg-surface-light dark:bg-card-dark'}`}>
            <div className="w-full">
              {useHero ? (
                <HeroHeader
                  collapsedTitle={title}
                  currentUser={currentUser}
                  onProfileClick={onProfileClick}
                  onNotificationsClick={onNotificationsClick}
                  userLeftElement={userLeftElement}
                  titleRightElement={titleRightElement}
                />
              ) : (
              <Header
                title={title}
                onMenuClick={onMenuClick}
                showBackButton={showBackButton}
                onBackClick={onBackClick}
                currentUser={showUserHeader ? currentUser : null}
                onStatusChange={onStatusChange}
                onNotificationsClick={onNotificationsClick}
                arrival={arrival}
                onProfileClick={onProfileClick}
                rightAction={rightAction}
                userLeftElement={userLeftElement}
                tabNavigation={tabNavigation}
                hideBorder={hideHeaderBorder}
                titleRightElement={titleRightElement}
              />
              )}
            </div>
            <AppNoticeTicker dashboard={dashboard} />
            {currentScreen && currentUser?.id && (
                <AppTipBanner
                    screenKey={currentScreen}
                    userId={Number(currentUser.id)}
                    userCompanyId={currentUser.companyId ? Number(currentUser.companyId as string) || null : null}
                    userDepartmentId={currentUser.departmentId ? Number(currentUser.departmentId as string) || null : null}
                    userProfileId={currentUser.profileId ? Number(currentUser.profileId as string) || null : null}
                />
            )}
        </div>
        )}

        {/* Chip de chegada de notificação: abaixo do header, encostado na margem direita */}
        <div className="relative h-0 z-40 pointer-events-none">
          <div className="absolute right-0 top-2">
            <NotificationArrivalToast arrival={arrival} onClick={onNotificationsClick} />
          </div>
        </div>

        <main ref={mainRef} className={`flex-1 min-w-0 ${isDashboard ? 'overflow-hidden' : 'overflow-y-auto overflow-x-hidden'} no-scrollbar ${hidePadding ? 'pb-0 md:pb-0' : 'pb-[var(--bottom-nav-h,calc(4.5rem+env(safe-area-inset-bottom,0px)))] md:pb-6'} relative`}>
          {loading && (
            <div className="absolute inset-0 z-[50] bg-white/40 dark:bg-slate-900/40 backdrop-blur-sm flex items-center justify-center transition-all duration-300">
              <Loading size="md" text={loadingText} />
            </div>
          )}
          <div className={`w-full h-full transition-opacity duration-300 ${loading ? 'opacity-20 pointer-events-none' : 'opacity-100'}`}>
            {children}
          </div>
          {!isDashboard && <ScrollToTopButton scrollContainerRef={mainRef} />}
          {/* <AIAssistantBubble currentScreen={currentScreen} /> */}
        </main>
      </div>
    </div>
  );
};
