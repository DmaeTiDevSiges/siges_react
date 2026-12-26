import React, { useEffect, useRef } from 'react';

interface Tab {
    id: string;
    label: string;
    /** Quantidade ao lado do nome; zero ou ausente não aparece. */
    count?: number;
    /** `warning` = pede uma ação (ex.: orçamento em análise). */
    countTone?: 'neutral' | 'warning';
    /** O que a quantidade significa, para o leitor de tela (ex.: "em análise"). */
    countLabel?: string;
}

interface TabsBarProps {
    tabs: (Tab | string)[];
    activeTab: string;
    onTabChange: (tabId: string) => void;
    className?: string;
    leftContent?: React.ReactNode;
}

const COUNT_TONE = {
    neutral: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200',
    warning: 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300',
};

/** Abas de seção: sublinhado sobre uma linha de base. Setas, Home e End trocam de aba. */
export const TabsBar: React.FC<TabsBarProps> = ({ tabs, activeTab, onTabChange, className = '', leftContent }) => {
    const normalizedTabs: Tab[] = tabs.map(t => typeof t === 'string' ? { id: t, label: t } : t);
    const activeIndex = normalizedTabs.findIndex(t => t.id === activeTab);
    const scrollRef = useRef<HTMLDivElement>(null);
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);

    // Traz a aba ativa para a parte visível. Só rola a barra: scrollIntoView mexeria também na página.
    useEffect(() => {
        const bar = scrollRef.current;
        const button = buttons.current[activeIndex];
        if (!bar || !button || bar.scrollWidth <= bar.clientWidth) return;
        const barBox = bar.getBoundingClientRect();
        const box = button.getBoundingClientRect();
        bar.scrollLeft += box.left + box.width / 2 - (barBox.left + barBox.width / 2);
    }, [activeIndex, normalizedTabs.length]);

    const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
        const last = normalizedTabs.length - 1;
        const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
            : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
                : event.key === 'Home' ? 0
                    : event.key === 'End' ? last : null;
        if (next === null) return;
        event.preventDefault();
        buttons.current[next]?.focus();
        onTabChange(normalizedTabs[next].id);
    };

    return (
        <div ref={scrollRef} className={`flex items-center min-w-0 no-scrollbar overflow-x-auto border-b border-slate-200 dark:border-slate-800 ${className}`}>
            {leftContent && <div className="flex-shrink-0 mr-4">{leftContent}</div>}
            <div role="tablist" className="flex items-center gap-2 sm:gap-4">
                {normalizedTabs.map((tab, index) => {
                    const active = index === activeIndex;
                    return (
                        <button
                            key={tab.id}
                            ref={el => { buttons.current[index] = el; }}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            tabIndex={index === Math.max(activeIndex, 0) ? 0 : -1}
                            onClick={() => onTabChange(tab.id)}
                            onKeyDown={event => handleKeyDown(event, index)}
                            className={`relative flex min-h-[44px] flex-shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-t-lg px-2 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 ${active
                                ? 'font-bold text-primary'
                                : 'font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                }`}
                        >
                            {tab.label}
                            {!!tab.count && (
                                <>
                                    <span aria-hidden="true" className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${COUNT_TONE[tab.countTone ?? 'neutral']}`}>
                                        {tab.count}
                                    </span>
                                    <span className="sr-only">{`(${[tab.count, tab.countLabel].filter(Boolean).join(' ')})`}</span>
                                </>
                            )}
                            {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-primary" />}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
