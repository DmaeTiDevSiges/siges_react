import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useUiVersion } from '../../contexts/UiVersionContext';

/** Estilo Novo: seta redonda sobre a borda da lista, só quando há mais para aquele lado. Não ocupa linha própria. */
const FloatingArrow: React.FC<{ direction: 'up' | 'down'; onClick: () => void }> = ({ direction, onClick }) => (
    <div className={`pointer-events-none absolute inset-x-0 z-10 flex justify-center from-surface to-transparent ${direction === 'up' ? 'top-0 bg-linear-to-b pb-4' : 'bottom-0 bg-linear-to-t pt-4'}`}>
        <button
            type="button"
            aria-label={direction === 'up' ? 'Rolar para cima' : 'Rolar para baixo'}
            onClick={onClick}
            className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-surface-2 text-fg shadow-md hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
            <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{direction === 'up' ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}</span>
        </button>
    </div>
);

const ArrowButton: React.FC<{ direction: 'up' | 'down'; disabled: boolean; onClick: () => void }> = ({ direction, disabled, onClick }) => (
    <button
        type="button"
        aria-label={direction === 'up' ? 'Rolar para cima' : 'Rolar para baixo'}
        disabled={disabled}
        onClick={onClick}
        className="shrink-0 w-10 h-8 ml-auto flex items-center justify-center rounded-lg bg-primary/10 text-primary hover:bg-primary/20 active:scale-95 transition-all disabled:opacity-30 disabled:pointer-events-none"
    >
        <span aria-hidden="true" className="material-symbols-outlined text-[22px]">
            {direction === 'up' ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
        </span>
    </button>
);

/**
 * Lista rolável sem barra de rolagem: setas à direita, acima e abaixo, só quando o conteúdo não cabe.
 * `header` fica fixo acima da lista, com a seta para cima à direita dele.
 * Roda do mouse, toque e teclado continuam rolando. `className` vai na área que rola (altura máxima, layout).
 */
export const ArrowScrollArea: React.FC<{ className?: string; header?: React.ReactNode; children: React.ReactNode }> = ({ className = '', header, children }) => {
    const { isV2 } = useUiVersion();
    const areaRef = useRef<HTMLDivElement>(null);
    const [canScrollUp, setCanScrollUp] = useState(false);
    const [canScrollDown, setCanScrollDown] = useState(false);

    const measure = useCallback(() => {
        const el = areaRef.current;
        if (!el) return;
        // 1px de folga: com zoom, scrollTop é fracionário e não chega exatamente ao fim.
        setCanScrollUp(el.scrollTop > 1);
        setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    }, []);

    // A cada renderização: a busca muda a quantidade de itens.
    useEffect(measure);

    useEffect(() => {
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [measure]);

    const scrollPage = (sign: 1 | -1) => {
        const el = areaRef.current;
        el?.scrollBy({ top: sign * el.clientHeight * 0.8, behavior: 'smooth' });
    };

    if (isV2) {
        return (
            <div className="flex flex-col gap-1">
                {header}
                <div className="relative">
                    {canScrollUp && <FloatingArrow direction="up" onClick={() => scrollPage(-1)} />}
                    <div ref={areaRef} onScroll={measure} className={`overflow-y-auto no-scrollbar ${className}`}>
                        {children}
                    </div>
                    {canScrollDown && <FloatingArrow direction="down" onClick={() => scrollPage(1)} />}
                </div>
            </div>
        );
    }

    const hasOverflow = canScrollUp || canScrollDown;

    return (
        <div className="flex flex-col gap-1">
            {(header || hasOverflow) && (
                <div className="flex items-center gap-2">
                    {header && <div className="flex-1 min-w-0">{header}</div>}
                    {hasOverflow && (
                        <ArrowButton direction="up" disabled={!canScrollUp} onClick={() => scrollPage(-1)} />
                    )}
                </div>
            )}
            <div ref={areaRef} onScroll={measure} className={`overflow-y-auto no-scrollbar ${className}`}>
                {children}
            </div>
            {hasOverflow && <ArrowButton direction="down" disabled={!canScrollDown} onClick={() => scrollPage(1)} />}
        </div>
    );
};
