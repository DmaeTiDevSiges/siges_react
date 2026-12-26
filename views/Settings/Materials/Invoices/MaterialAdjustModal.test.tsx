import React from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialAdjustModal } from './MaterialAdjustModal';
import { MaterialInvoiceDetailsModal } from './MaterialInvoiceDetailsModal';
import { MaterialStatementModal } from './MaterialStatementModal';
import { dataService } from '../../../../services/dataService';
import { toast } from 'sonner';

jest.mock('../../../../services/dataService', () => ({ dataService: { getMaterialLots: jest.fn(), getMaterialStatement: jest.fn(), getMaterialAdjustments: jest.fn(), adjustMaterialStock: jest.fn() } }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(30000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const material = { id: '8', code: 'R1', description: 'Rolamento', unit: 'pc', priceUnit: 55.9, isAvailable: true } as any;
const warehouse = { id: '2', description: 'Central', quantity: 8 };
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const onSaved = jest.fn();
const abrir = async () => {
    wrap(<MaterialAdjustModal material={material} warehouse={warehouse} onClose={jest.fn()} onSaved={onSaved} />);
    await waitFor(() => expect(screen.getByTestId('adjust-preview')).toHaveTextContent('8'), { timeout: 8000 });
};
const escolher = async (rotulo: RegExp, opcao: RegExp) => {
    await userEvent.click(screen.getByRole('combobox', { name: rotulo }));
    await userEvent.click(await screen.findByRole('option', { name: opcao }));
};
const preencherMotivo = async () => {
    await escolher(/motivo/i, /quebra/i);
    await userEvent.type(screen.getByLabelText('Justificativa *'), 'caiu no chão');
};
const ajustar = () => userEvent.click(screen.getByRole('button', { name: 'Ajustar estoque' }));
const confirmar = () => userEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));

beforeEach(() => {
    jest.clearAllMocks();
    svc.getMaterialLots.mockResolvedValue([{ id: '1', materialId: '8', warehouseId: '2', quantity: 10, balance: 8, unitPrice: 55.9, invoiceNumber: '123', supplierName: 'Sul' }]);
    svc.adjustMaterialStock.mockResolvedValue('1');
});

describe('ajuste de inventário', () => {
    it('sem escolher a nota, o campo diz de onde sai ou para onde vai', async () => {
        await abrir();
        const nota = () => screen.getByRole('combobox', { name: /^nota/i });
        expect(nota()).toHaveTextContent('A mais antiga (PEPS)');
        await userEvent.click(screen.getByLabelText('Entrada'));
        expect(nota()).toHaveTextContent('Sem nota (sobra)');
        await userEvent.click(screen.getByLabelText('Correção de preço'));
        expect(nota()).toHaveTextContent('Selecione...');
    });

    it('saída mostra o saldo antes e depois e envia só uma vez', async () => {
        await abrir();
        await userEvent.type(screen.getByLabelText('Quantidade *'), '200');
        expect(screen.getByTestId('adjust-preview')).toHaveTextContent(/8.*6/);
        await preencherMotivo();
        await ajustar();
        expect(screen.getByText(/o ajuste é definitivo/i)).toBeInTheDocument();
        await userEvent.dblClick(screen.getByRole('button', { name: 'Confirmar ajuste' }));
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(svc.adjustMaterialStock).toHaveBeenCalledTimes(1);
        expect(svc.adjustMaterialStock).toHaveBeenCalledWith({ type: 'out', warehouseId: '2', materialId: '8', quantity: 2, unitPrice: undefined, invoiceItemId: undefined, reason: 'breakage', justification: 'caiu no chão', requestKey: expect.any(String) });
    });

    it('repetir depois de uma falha usa a mesma chave, para o banco não lançar duas vezes', async () => {
        svc.adjustMaterialStock.mockRejectedValueOnce(new Error('TypeError: Failed to fetch'));
        await abrir();
        await userEvent.type(screen.getByLabelText('Quantidade *'), '200');
        await preencherMotivo();
        await ajustar();
        await confirmar();
        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        await ajustar();
        await confirmar();
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        const [primeira, segunda] = svc.adjustMaterialStock.mock.calls.map(c => c[0].requestKey);
        expect(primeira).toMatch(/^[0-9a-f-]{36}$/);
        expect(segunda).toBe(primeira);
    });

    it('cada abertura da janela é um ajuste novo, com outra chave', async () => {
        for (let vez = 0; vez < 2; vez++) {
            await abrir();
            await userEvent.type(screen.getByLabelText('Quantidade *'), '100');
            await preencherMotivo();
            await ajustar();
            await confirmar();
            await waitFor(() => expect(svc.adjustMaterialStock).toHaveBeenCalledTimes(vez + 1));
            cleanup();
        }
        const [a, b] = svc.adjustMaterialStock.mock.calls.map(c => c[0].requestKey);
        expect(a).not.toBe(b);
    });

    it('saída maior que o saldo não envia', async () => {
        await abrir();
        await userEvent.type(screen.getByLabelText('Quantidade *'), '900');
        await preencherMotivo();
        await ajustar();
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/saldo insuficiente/i));
        expect(screen.queryByRole('button', { name: 'Confirmar ajuste' })).not.toBeInTheDocument();
    });

    it('exige motivo e justificativa', async () => {
        await abrir();
        await userEvent.type(screen.getByLabelText('Quantidade *'), '100');
        await ajustar();
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/motivo e a justificativa/i));
        expect(svc.adjustMaterialStock).not.toHaveBeenCalled();
    });

    it('entrada ligada a uma nota sugere o preço dela', async () => {
        await abrir();
        await userEvent.click(screen.getByRole('radio', { name: 'Entrada' }));
        await escolher(/nota/i, /NF 123/);
        expect(screen.getByLabelText('Valor unitário *')).toHaveValue('55,90');
    });

    it('entrada sem nota sugere o preço do catálogo e não aceita zero', async () => {
        await abrir();
        await userEvent.click(screen.getByRole('radio', { name: 'Entrada' }));
        const preco = screen.getByLabelText('Valor unitário *');
        expect(preco).toHaveValue('55,90');
        await userEvent.clear(preco);
        await userEvent.type(screen.getByLabelText('Quantidade *'), '100');
        await preencherMotivo();
        await ajustar();
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/valor unitário maior que zero/i));
        expect(screen.queryByRole('button', { name: 'Confirmar ajuste' })).not.toBeInTheDocument();
    });

    it('correção de preço exige nota e preço diferente, e não pede quantidade', async () => {
        await abrir();
        await userEvent.click(screen.getByRole('radio', { name: 'Correção de preço' }));
        expect(screen.queryByLabelText('Quantidade *')).not.toBeInTheDocument();
        await preencherMotivo();
        await ajustar();
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/escolha a nota/i));
        await escolher(/nota/i, /NF 123/);
        await ajustar();
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/preço diferente/i));
        const preco = screen.getByLabelText('Valor unitário *');
        await userEvent.clear(preco);
        await userEvent.type(preco, '5090');
        await ajustar();
        await confirmar();
        await waitFor(() => expect(svc.adjustMaterialStock).toHaveBeenCalledWith(expect.objectContaining({ type: 'price', invoiceItemId: '1', unitPrice: 50.9, quantity: undefined })));
    });
});

describe('ajustes no extrato e na nota', () => {
    it('extrato mostra motivo, justificativa, autor, preço antigo e novo e o total de ajustes', async () => {
        svc.getMaterialStatement.mockResolvedValue([{ date: '2026-12-01', kind: 'entry', warehouseId: '2', quantity: 10, unitPrice: 55.9, invoiceNumber: '123' }]);
        svc.getMaterialAdjustments.mockResolvedValue([
            { id: '1', date: '2026-12-02T10:00:00', kind: 'adjust_out', warehouseId: '2', quantity: 2, unitPrice: 0, invoiceNumber: '', reason: 'breakage', justification: 'caiu', userName: 'Ana' },
            { id: '2', date: '2026-12-03T10:00:00', kind: 'price', warehouseId: '2', quantity: 8, unitPrice: 50.9, oldPrice: 55.9, invoiceNumber: '123', reason: 'typo', justification: 'preço errado' },
        ]);
        wrap(<MaterialStatementModal material={material} warehouse={warehouse} onClose={jest.fn()} />);
        const [preco, saida] = await screen.findAllByTestId('material-statement', {}, { timeout: 8000 });
        expect(saida).toHaveTextContent(/Ajuste.*Quebra.*caiu.*Ana.*−2.*8$/);
        expect(preco).toHaveTextContent(/Preço.*R\$\s55,90 → R\$\s50,90.*preço errado.*8$/);
        expect(within(screen.getByTestId('statement-summary')).getByText('Ajustes').parentElement).toHaveTextContent('−2');
    });

    it('item ajustado traz o aviso na nota', () => {
        wrap(<MaterialInvoiceDetailsModal onClose={jest.fn()} invoice={{ id: '5', providerCompanyId: '7', supplierId: '3', supplierName: 'Sul', number: '123', series: '', issuedAt: '2026-12-01', warehouseId: '2', warehouseName: 'Central', isOpening: false, status: 'finalized', items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 55.9, balance: 6, isAdjusted: true }] }} />);
        expect(screen.getByTestId('invoice-item')).toHaveTextContent('Ajustado');
    });
});
