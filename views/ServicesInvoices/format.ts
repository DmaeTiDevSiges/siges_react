import type { StatusType } from '../../components/ui/StatusBadge';

export const SERVICE_INVOICE_STATUS_LABEL = { draft: 'Rascunho', finalized: 'Finalizada', cancelled: 'Excluída' } as const;
export const SERVICE_INVOICE_STATUS_STYLE: Record<keyof typeof SERVICE_INVOICE_STATUS_LABEL, StatusType> = { draft: 'pending', finalized: 'active', cancelled: 'error' };
