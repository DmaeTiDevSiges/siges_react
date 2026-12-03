import { toast } from 'sonner';
import { dataService } from '../../../services/dataService';
import type { ContractAdFactors } from '../../../types';

/**
 * A/D padrão do contrato da visita para um item novo; sem contrato vale 1.
 * Se não der para ler (ex.: sem internet), devolve undefined e avisa: o item
 * entra com o padrão de antes e o A/D é conferido na linha.
 */
export const loadVisitAdFactor = async (visitId: string, kind: keyof ContractAdFactors): Promise<number | undefined> => {
    try {
        const visit = await dataService.getOrderVisitById(visitId);
        if (!visit) throw new Error('Visita indisponível');
        return visit.contractId ? (await dataService.getContractAdFactors(visit.contractId))[kind] : 1;
    } catch (error) {
        console.error('Error loading contract A/D:', error);
        toast.warning('Padrão do contrato indisponível. Confira o A/D do item incluído.');
        return undefined;
    }
};
