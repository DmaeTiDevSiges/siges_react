import React from 'react';
import { formatDateInBrazil } from '../../utils/formatters';

import { isFinancialApprovalEnabled, VISIT_COSTS_STATUS_CONFIG, type VisitCostsStatus } from '../../features';

interface OrderVisitFinancialStatusProps {
  costsStatus: VisitCostsStatus | null | undefined;
  waitingAt?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  compact?: boolean;
  /** Selo no mesmo formato do selo de processamento (OrderVisitProcessingButton sm com rótulo). */
  variant?: 'default' | 'chip';
}

/** Ícone e cores do selo, no padrão do selo de processamento. */
const CHIP_STYLE: Record<VisitCostsStatus, { icon: string; color: string; bgColor: string }> = {
  pending: { icon: 'hourglass_empty', color: 'text-slate-500', bgColor: 'bg-slate-500/10' },
  waiting: { icon: 'send_money', color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
  approved: { icon: 'paid', color: 'text-emerald-500', bgColor: 'bg-emerald-500/10' },
  rejected: { icon: 'money_off', color: 'text-red-500', bgColor: 'bg-red-500/10' },
};

/** Situação financeira por extenso, com a data e o motivo da rejeição. */
export const financialStatusTitle = ({ costsStatus, waitingAt, approvedAt, rejectedAt, rejectionReason }: OrderVisitFinancialStatusProps): string => {
  if (!costsStatus) return '';
  const when = costsStatus === 'approved' ? approvedAt : costsStatus === 'rejected' ? rejectedAt : costsStatus === 'waiting' ? waitingAt : null;
  return [
    `Situação financeira: ${VISIT_COSTS_STATUS_CONFIG[costsStatus]?.label}`,
    when ? `em ${formatDateInBrazil(when, 'date', 'pt-BR')}` : '',
    costsStatus === 'rejected' && rejectionReason ? `— Motivo: ${rejectionReason}` : '',
  ].filter(Boolean).join(' ');
};

export const OrderVisitFinancialStatus: React.FC<OrderVisitFinancialStatusProps> = ({
  costsStatus,
  waitingAt,
  approvedAt,
  rejectedAt,
  rejectionReason,
  compact = false,
  variant = 'default'
}) => {
  // Se feature não está habilitada, não renderiza nada
  if (!isFinancialApprovalEnabled()) {
    return null;
  }

  // Se não há status financeiro (visitante antigo ou não aprovada tecnicamente)
  if (!costsStatus) {
    return null;
  }

  const config = VISIT_COSTS_STATUS_CONFIG[costsStatus];
  if (!config) return null;

  if (variant === 'chip') {
    const chip = CHIP_STYLE[costsStatus];
    const title = financialStatusTitle({ costsStatus, waitingAt, approvedAt, rejectedAt, rejectionReason });
    return (
      <div className={`h-8 px-2.5 rounded-[16px] flex items-center justify-center shrink-0 gap-1.5 ${chip.bgColor}`} title={title}>
        <span className={`material-symbols-outlined text-lg ${chip.color}`}>{chip.icon}</span>
        <span className={`font-black uppercase tracking-widest text-[10px] ${chip.color}`}>{config.label}</span>
      </div>
    );
  }

  if (compact) {
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${config.bgColor} ${config.color}`}>
        {config.label}
      </span>
    );
  }

  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${config.bgColor}`}>
      <span className={`text-sm font-medium ${config.color}`}>
        {config.label}
      </span>
      
      {costsStatus === 'waiting' && waitingAt && (
        <span className="text-xs text-gray-500">
          em {formatDateInBrazil(waitingAt, 'date', 'pt-BR')}
        </span>
      )}
      
      {costsStatus === 'approved' && approvedAt && (
        <span className="text-xs text-green-600">
          ✓ Aprovado em {formatDateInBrazil(approvedAt, 'date', 'pt-BR')}
        </span>
      )}
      
      {costsStatus === 'rejected' && rejectedAt && (
        <div className="flex flex-col">
          <span className="text-xs text-red-600">
            ✗ Rejeitado em {formatDateInBrazil(rejectedAt, 'date', 'pt-BR')}
          </span>
          {rejectionReason && (
            <span className="text-xs text-red-500 mt-0.5">
              Motivo: {rejectionReason}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default OrderVisitFinancialStatus;
