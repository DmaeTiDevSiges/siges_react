import { createContext } from 'react';

/** Filtro da tela atual, mostrado no topo quando ele encolhe. */
export interface HeaderFilterEntry {
    count: number;
    open: () => void;
}

interface HeaderFilterContextValue {
    /** Topo encolhido e com o botão de filtro à mostra: a linha de filtros pode se recolher. */
    collapsed: boolean;
    setEntry: (entry: HeaderFilterEntry | null) => void;
}

/** Liga a barra de filtros ao topo sem que um conheça o outro. O Layout provê; fora dele, nada acontece. */
export const HeaderFilterContext = createContext<HeaderFilterContextValue>({ collapsed: false, setEntry: () => {} });
