import React from 'react';
import { Skeleton } from '../../ui/Skeleton';

export interface CentralPanel {
    id: string;
    label: string;
    /** `undefined` = carregando; `null` = não carregou. */
    value?: string | null;
    /** O que o número conta: "em aberto". */
    hint: string;
}

/** Bloco "Todos os painéis": o número principal de cada tela de Gestão, que também é o atalho para ela. */
export const CentralPanels: React.FC<{ panels: CentralPanel[]; onOpen: (id: string) => void }> = ({ panels, onOpen }) => {
    if (panels.length === 0) return null;
    // No computador, no máximo duas linhas equilibradas.
    const columns = panels.length <= 7 ? panels.length : Math.ceil(panels.length / 2);
    return (
        <section aria-label="Todos os painéis" className="flex flex-col gap-3">
            <h2 className="text-headline text-fg">Todos os painéis</h2>
            <div
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-[repeat(var(--painel-colunas),minmax(0,1fr))]"
                style={{ '--painel-colunas': columns } as React.CSSProperties}
            >
                {panels.map(panel => (
                    <button
                        key={panel.id}
                        type="button"
                        onClick={() => onOpen(panel.id)}
                        className="flex min-w-0 cursor-pointer flex-col gap-0.5 rounded-2xl bg-surface px-4 py-3.5 text-left transition-colors hover:bg-brand-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                        <span className="text-label text-brand-strong">{panel.label}</span>
                        {panel.value === undefined ? <Skeleton count={2} /> : (
                            <>
                                <span className="text-headline font-bold tabular-nums text-fg">{panel.value ?? '—'}</span>
                                <span className="text-label font-normal text-fg-muted">{panel.value === null ? 'não carregou' : panel.hint}</span>
                            </>
                        )}
                    </button>
                ))}
            </div>
        </section>
    );
};
