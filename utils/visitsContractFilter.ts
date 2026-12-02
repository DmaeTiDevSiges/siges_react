/**
 * Dashboard de visitas: um contrato por vez. Escolhe o id a usar a partir do filtro atual
 * (que pode vir de um filtro salvo antes, com vários contratos) e da lista disponível.
 * Mantém o primeiro id atual ainda válido; senão, o primeiro da lista; sem lista, null.
 */
export const pickSingleContractId = (current: unknown, contracts: { id: string | number }[]): string | null => {
    const available = contracts.map(c => String(c.id));
    if (available.length === 0) return null;
    const currentIds = Array.isArray(current)
        ? current.map(String)
        : current !== undefined && current !== null && current !== '' ? [String(current)] : [];
    return currentIds.find(id => available.includes(id)) ?? available[0];
};
