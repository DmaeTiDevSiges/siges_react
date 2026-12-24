import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { IconButton } from './IconButton';

interface BottomSheetProps {
    isOpen: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    /** Nome para leitores de tela; necessário quando `title` não é texto. */
    ariaLabel?: string;
    children: React.ReactNode;
    showCloseButton?: boolean;
    height?: string;
    /** Cabeçalho baixo, sem a dica de arrastar nem divisória (visual novo). */
    compact?: boolean;
}

const SWIPE_DISMISS_THRESHOLD = 100;

export const BottomSheet: React.FC<BottomSheetProps> = ({
    isOpen,
    onClose,
    title,
    ariaLabel,
    children,
    showCloseButton = true,
    height = '92vh',
    compact = false
}) => {
    const [isAnimating, setIsAnimating] = useState(false);
    const [translateY, setTranslateY] = useState(0);
    const dragStartY = useRef<number | null>(null);
    const isDragging = useRef(false);

    useBackToClose(isOpen, onClose);

    // Esc fecha (só o de cima), foco entra na folha, Tab circula dentro e o foco volta a quem abriu
    const dialogRef = useRef<HTMLDivElement>(null);
    useDialogA11y(isOpen, onClose, dialogRef);

    useEffect(() => {
        if (isOpen) {
            setIsAnimating(true);
            document.body.style.overflow = 'hidden';
        } else {
            const timer = setTimeout(() => setIsAnimating(false), 300);
            document.body.style.overflow = 'unset';
            return () => clearTimeout(timer);
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        dragStartY.current = e.touches[0].clientY;
        isDragging.current = true;
    }, []);

    const handleTouchMove = useCallback((e: React.TouchEvent) => {
        if (!isDragging.current || dragStartY.current === null) return;
        const dy = e.touches[0].clientY - dragStartY.current;
        if (dy > 0) {
            setTranslateY(dy);
        }
    }, []);

    const handleTouchEnd = useCallback(() => {
        if (!isDragging.current) return;
        isDragging.current = false;

        if (translateY >= SWIPE_DISMISS_THRESHOLD) {
            setTranslateY(0);
            onClose();
        } else {
            setTranslateY(0);
        }
        dragStartY.current = null;
    }, [translateY, onClose]);

    if (!isOpen && !isAnimating) return null;

    return createPortal(
        <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-9999 flex items-end justify-center outline-none" role="dialog" aria-modal="true" aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}>
            {/* `starting:` = de onde a folha parte ao abrir; sem ele ela já nasce na posição final. */}
            {/* Backdrop */}
            <div
                className={`absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity duration-300 starting:opacity-0 motion-reduce:transition-none ${
                    isOpen ? 'opacity-100' : 'opacity-0'
                }`}
                onClick={onClose}
            />

            {/* Sheet Container */}
            <div
                className={`relative w-full max-w-2xl bg-slate-100 dark:bg-slate-950 rounded-t-[32px] ui-v2-sheet shadow-2xl overflow-hidden transition-transform duration-300 ease-out starting:translate-y-full motion-reduce:transition-none transform flex flex-col sheet-safe-bottom ${
                    isOpen ? 'translate-y-0' : 'translate-y-full'
                }`}
                style={{
                    height,
                    maxHeight: 'min(92vh, calc(100dvh - env(safe-area-inset-top, 0px) - 0.5rem))',
                    transform: translateY > 0 ? `translateY(${translateY}px)` : undefined,
                    transition: isDragging.current ? 'none' : undefined
                }}
            >
                {/* Drag Handle Bar */}
                <div
                    className={`flex flex-col items-center pt-3 pb-2 shrink-0 cursor-grab active:cursor-grabbing touch-none ${compact ? 'bg-bg' : ''}`}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full mb-1" />
                    {!compact && (
                        <span className="text-[9px] text-slate-400 dark:text-slate-600 font-bold uppercase tracking-widest">
                            {translateY >= SWIPE_DISMISS_THRESHOLD ? 'Solte para fechar' : 'Arraste para baixo'}
                        </span>
                    )}
                </div>

                {/* Header */}
                {(title || showCloseButton) && (
                    <div className={`flex items-center justify-between shrink-0 ${compact ? 'pl-5 pr-3 pb-1 bg-bg' : 'px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900'}`}>
                        <div className="flex-1">
                            {typeof title === 'string' ? (
                                <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight leading-none">
                                    {title}
                                </h3>
                            ) : (
                                title
                            )}
                        </div>
                        {showCloseButton && (
                            <IconButton
                                icon="close"
                                onClick={onClose}
                                variant="ghost"
                                size="sm"
                                ariaLabel="Fechar"
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-white shrink-0"
                            />
                        )}
                    </div>
                )}

                {/* Content */}
                <div className={`flex-1 overflow-y-auto no-scrollbar ${height === 'auto' ? '' : 'h-full'}`} style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
                    {children}
                </div>
            </div>
        </div>,
        document.body
    );
};
