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

describe('AssetReportMaterialsSection - nota de origem', () => {
    it('mostra fornecedor e NF do próprio material; a NF abre a nota sem abrir a edição', async () => {
        const onAdd = jest.fn();
        const onOpenInvoice = jest.fn();
        const origin = { ovamId: '4', invoiceId: '5', invoiceNumber: '176895', supplierName: 'Brasil dos Parafusos', quantity: 0.2, unitPrice: 175.22 };
        render(
            <UiVersionProvider>
                <AssetReportMaterialsSection id="m" materials={[{ ...material, discount: 1.29 }]} isReadOnly={false} canRemove showCosts removingMaterialId={null} onAdd={onAdd} onRemove={jest.fn()}
                    origins={[origin, { ...origin, ovamId: '99', supplierName: 'Outro' }]} onOpenInvoice={onOpenInvoice} />
            </UiVersionProvider>,
        );
        expect(screen.getByTestId('origin-row')).toHaveTextContent(/Brasil dos Parafusos\s*NF 176895 · 0,2 × R\$\s175,22 · A\/D 1,2900/);
        expect(screen.getByText('Brasil dos Parafusos')).toHaveClass(...screen.getByText('4770').className.split(' '));
        await userEvent.click(screen.getByRole('button', { name: 'NF 176895' }));
        expect(onOpenInvoice).toHaveBeenCalledWith('5');
        expect(onAdd).not.toHaveBeenCalled();
    });
});

describe('AssetReportMaterialsSection - posição dos dados', () => {
    it.each([true, false])('código abaixo do nome e quantidade abaixo do valor (somente leitura: %s)', (isReadOnly) => {
        render(
            <UiVersionProvider>
                <AssetReportMaterialsSection id="m" materials={[{ ...material, valueTotal: 59.89 }]} isReadOnly={isReadOnly} canRemove={false} showCosts removingMaterialId={null} onAdd={jest.fn()} onRemove={jest.fn()} />
            </UiVersionProvider>,
        );
        expect(screen.getByText('Disco de corte').nextElementSibling).toHaveTextContent('4770');
        expect(screen.getByText('1 UN').previousElementSibling).toHaveTextContent(/R\$\s59,89/);
    });
});
