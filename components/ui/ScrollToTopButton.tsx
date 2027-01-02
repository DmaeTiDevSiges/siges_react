import React from 'react';
import { FiChevronUp } from 'react-icons/fi';

interface ScrollToTopButtonProps {
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  /** A tela tem botão flutuante de criar no mesmo canto: sobe para não cobri-lo. */
  aboveFab?: boolean;
}

export const ScrollToTopButton: React.FC<ScrollToTopButtonProps> = ({ scrollContainerRef, aboveFab = false }) => {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      setVisible(container.scrollTop > 300);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [scrollContainerRef]);

  const scrollToTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!visible) return null;

  return (
    <button
      onClick={scrollToTop}
      className={`fixed ${aboveFab
        ? 'bottom-[calc(var(--bottom-nav-h,calc(4.5rem+env(safe-area-inset-bottom,0px)))+5.25rem)] right-[1.875rem] md:bottom-[5.75rem]'
        : 'bottom-[calc(var(--bottom-nav-h,calc(4.5rem+env(safe-area-inset-bottom,0px)))+1rem)] right-4 md:bottom-8 md:right-6'} z-40 w-11 h-11 rounded-full bg-primary text-white shadow-lg flex items-center justify-center transition-all duration-300 hover:scale-110 hover:shadow-xl active:scale-95`}
      aria-label="Voltar ao topo"
    >
      <FiChevronUp className="w-5 h-5" />
    </button>
  );
};
