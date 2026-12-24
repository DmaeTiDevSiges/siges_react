import React, { useEffect, useRef, useState } from 'react';
import { splitShortcuts, type ManagementItem } from './managementNav';

/** Atalhos redondos das telas de Gestão (visual novo). Nunca rolam: o que não cabe vai para o "Mais". */

const PHONE_SLOTS = 5;
/** Abaixo disto os nomes de 5 atalhos se sobrepõem. */
const NARROW_MAX_WIDTH = 352;
const PHONE_MAX_WIDTH = 640;
const WIDE_SLOT_PX = 88;

export const getShortcutSlots = (width: number): number => {
    if (width < NARROW_MAX_WIDTH) return PHONE_SLOTS - 1;
    return width < PHONE_MAX_WIDTH ? PHONE_SLOTS : Math.floor(width / WIDE_SLOT_PX);
};

interface ManagementShortcutProps {
    icon: string;
    label: string;
    ariaLabel?: string;
    isActive?: boolean;
    onClick: () => void;
}

export const ManagementShortcut: React.FC<ManagementShortcutProps> = ({ icon, label, ariaLabel, isActive = false, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? label}
        aria-current={isActive ? 'page' : undefined}
        className="group flex min-w-0 flex-col items-center gap-1.5 cursor-pointer focus:outline-none"
    >
        <span className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform duration-150 group-active:scale-95 motion-reduce:transition-none group-focus-visible:ring-2 group-focus-visible:ring-brand/40 ${isActive ? 'bg-brand text-on-brand' : 'bg-surface text-fg'}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">{icon}</span>
        </span>
        <span className={`text-caption tracking-tight whitespace-nowrap ${isActive ? 'font-semibold text-fg' : 'text-fg-muted'}`}>{label}</span>
    </button>
);

interface ManagementShortcutsProps {
    items: ManagementItem[];
    activeId: string | null;
    onSelect: (item: ManagementItem) => void;
    onOpenMore: () => void;
}

export const ManagementShortcuts: React.FC<ManagementShortcutsProps> = ({ items, activeId, onSelect, onOpenMore }) => {
    const navRef = useRef<HTMLElement>(null);
    const [slots, setSlots] = useState(PHONE_SLOTS);

    useEffect(() => {
        const el = navRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => setSlots(getShortcutSlots(el.clientWidth)));
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    if (items.length === 0) return null;
    const { visible, hasMore } = splitShortcuts(items, slots, activeId);

    return (
        <nav
            ref={navRef}
            aria-label="Telas de Gestão"
            className="grid bg-bg px-1 sm:px-2 pt-4 pb-2"
            style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}
        >
            {visible.map(item => (
                <ManagementShortcut
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    isActive={item.id === activeId}
                    onClick={() => onSelect(item)}
                />
            ))}
            {hasMore && <ManagementShortcut icon="more_horiz" label="Mais" ariaLabel="Mais telas de Gestão" onClick={onOpenMore} />}
        </nav>
    );
};
