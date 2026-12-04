import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { AssetReportMaterialsSection } from './AssetReportMaterialsSection';

jest.mock('./assetReportShared', () => ({
    ReportSection: (p: { action?: React.ReactNode; children: React.ReactNode }) => <div>{p.action}{p.children}</div>,
    ReportEmptyState: (p: { children: React.ReactNode }) => <div>{p.children}</div>,
}));

const material = { id: '4', materialDescription: 'Disco de corte', materialCode: '4770', materialUnit: 'UN', amount: 1, valueTotal: 0 } as any;
const renderSection = (isReadOnly: boolean) => {
    const onAdd = jest.fn();
    const onRemove = jest.fn();
    render(
        <UiVersionProvider>
            <AssetReportMaterialsSection id="m" materials={[material]} isReadOnly={isReadOnly} canRemove showCosts removingMaterialId={null} onAdd={onAdd} onRemove={onRemove} />
        </UiVersionProvider>,
    );
    return { onAdd, onRemove };
};

describe('AssetReportMaterialsSection - toque no item', () => {
    it('abre a tela de edição', async () => {
        const { onAdd } = renderSection(false);
        await userEvent.click(screen.getByRole('button', { name: 'Editar material Disco de corte' }));
        expect(onAdd).toHaveBeenCalledTimes(1);
    });

    it('a lixeira não abre a edição', async () => {
        const { onAdd, onRemove } = renderSection(false);
        await userEvent.click(screen.getByRole('button', { name: 'Remover material Disco de corte' }));
        expect(onRemove).toHaveBeenCalledWith(material);
        expect(onAdd).not.toHaveBeenCalled();
    });

    it('somente leitura: o item não é clicável', () => {
        renderSection(true);
        expect(screen.queryByRole('button', { name: 'Editar material Disco de corte' })).toBeNull();
        expect(screen.getByText('Disco de corte')).toBeInTheDocument();
    });
});

describe('AssetReportMaterialsSection - observações', () => {
    it('mostra as observações do material', () => {
        render(
            <UiVersionProvider>
                <AssetReportMaterialsSection id="m" materials={[{ ...material, comments: 'NF 123 - ACME' }]} isReadOnly canRemove={false} showCosts removingMaterialId={null} onAdd={jest.fn()} onRemove={jest.fn()} />
            </UiVersionProvider>,
        );
        expect(screen.getByText('NF 123 - ACME')).toBeInTheDocument();
    });
});
