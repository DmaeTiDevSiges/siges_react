/**
 * Avisos da compra com autorização que abrem o material na aba Compras.
 * 'Compra a Autorizar' é gravado pelo banco (migration 20261287); os demais, pelo purchasesService.
 */
const PURCHASE_NOTIFICATION_TYPES = ['Compra a Autorizar', 'Compra Aprovada', 'Compra Cancelada', 'Compra Concluída'];

export const isPurchaseNotification = (type?: string | null): boolean => PURCHASE_NOTIFICATION_TYPES.includes(type || '');
