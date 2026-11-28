import type { AssetTagSubPosition } from '../types';

/**
 * Opções do campo "Sub posição": "Nenhuma" + as ativas, por código. A escolhida
 * continua na lista mesmo inativa ou excluída, para não sumir da tela.
 */
export const subPositionOptions = (
    list: AssetTagSubPosition[],
    selected?: { id?: string; code?: string },
): { value: string; label: string }[] => {
    const toOption = (item: AssetTagSubPosition) => ({ value: item.id, label: `${item.code} - ${item.description}` });
    const options = list.filter(i => i.isAvailable).sort((a, b) => a.code.localeCompare(b.code)).map(toOption);

    if (selected?.id && !options.some(o => o.value === selected.id)) {
        const inactive = list.find(i => i.id === selected.id);
        options.push(inactive ? toOption(inactive) : { value: selected.id, label: selected.code || selected.id });
    }

    return [{ value: '', label: 'Nenhuma' }, ...options];
};
