import { useEffect, useRef, useState, type RefObject } from 'react';

/** Topo do visual novo: encolhe ao rolar para baixo e abre quando o conteúdo volta ao início. */

export interface ScrollMetrics {
    scrollTop: number;
    scrollHeight: number;
    clientHeight: number;
}

const COLLAPSE_AFTER = 48;
const EXPAND_UNTIL = 8;
/** Encolher aumenta a área visível: sem esta folga, a rolagem acabaria e o topo abriria de novo, tremendo. */
const MIN_SCROLL_RANGE = 240;
/** Parte mínima da tela para ser a rolagem principal (no Início, em celular pequeno, a lista tem ~44%). */
const MIN_HEIGHT_RATIO = 0.35;

export const nextCollapsed = (current: boolean, { scrollTop, scrollHeight, clientHeight }: ScrollMetrics): boolean => {
    if (current) return scrollTop > EXPAND_UNTIL;
    return scrollTop > COLLAPSE_AFTER && scrollHeight - clientHeight > MIN_SCROLL_RANGE;
};

/** `resetKey`: identifica a tela; ao mudar, o topo abre. */
export const useCollapsingHeader = (
    mainRef: RefObject<HTMLElement | null>, enabled: boolean, resetKey: string,
): boolean => {
    const [collapsed, setCollapsed] = useState(false);
    const scrollerRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        const main = mainRef.current;
        setCollapsed(false);
        scrollerRef.current = null;
        if (!main || !enabled) return;
        const lastTop = new WeakMap<HTMLElement, number>();
        const onScroll = (event: Event) => {
            const el = event.target as HTMLElement;
            const { scrollTop, scrollHeight, clientHeight } = el;
            // Lista pequena dentro da tela não conta; a que encolheu o topo sempre conta, para poder abri-lo.
            if (el !== scrollerRef.current && clientHeight < main.clientHeight * MIN_HEIGHT_RATIO) return;
            if (scrollTop === (lastTop.get(el) ?? 0)) return; // rolagem lateral
            lastTop.set(el, scrollTop);
            scrollerRef.current = el;
            setCollapsed(current => nextCollapsed(current, { scrollTop, scrollHeight, clientHeight }));
        };
        // `capture`: a rolagem interna dos painéis não sobe até o <main>.
        const options = { capture: true, passive: true };
        main.addEventListener('scroll', onScroll, options);
        return () => main.removeEventListener('scroll', onScroll, options);
    }, [mainRef, enabled, resetKey]);

    // O painel rolado saiu da tela (recarregou, trocou de visão): não haverá rolagem para abrir o topo.
    useEffect(() => {
        const main = mainRef.current;
        if (!collapsed || !main) return;
        const observer = new MutationObserver(() => {
            if (!scrollerRef.current?.isConnected) setCollapsed(false);
        });
        observer.observe(main, { childList: true, subtree: true });
        return () => observer.disconnect();
    }, [collapsed, mainRef]);

    return collapsed && enabled;
};
