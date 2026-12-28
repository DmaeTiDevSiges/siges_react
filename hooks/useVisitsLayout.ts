import { useState } from 'react';
import { useMediaQuery } from './useMediaQuery';

const STORAGE_KEY = 'visitsdash_layout';

/** Visão de Gestão > Visitas. A lista só existe onde as colunas cabem (1280 px); abaixo disso, sempre cartões. */
export const useVisitsLayout = () => {
    const canUseList = useMediaQuery('(min-width: 1280px)');
    const [layout, setLayout] = useState<'cards' | 'list'>(() => localStorage.getItem(STORAGE_KEY) === 'list' ? 'list' : 'cards');
    return {
        canUseList,
        isList: canUseList && layout === 'list',
        toggleLayout: () => {
            const next = layout === 'list' ? 'cards' : 'list';
            setLayout(next);
            localStorage.setItem(STORAGE_KEY, next);
        },
    };
};
