import React from 'react';
import { render, screen } from '@testing-library/react';
import { OrderVisitAssetCardDetail } from './OrderVisitAssetCardDetail';
import type { OrderVisitAssetView } from '../../../types';

const asset = { id: '1', ovId: '9', assetId: '3', code: '09B.1', description: 'Edificação', materialsValue: 189.49, totalValue: 189.49 } as OrderVisitAssetView;

describe('card do ativo no relatório — rodapé de custos', () => {
    it('aparece com total maior que zero', () => {
        render(<OrderVisitAssetCardDetail asset={asset} costs={{ processingId: 5, costsStatus: 'approved' }} />);
        expect(screen.getByTestId('visit-costs-footer')).toHaveTextContent(/Materiais\s*R\$\s189,49.*TOTAL APROVADO\s*check_circle\s*R\$\s189,49/);
    });

    it('não aparece com total zero nem nas telas que não informam a etapa', () => {
        const { rerender } = render(<OrderVisitAssetCardDetail asset={{ ...asset, totalValue: 0 }} costs={{ processingId: 5 }} />);
        expect(screen.queryByTestId('visit-costs-footer')).not.toBeInTheDocument();
        rerender(<OrderVisitAssetCardDetail asset={asset} />);
        expect(screen.queryByTestId('visit-costs-footer')).not.toBeInTheDocument();
    });
});
