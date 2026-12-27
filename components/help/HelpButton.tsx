import React from 'react';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useOpenHelpGuide } from '../../hooks/useOpenHelpGuide';
import { guideForScreen } from '../../utils/helpGuides';

/** "?" do topo: abre o manual da tela. Não aparece nas telas sem manual (ver `screens` em helpGuides). */
export const HelpButton: React.FC<{ screen: string }> = ({ screen }) => {
    const { canCreate } = usePermissions();
    const { open, openingId } = useOpenHelpGuide();
    const guide = guideForScreen(screen, canCreate);
    if (!guide) return null;
    const label = `Ajuda: ${guide.title}`;
    return (
        <button
            type="button"
            onClick={() => void open(guide)}
            aria-label={label}
            title={label}
            aria-busy={!!openingId}
            className="-mx-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
            <span aria-hidden="true" className={`material-symbols-outlined text-[24px] ${openingId ? 'animate-spin' : ''}`}>
                {openingId ? 'progress_activity' : 'help'}
            </span>
        </button>
    );
};
