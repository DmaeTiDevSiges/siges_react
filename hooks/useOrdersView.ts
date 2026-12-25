import { useState } from 'react';
import { ORDER_SORT_OPTIONS, type OrderSort } from '../utils/orderAttention';

const readSort = (key: string): OrderSort =>
    ORDER_SORT_OPTIONS.find(o => o.id === localStorage.getItem(key))?.id ?? 'urgent';

/** Visão (cartões ou lista) e ordem de cada seção nas telas de OS's e SS's. A escolha fica salva por tela. */
export const useOrdersView = (prefix: 'osdash' | 'ssdash', isV2: boolean) => {
    const [layout, setLayout] = useState<'cards' | 'list'>(() => localStorage.getItem(`${prefix}_layout`) === 'list' ? 'list' : 'cards');
    const [ssSort, setSsSort] = useState<OrderSort>(() => readSort(`${prefix}_ssSort`));
    const [osSort, setOsSort] = useState<OrderSort>(() => readSort(`${prefix}_osSort`));
    const isList = isV2 && layout === 'list';

    return {
        isList,
        ssSort,
        osSort,
        toggleLayout: () => {
            const next = isList ? 'cards' : 'list';
            setLayout(next);
            localStorage.setItem(`${prefix}_layout`, next);
        },
        changeSort: (section: 'ss' | 'os', sort: OrderSort, carousel: HTMLElement | null) => {
            (section === 'ss' ? setSsSort : setOsSort)(sort);
            localStorage.setItem(`${prefix}_${section}Sort`, sort);
            if (carousel) carousel.scrollLeft = 0; // a nova ordem começa do primeiro cartão
        },
    };
};
