import React from 'react';
import { render, screen } from '@testing-library/react';
import { OrderVisitAssetCardListItem } from './OrderVisitAssetCardListItem';
import type { OrderVisitAssetView } from '../../../types';

const asset = { id: '1', ovId: '9', assetId: '3', code: 'BB-01', description: 'Bomba', servicesValue: 10, materialsValue: 189.49, vehiclesValue: 100.5, totalValue: 299.99 } as OrderVisitAssetView;

describe('card do ativo na visita — rodapé de custos', () => {
    it('mostra serviços, materiais, transporte e o total com a situação financeira', () => {
        render(<OrderVisitAssetCardListItem asset={asset} costs={{ processingId: 5, costsStatus: 'pending' }} />);
        expect(screen.getByTestId('visit-costs-footer')).toHaveTextContent(
            /Serviços\s*R\$\s10,00\s*Materiais\s*R\$\s189,49\s*Transporte\s*R\$\s100,50\s*Total a enviar\s*receipt_long\s*R\$\s299,99/);
    });

    it('fora da etapa financeira o total não tem situação; parcela vazia mostra zero', () => {
        render(<OrderVisitAssetCardListItem asset={{ ...asset, servicesValue: undefined }} costs={{ processingId: 2, costsStatus: 'pending' }} />);
        expect(screen.getByTestId('visit-costs-footer')).toHaveTextContent(/Serviços\s*R\$\s0,00.*Total\s*R\$\s299,99$/);
        expect(screen.queryByText(/a enviar/i)).not.toBeInTheDocument();
    });

    it.each([0, undefined])('total %s: sem rodapé', (totalValue) => {
        render(<OrderVisitAssetCardListItem asset={{ ...asset, totalValue }} costs={{ processingId: 5, costsStatus: 'pending' }} />);
        expect(screen.queryByTestId('visit-costs-footer')).not.toBeInTheDocument();
    });

    it('nas outras telas (troca de ativo, solicitação) o card segue sem rodapé', () => {
        render(<OrderVisitAssetCardListItem asset={asset} />);
        expect(screen.queryByTestId('visit-costs-footer')).not.toBeInTheDocument();
    });
});
