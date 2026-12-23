/** Gestão > Ativos. Campos iguais ao retorno de fn_assets_management; ids em string. */

/** Prazo, em dias, para uma nova falha contar como retorno. */
export type ReturnWindow = 30 | 60 | 90;
export type CostGroup = 'asset' | 'unit' | 'type' | 'brand';
export type OrdersBreakdownGroup = CostGroup | 'all' | 'equipment' | 'other' | 'no_cause';

/** Período fechado, datas em 'AAAA-MM-DD'. */
export interface Period {
    start: string;
    end: string;
}

/** Uma OS de falha em um equipamento (várias visitas viram uma linha só). */
export interface AssetFailure {
    assetId: string;
    assetName: string;
    unitName: string;
    typeName: string;
    brand: string;
    orderId: string;
    orderMask: string;
    startedAt: string;
    endedAt: string;
    cause: string;
    /** corrective = avalia o reparo da prestadora; other = vandalismo, erro de operação etc. */
    kind: 'corrective' | 'other';
    providerId: string | null;
    providerName: string;
    cost: number;
}

export interface AssetCost {
    assetId: string;
    assetName: string;
    unitId: string | null;
    unitName: string;
    typeName: string;
    brand: string;
    isEquipment: boolean;
    cost: number;
}

export interface AssetOpenAlert {
    id: string;
    assetId: string;
    assetName: string;
    unitName: string;
    description: string;
    createdAt: string;
}

export interface AssetsManagementData {
    failures: AssetFailure[];
    costs: AssetCost[];
    alerts: AssetOpenAlert[];
    previousCost: number;
    ordersWithoutCause: number;
}

export interface OrdersBreakdownItem {
    orderId: string;
    orderMask: string;
    startedAt: string;
    assetName: string;
    unitName: string;
    cause: string;
    cost: number;
    /** Observação da linha, como "Voltou em 9 dias". */
    note?: string;
}

export interface OrdersBreakdown {
    /** Total de OS; `items` traz no máximo as 200 mais recentes. */
    total: number;
    items: OrdersBreakdownItem[];
}
