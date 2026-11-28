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

type DbId = number | string | null | undefined;

export interface SubPositionMovementRow {
    before_tag_sub_position_id?: DbId;
    after_tag_sub_position_id?: DbId;
    before_unit_asset_tag_id?: DbId;
    after_unit_asset_tag_id?: DbId;
}

/**
 * O que a aprovação de uma movimentação grava na sub posição do ativo. Grava o
 * destino (inclusive vazio) se ela mudou ou se o Setor / Posição mudou; senão
 * não toca — relatório anterior à funcionalidade não apaga o valor do ativo.
 */
export const subPositionMovementUpdate = (r: SubPositionMovementRow): { tag_sub_position_id?: number | null } => {
    const text = (v: DbId) => (v === null || v === undefined ? '' : String(v));
    const after = text(r.after_tag_sub_position_id);
    const tagChanged = !!text(r.after_unit_asset_tag_id) && text(r.after_unit_asset_tag_id) !== text(r.before_unit_asset_tag_id);
    if (!tagChanged && after === text(r.before_tag_sub_position_id)) return {};
    return { tag_sub_position_id: after ? Number(after) : null };
};

/**
 * Sub posição de destino ao copiar o relatório de outro ativo. Ela distingue
 * ativos da mesma posição (válvula na SUC x na REC): se a origem não a trocou e
 * o destino da cópia é o Setor / Posição em que o ativo já está, ele mantém a
 * própria. Troca feita na origem é copiada.
 */
export const copiedSubPosition = (source: SubPositionMovementRow, target: SubPositionMovementRow): DbId => {
    const text = (v: DbId) => (v === null || v === undefined ? '' : String(v));
    const sourceChanged = text(source.after_tag_sub_position_id) !== text(source.before_tag_sub_position_id);
    const destinationTag = text(source.after_unit_asset_tag_id);
    const staysInPlace = !destinationTag || destinationTag === text(target.before_unit_asset_tag_id);
    return !sourceChanged && staysInPlace ? target.before_tag_sub_position_id : source.after_tag_sub_position_id;
};
