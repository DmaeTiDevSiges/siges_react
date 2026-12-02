/**
 * Arquivar visitas em lote: só isAdminSuper ou o manager do contrato selecionado
 * (viewer não). Falha na consulta nega.
 */
export const canBatchFileVisits = async (
    user: { id: string | number; isAdminSuper?: boolean },
    contractId: string | undefined,
    isUserContractManager: (userId: string, contractId: string) => Promise<boolean>,
): Promise<boolean> => {
    if (user.isAdminSuper) return true;
    if (!contractId) return false;
    try {
        return await isUserContractManager(String(user.id), contractId);
    } catch {
        return false;
    }
};
