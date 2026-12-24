import React from 'react';
import { BottomSheet } from '../ui/BottomSheet';
import { MANAGEMENT_GROUP_LABELS, type ManagementGroup, type ManagementItem } from './managementNav';

/** Folha com todas as telas de Gestão permitidas, por grupo (menu do título). */

const GROUPS = Object.keys(MANAGEMENT_GROUP_LABELS) as ManagementGroup[];

interface ScreenButtonProps {
    icon: string;
    label: string;
    isActive?: boolean;
    onClick: () => void;
}

const ScreenButton: React.FC<ScreenButtonProps> = ({ icon, label, isActive = false, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-current={isActive ? 'page' : undefined}
        className="group flex min-w-0 flex-col items-center gap-1.5 py-2 cursor-pointer focus:outline-none"
    >
        <span className={`w-12 h-12 rounded-full flex items-center justify-center transition duration-150 group-active:scale-90 motion-reduce:transition-none group-focus-visible:ring-2 group-focus-visible:ring-brand/40 ${isActive ? 'bg-brand text-on-brand' : 'bg-brand/10 text-brand group-hover:bg-brand/20'}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">{icon}</span>
        </span>
        <span className={`text-caption tracking-tight whitespace-nowrap ${isActive ? 'font-semibold text-brand' : 'text-fg'}`}>{label}</span>
    </button>
);

interface ManagementScreensSheetProps {
    isOpen: boolean;
    onClose: () => void;
    items: ManagementItem[];
    activeId: string | null;
    onSelect: (item: ManagementItem) => void;
}

export const ManagementScreensSheet: React.FC<ManagementScreensSheetProps> = ({ isOpen, onClose, items, activeId, onSelect }) => (
    <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        height="auto"
        compact
        ariaLabel="Telas de Gestão"
        title={<h2 className="text-headline text-fg">Telas de Gestão</h2>}
    >
        <div className="space-y-4 bg-bg px-4 pt-2 pb-5">
            {GROUPS.map(group => {
                const groupItems = items.filter(i => i.group === group);
                if (groupItems.length === 0) return null;
                const label = MANAGEMENT_GROUP_LABELS[group];
                return (
                    <section key={group} aria-label={label}>
                        <h3 className="mb-2 ml-1 text-label text-fg-muted">{label}</h3>
                        <div className="grid grid-cols-4 rounded-2xl bg-surface px-1 py-2 max-[351px]:grid-cols-3 sm:grid-cols-6">
                            {groupItems.map(item => (
                                <ScreenButton
                                    key={item.id}
                                    icon={item.icon}
                                    label={item.label}
                                    isActive={item.id === activeId}
                                    onClick={() => {
                                        onClose();
                                        onSelect(item);
                                    }}
                                />
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    </BottomSheet>
);
