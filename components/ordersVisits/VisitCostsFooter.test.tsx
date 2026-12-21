import React from 'react';
import { render } from '@testing-library/react';
import { VisitCostsFooter } from './VisitCostsFooter';

describe('VisitCostsFooter - motivo da rejeição', () => {
    it('total rejeitado mostra o motivo ao passar o mouse', () => {
        const { container } = render(
            <VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" rejectionReason="valor errado" />
        );
        expect(container.querySelector('[title="Motivo: valor errado"]')).not.toBeNull();
    });

    it('sem motivo não mostra tooltip vazio', () => {
        const { container } = render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" />);
        expect(container.querySelector('[title^="Motivo:"]')).toBeNull();
    });

    it('custos aprovados não mostram motivo antigo', () => {
        const { container } = render(
            <VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" rejectionReason="antigo" />
        );
        expect(container.querySelector('[title^="Motivo:"]')).toBeNull();
    });
});
