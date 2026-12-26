import React from 'react';

export type AvailabilityViewMode = 'list' | 'map' | 'history';

const OPTIONS: { mode: AvailabilityViewMode; label: string; title: string; icon: string }[] = [
    { mode: 'list', label: 'Lista', title: 'Visualizar em lista', icon: 'view_list' },
    { mode: 'map', label: 'Mapa', title: 'Visualizar no mapa', icon: 'map' },
    { mode: 'history', label: 'Histórico', title: 'Visualizar o histórico diário', icon: 'history' },
];

/** Lê a opção lembrada; valor desconhecido vira lista. */
export const parseViewMode = (value: string | null): AvailabilityViewMode => OPTIONS.find(o => o.mode === value)?.mode ?? 'list';

/** Lista, Mapa ou Histórico no painel de disponibilidade. No celular mostra só os ícones. */
export const AvailabilityViewSwitcher: React.FC<{ value: AvailabilityViewMode; onChange: (mode: AvailabilityViewMode) => void }> = ({ value, onChange }) => (
    <div role="group" aria-label="Modo de visualização" className="flex bg-slate-200/50 dark:bg-white/5 p-0.5 rounded-full border border-slate-200/50 dark:border-white/10 backdrop-blur-sm shadow-sm scale-90 origin-left">
        {OPTIONS.map(({ mode, label, title, icon }) => (
            <button
                key={mode}
                type="button"
                title={title}
                aria-label={label}
                aria-pressed={value === mode}
                onClick={() => onChange(mode)}
                className={`px-2.5 py-1 rounded-full text-[9px] font-black transition-all uppercase tracking-wider flex items-center gap-1.5 ${value === mode ? 'bg-white dark:bg-slate-800 text-primary shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'}`}
            >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">{icon}</span>
                <span className="hidden sm:inline">{label}</span>
            </button>
        ))}
    </div>
);
