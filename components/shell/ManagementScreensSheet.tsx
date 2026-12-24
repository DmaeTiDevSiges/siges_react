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
        className="group flex min-w-0 flex-col items-center gap-1.5 cursor-pointer focus:outline-none"
    >
        <span className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform duration-150 group-active:scale-95 motion-reduce:transition-none group-focus-visible:ring-2 group-focus-visible:ring-brand/40 ${isActive ? 'bg-brand text-on-brand' : 'bg-surface text-fg'}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">{icon}</span>
        </span>
        <span className={`text-caption tracking-tight whitespace-nowrap ${isActive ? 'font-semibold text-fg' : 'text-fg-muted'}`}>{label}</span>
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
        ariaLabel="Telas de Gestão"
        title={<h2 className="text-headline text-fg">Telas de Gestão</h2>}
    >
        <div className="space-y-6 bg-bg px-4 py-5">
            {GROUPS.map(group => {
                const groupItems = items.filter(i => i.group === group);
                if (groupItems.length === 0) return null;
                const label = MANAGEMENT_GROUP_LABELS[group];
                return (
                    <section key={group} aria-label={label}>
                        <h3 className="mb-3 text-label text-fg-muted">{label}</h3>
                        <div className="grid grid-cols-3 gap-y-4 sm:grid-cols-5">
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
