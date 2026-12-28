import type { Asset, AssetAttribute } from '../types';

type Option = { value: string; label: string };
const BASE_FIELDS = ['brand', 'model', 'serial'] as const;

/**
 * Marca, modelo e nº de série preenchidos como atributos do tipo de ativo, em texto,
 * para gravar também nas colunas do ativo: a busca (`searchable`) usa as colunas.
 * Atributo vazio ou opção não carregada fica de fora: a coluna mantém o valor atual.
 */
export const baseFieldsFromAttributes = (
    attributes: AssetAttribute[],
    values: Record<string, string>,
    groupOptions: Record<string, Option[]>,
): Partial<Pick<Asset, 'brand' | 'model' | 'serial'>> => {
    const result: Partial<Pick<Asset, 'brand' | 'model' | 'serial'>> = {};
    for (const field of BASE_FIELDS) {
        const attr = attributes.find(a => a.fieldKey === field);
        const value = attr && values[field];
        if (!value) continue;
        if (attr.dataType !== 'select') {
            result[field] = value;
            continue;
        }
        const options = (attr.selectOptionsGroupId ? groupOptions[attr.selectOptionsGroupId] : attr.selectOptions) as Option[] | undefined;
        const label = options?.find(o => String(o.value) === value)?.label;
        if (label) result[field] = label;
    }
    return result;
};
