import React, { useState } from 'react';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useHelpGuides } from '../../hooks/useHelpGuides';
import { useOpenHelpGuide } from '../../hooks/useOpenHelpGuide';
import type { HelpGuide } from '../../types';
import { guidesForScreen } from '../../utils/helpGuides';
import { ListRow } from '../ui/ListRow';
import { Modal } from '../ui/Modal';

/** "?" do topo: abre o manual da tela ou, se houver mais de um, deixa escolher. Sem manual, não aparece. */
export const HelpButton: React.FC<{ screen: string }> = ({ screen }) => {
    const { canCreate } = usePermissions();
    const { data = [] } = useHelpGuides();
    const { open, openingId } = useOpenHelpGuide();
    const [choosing, setChoosing] = useState(false);
    const guides = guidesForScreen(data, screen, canCreate);
    if (!guides.length) return null;
    const single = guides.length === 1;
    const label = single ? `Ajuda: ${guides[0].title}` : 'Ajuda desta tela';
    const choose = (guide: HelpGuide) => {
        setChoosing(false);
        void open(guide);
    };
    return (
        <>
            <button
                type="button"
                onClick={() => single ? void open(guides[0]) : setChoosing(true)}
                aria-label={label}
                title={label}
                aria-busy={!!openingId}
                className="-mx-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
                <span aria-hidden="true" className={`material-symbols-outlined text-[24px] ${openingId ? 'animate-spin' : ''}`}>
                    {openingId ? 'progress_activity' : 'help'}
                </span>
            </button>
            <Modal isOpen={choosing} onClose={() => setChoosing(false)} title="Ajuda desta tela" cancelLabel="Fechar">
                <div className="divide-y divide-line">
                    {guides.map(guide => (
                        <ListRow
                            key={guide.id}
                            title={<span className="whitespace-normal">{guide.title}</span>}
                            subtitle={<span className="whitespace-normal">{guide.description}</span>}
                            onClick={() => choose(guide)}
                        />
                    ))}
                </div>
            </Modal>
        </>
    );
};
