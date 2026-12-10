import React from 'react';
import { render, screen } from '@testing-library/react';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoiceDetailsModal } from './MaterialInvoiceDetailsModal';
import type { MaterialInvoice } from '../../../../types';

const nota = (status: MaterialInvoice['status']): MaterialInvoice => ({
    id: '1', providerCompanyId: '7', supplierId: '3', supplierName: 'Ferramentas', number: '123456', series: '', issuedAt: '2026-12-04',
    warehouseId: '2', warehouseName: 'Almoxarifado 01', isOpening: false, status,
    items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 55.9, balance: 10 }],
});
const abrir = (status: MaterialInvoice['status']) => render(
    <UiVersionProvider><MaterialInvoiceDetailsModal invoice={nota(status)} onClose={jest.fn()} onEdit={jest.fn()} onCancelInvoice={jest.fn()} onFinalize={jest.fn()} /></UiVersionProvider>);

describe('detalhes da nota', () => {
    it('finalizada não pode ser editada nem cancelada, mesmo sem consumo', () => {
        abrir('finalized');
        expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancelar nota' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dar entrada' })).not.toBeInTheDocument();
    });

    it('rascunho continua editável e cancelável', () => {
        abrir('draft');
        expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancelar nota' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dar entrada' })).toBeInTheDocument();
    });
});

describe('detalhes da nota — layout', () => {
    it('cabeçalho com os dados, materiais no corpo e total no rodapé à direita', () => {
        abrir('finalized');
        const header = screen.getByTestId('invoice-header');
        expect(header).toHaveTextContent(/Ferramentas.*Entrada realizada.*04\/12\/2026.*Almoxarifado 01/);
        const item = screen.getByTestId('invoice-item');
        expect(item).toHaveTextContent(/Rolamento.*10 × R\$\s55,90.*saldo 10.*R\$\s559,00/);
        const footer = screen.getByTestId('invoice-footer');
        expect(footer).toHaveTextContent(/Total da NF.*R\$\s559,00/);
        expect(footer.lastElementChild).toHaveClass('ml-auto', 'text-right');
        expect(header).not.toContainElement(item);
        expect(footer).not.toContainElement(item);
    });

    it('série só com pontuação não aparece', () => {
        render(<UiVersionProvider><MaterialInvoiceDetailsModal invoice={{ ...nota('finalized'), series: '.' }} onClose={jest.fn()} /></UiVersionProvider>);
        expect(screen.queryByText(/série/i)).not.toBeInTheDocument();
    });
});
