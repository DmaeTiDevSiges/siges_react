import { toast } from 'sonner';
import { dataService } from '../../../services/dataService';
import type { ContractAdFactors, OrderVisit } from '../../../types';

/** getOrderVisitById devolve a linha crua de v_orders_visits (snake_case), não o tipo OrderVisit. */
export type VisitRow = Partial<OrderVisit> & { o_contract_id?: number | string | null; ov_is_filed?: boolean | null; ov_costs_status?: string | null };

/**
 * A/D padrão do contrato da visita para um item novo; sem contrato vale 1.
 * Se não der para ler (ex.: sem internet), devolve undefined e avisa: o item
 * entra com o padrão de antes e o A/D é conferido na linha.
 */
export const loadVisitAdFactor = async (visitId: string, kind: keyof ContractAdFactors): Promise<number | undefined> => {
    try {
        const visit = (await dataService.getOrderVisitById(visitId)) as VisitRow | null;
        if (!visit) throw new Error('Visita indisponível');
        const contractId = visit.o_contract_id ?? visit.contractId;
        return contractId ? (await dataService.getContractAdFactors(String(contractId)))[kind] : 1;
    } catch (error) {
        console.error('Error loading contract A/D:', error);
        toast.warning('Padrão do contrato indisponível. Confira o A/D do item incluído.');
        return undefined;
    }
};
