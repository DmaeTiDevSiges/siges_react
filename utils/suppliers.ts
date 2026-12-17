import type { Supplier, SupplierType } from '../types';

export const SUPPLIER_TYPE_LABEL: Record<SupplierType, string> = { supplier: 'Fornecedor', service: 'Prest. serviço', both: 'Ambos' };

/** Serve para NF de material ('supplier') ou de serviço ('service'): "ambos" serve para as duas. */
export const acceptsType = (s: Pick<Supplier, 'supplierType'>, wanted: 'supplier' | 'service'): boolean =>
    (s.supplierType || 'supplier') === wanted || s.supplierType === 'both';

/** O CNPJ/CPF já está cadastrado na empresa, só com o outro tipo. */
export class SupplierTypeConflictError extends Error {
    constructor(public supplierId: string, public supplierName: string) {
        super(`${supplierName} já está cadastrado com outro tipo.`);
        this.name = 'SupplierTypeConflictError';
        Object.setPrototypeOf(this, SupplierTypeConflictError.prototype);
    }
}
