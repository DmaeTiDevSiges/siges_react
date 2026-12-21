import React from 'react';
import { render, screen } from '@testing-library/react';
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

describe('VisitCostsFooter - destaque e ação do total', () => {
    it('total rejeitado em vermelho', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" />);
        expect(screen.getByTestId('visit-costs-total').className).toMatch(/red/);
        expect(screen.getByTestId('visit-costs-total').className).not.toMatch(/emerald/);
    });

    it('demais situações continuam em verde', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" />);
        expect(screen.getByTestId('visit-costs-total').className).toMatch(/emerald/);
    });

    it('ação do total fica logo à esquerda do total', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" totalAction={<button>Estornar aprovação</button>} />);
        const action = screen.getByRole('button', { name: 'Estornar aprovação' });
        expect(action.parentElement?.nextElementSibling).toBe(screen.getByTestId('visit-costs-total'));
    });
});

describe('VisitCostsFooter - alinhamento', () => {
    it('caixas de valores alinhadas pela base', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" rejectionReason="x" />);
        const footer = screen.getByTestId('visit-costs-footer');
        expect(footer.className).toMatch(/\bitems-end\b/);
        expect(footer.className).not.toMatch(/\bitems-center\b/);
    });
});

