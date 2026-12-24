import React from 'react';
import { BottomSheet } from '../ui/BottomSheet';
import { ManagementShortcut } from './ManagementShortcuts';
import { MANAGEMENT_GROUP_LABELS, type ManagementGroup, type ManagementItem } from './managementNav';

/** Folha com todas as telas de Gestão permitidas, por grupo ("Mais" e título encolhido). */

const GROUPS = Object.keys(MANAGEMENT_GROUP_LABELS) as ManagementGroup[];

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
                                <ManagementShortcut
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
