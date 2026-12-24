import { contractFilterOptions, type FilterOption } from '../../utils/contractFilterOption';
import type { TreeFilterOption } from '../ui/TreeFilterModal';

/** Filtros da tela por chave (`orderTypeId`, `unitId`, …), no rascunho ou já aplicados. */
export type FilterValues = Record<string, unknown>;
export type FilterGroup = 'contractTeam' | 'place' | 'asset' | 'order';

export const FILTER_GROUP_LABELS: Record<FilterGroup, string> = {
    contractTeam: 'Contrato e equipe',
    place: 'Local',
    asset: 'Ativo',
    order: 'Ordem de serviço',
};

export interface FilterField {
    key: string;
    label: string;
    group: FilterGroup;
    kind: 'list' | 'tree' | 'text';
    /** Vazia em `text`. */
    options: (TreeFilterOption | FilterOption)[];
    /** Só aparece com este outro campo preenchido (ex.: Sub-sistema depende de Sistema). */
    parentKey?: string;
}

export interface FilterFieldsInput {
    filterSelectOptions: Record<string, any>;
    unitSubTypes: any[];
    assetTagSubOptions: any[];
    orderSubTypes: any[];
    responsibleTeamOptions: TreeFilterOption[];
    hiddenFilters?: string[];
    showMaintenancePlanFilter?: boolean;
    showDocumentFilter?: boolean;
    /** Tipo e situação do ativo (tela Ativos). */
    showAssetFilters?: boolean;
    /** Situação da unidade (tela Unidades). */
    showUnitStatusFilter?: boolean;
}

export interface FilterChip {
    key: string;
    label: string;
    value: string;
    removable: boolean;
}

/** Todas as chaves de filtro, visíveis ou não na tela. */
export const FILTER_KEYS = [
    'contractId', 'responsibleTeamId', 'orderTeamId',
    'systemParentId', 'systemId', 'unitTypeParentId', 'unitTypeId', 'unitId', 'assetTagId', 'assetTagSubId',
    'orderTypeId', 'orderTypeSubId', 'orderObjectId', 'causeReasonId', 'orderPlanId', 'maintenancePlanId', 'requestedServicesDoc',
];

/** Chaves do rascunho da tela. As opcionais só entram onde o filtro existe, para não vazarem para as outras. */
export const filterKeysFor = ({ showAssetFilters, showUnitStatusFilter }: Pick<FilterFieldsInput, 'showAssetFilters' | 'showUnitStatusFilter'>): string[] => {
    if (showAssetFilters) return [...FILTER_KEYS, 'typeId', 'statusId'];
    return showUnitStatusFilter ? [...FILTER_KEYS, 'statusId'] : FILTER_KEYS;
};

const byDescription = (list: any[] | undefined): FilterOption[] =>
    (list || []).map(opt => ({ value: String(opt.id), label: opt.description }));

/** Equipes na lista plana (com `parentId`), como a barra atual mostra. */
export const teamFilterOptions = (teams: any[] | undefined): TreeFilterOption[] =>
    (teams || []).map(opt => ({ value: String(opt.id), label: opt.name || opt.description, parentId: opt.parentId }));

/** Valor do filtro como lista de ids; vazio, nulo ou valor único também servem. */
export function toIds(value: unknown): string[] {
    const list = Array.isArray(value) ? value : [value];
    return list.filter(v => v !== null && v !== undefined && v !== '').map(String);
}

/** Filtros visíveis na tela, na ordem de exibição. `values` decide se os dependentes aparecem. */
export function buildFilterFields(input: FilterFieldsInput, values: FilterValues): FilterField[] {
    const { filterSelectOptions: o, hiddenFilters = [] } = input;
    const list = (key: string, label: string, group: FilterGroup, options: FilterOption[], parentKey?: string): FilterField =>
        ({ key, label, group, kind: 'list', options, parentKey });

    const fields: FilterField[] = [
        list('contractId', 'Contrato', 'contractTeam', contractFilterOptions(o.contracts || [])),
        { key: 'responsibleTeamId', label: 'Eq. responsável', group: 'contractTeam', kind: 'tree', options: input.responsibleTeamOptions },
        { key: 'orderTeamId', label: 'Eq. solicitante', group: 'contractTeam', kind: 'tree', options: teamFilterOptions(o.teams) },
        list('systemParentId', 'Sistema', 'place', byDescription(o.systems)),
        list('systemId', 'Sub-sistema', 'place', byDescription(o.subSystems), 'systemParentId'),
        list('unitTypeParentId', 'Tipo unidade', 'place', byDescription(o.unitTypes)),
        list('unitTypeId', 'Sub-tipo unidade', 'place', byDescription(input.unitSubTypes), 'unitTypeParentId'),
        list('unitId', 'Unidades', 'place', (o.units || []).map((opt: any) => ({ value: String(opt.id), label: opt.description_full || opt.description }))),
        list('assetTagId', 'Setores', 'place', byDescription(o.sectors)),
        list('assetTagSubId', 'Posições', 'place', byDescription(input.assetTagSubOptions), 'assetTagId'),
        list('orderTypeId', 'Tipo OS', 'order', byDescription(o.orderTypes)),
        list('orderTypeSubId', 'Sub-tipo OS', 'order', byDescription(input.orderSubTypes), 'orderTypeId'),
        list('orderObjectId', 'Finalidade', 'order', byDescription(o.orderObjects)),
        list('causeReasonId', 'Causa', 'order', byDescription(o.causeReasons)),
        list('orderPlanId', 'Plano', 'order', byDescription(o.plans)),
    ];
    if (input.showMaintenancePlanFilter) fields.push(list('maintenancePlanId', 'PMP', 'order', byDescription(o.maintenancePlans)));
    if (input.showDocumentFilter) fields.push({ key: 'requestedServicesDoc', label: 'Documento', group: 'order', kind: 'text', options: [] });

    if (input.showUnitStatusFilter) fields.push(list('statusId', 'Situação', 'place', byDescription(o.unitStatuses)));
    if (input.showAssetFilters) {
        fields.push(
            list('typeId', 'Tipo', 'asset', byDescription(o.assetTypes)),
            list('statusId', 'Situação', 'asset', byDescription(o.assetStatuses)),
        );
    }

    return fields.filter(f => !hiddenFilters.includes(f.key) && (!f.parentKey || toIds(values[f.parentKey]).length > 0));
}

const realOptions = (field: FilterField) => field.options.filter(opt => !(opt as TreeFilterOption).isGroup);

/** Ids escolhidos, sem os nós de agrupamento (empresa). */
const selectedIds = (field: FilterField, values: FilterValues): string[] => {
    const groups = new Set(field.options.filter(opt => (opt as TreeFilterOption).isGroup).map(opt => opt.value));
    return toIds(values[field.key]).filter(id => !groups.has(id));
};

/** Campos em que "todos marcados" é o jeito de não filtrar, mesmo com um item só na lista. */
const FULL_SELECTION_KEYS = ['contractId', 'systemParentId'];

const isAllSelected = (field: FilterField, ids: string[]): boolean => {
    const options = realOptions(field);
    if (options.length === 0 || (options.length === 1 && !FULL_SELECTION_KEYS.includes(field.key))) return false;
    const selected = new Set(ids);
    return options.every(opt => selected.has(opt.value));
};

/** O filtro restringe a lista? Todos os itens marcados é o mesmo que nenhum. */
export function isFieldInUse(field: FilterField, values: FilterValues): boolean {
    if (field.kind === 'text') return String(values[field.key] ?? '').trim() !== '';
    const ids = selectedIds(field, values);
    return ids.length > 0 && !isAllSelected(field, ids);
}

/** Nome do item escolhido; com vários itens (ou nome desconhecido), a quantidade. */
export function fieldValueLabel(field: FilterField, values: FilterValues): { text: string; count: number } {
    if (field.kind === 'text') {
        const text = String(values[field.key] ?? '').trim();
        return { text, count: text ? 1 : 0 };
    }
    const ids = selectedIds(field, values);
    const name = ids.length === 1 ? field.options.find(opt => opt.value === ids[0])?.label : undefined;
    return { text: name || String(ids.length), count: ids.length };
}

/** Etiquetas do que está aplicado. Contrato obrigatório aparece sempre e nunca sai pelo ✕. */
export function buildChips(fields: FilterField[], applied: FilterValues, requireContract: boolean): FilterChip[] {
    return fields.flatMap(field => {
        const inUse = isFieldInUse(field, applied);
        const isRequired = requireContract && field.key === 'contractId';
        if (!inUse && !isRequired) return [];
        const { text, count } = fieldValueLabel(field, applied);
        const value = inUse ? text : count > 0 ? 'Todos' : 'Selecione';
        return [{ key: field.key, label: field.label, value, removable: !isRequired }];
    });
}

/** Quantos filtros estão em uso (não quantos itens). */
export const countInUse = (fields: FilterField[], applied: FilterValues): number =>
    fields.filter(field => isFieldInUse(field, applied)).length;

/** Quantas etiquetas cabem na linha, reservando o "+N" só quando alguma fica de fora. */
export function fitChips(widths: number[], available: number, moreWidth: number, gap: number): number {
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
    if (total <= available) return widths.length;
    let used = moreWidth;
    let count = 0;
    for (const width of widths) {
        used += width + gap;
        if (used > available) break;
        count++;
    }
    return count;
}

/** Menor largura em que uma etiqueta encurtada ainda se entende ("Contrato: Man…"). */
const MIN_CHIP_WIDTH = 104;

/** O que mostrar no espaço que sobra. No celular, a primeira etiqueta encurta em vez de sumir. */
export function layoutChips(widths: number[], available: number, moreWidth: number, gap: number): { visible: number; showMore: boolean } {
    if (widths.every(w => w === 0)) return { visible: widths.length, showMore: false };
    let visible = fitChips(widths, available, moreWidth, gap);
    const reserved = widths.length > 1 ? moreWidth + gap : 0;
    if (visible === 0 && available - reserved >= MIN_CHIP_WIDTH) visible = 1;
    return { visible, showMore: visible < widths.length && available >= moreWidth };
}
