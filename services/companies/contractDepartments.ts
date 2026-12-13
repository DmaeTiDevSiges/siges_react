/**
 * Nomes de departamento dos contratos. Departamentos ficam em `cfg_departments`,
 * tabela distinta de `cfg_companies`: ids de uma não valem na outra.
 */
export type DepartmentRow = { id: number | string; description: string | null };

export const buildDepartmentNameMap = (rows: DepartmentRow[] | null | undefined): Map<string, string> =>
    new Map((rows ?? []).filter(r => r.description).map(r => [String(r.id), r.description as string]));

export const departmentNameOf = (
    map: Map<string, string>,
    id: number | string | null | undefined,
): string | undefined => (id == null ? undefined : map.get(String(id)));

export type ClientRow = { id: number | string; name: string | null };

/** Clientes ficam em `clients` (coluna `name`); `contracts.client_id` aponta para ela. */
export const buildClientNameMap = (rows: ClientRow[] | null | undefined): Map<string, string> =>
    new Map((rows ?? []).filter(r => r.name).map(r => [String(r.id), r.name as string]));
