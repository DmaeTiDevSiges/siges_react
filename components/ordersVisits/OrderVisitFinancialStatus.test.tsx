import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('../../features', () => ({
    isFinancialApprovalEnabled: () => true,
    VISIT_COSTS_STATUS_CONFIG: {
        pending: { label: 'Aguardando', color: '', bgColor: '' },
        waiting: { label: 'Custos Enviados', color: '', bgColor: '' },
        approved: { label: 'Financeiro Aprovado', color: '', bgColor: '' },
        rejected: { label: 'Custos Rejeitados', color: '', bgColor: '' },
    },
}));

import { OrderVisitFinancialStatus } from './OrderVisitFinancialStatus';

describe('OrderVisitFinancialStatus — selo (chip)', () => {
    it('mostra a situação financeira com a data na dica', () => {
        render(<OrderVisitFinancialStatus variant="chip" costsStatus="approved" approvedAt="2026-12-10T14:00:00" />);
        const label = screen.getByText('Financeiro Aprovado');
        expect(label.parentElement?.getAttribute('title')).toBe('Situação financeira: Financeiro Aprovado em 10/12/2026');
    });

    it('rejeitado traz o motivo na dica', () => {
        render(<OrderVisitFinancialStatus variant="chip" costsStatus="rejected" rejectedAt="2026-12-10T14:00:00" rejectionReason="Km sem foto" />);
        expect(screen.getByText('Custos Rejeitados').parentElement?.getAttribute('title')).toContain('Motivo: Km sem foto');
    });

    it('sem situação não mostra nada', () => {
        const { container } = render(<OrderVisitFinancialStatus variant="chip" costsStatus={null} />);
        expect(container.firstChild).toBeNull();
    });
});
