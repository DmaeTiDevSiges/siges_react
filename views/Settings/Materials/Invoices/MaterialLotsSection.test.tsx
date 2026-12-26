import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialDetails } from '../MaterialDetails';
import { MaterialStockPendingList } from './MaterialStockPendingList';
import { VisitMaterialOrigins } from '../../../../components/ordersVisits/ordersVisitsCosts/VisitMaterialOrigins';
import { dataService } from '../../../../services/dataService';

jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getPurchaseFlow: jest.fn(), getMaterialOwnership: jest.fn(), getMaterialLots: jest.fn(), getMaterialStatement: jest.fn(),
        getWarehouseMaterials: jest.fn(), getMaterialsStatuses: jest.fn(), getWarehouses: jest.fn(),
        updateWarehouseMaterial: jest.fn(), createWarehouseMaterial: jest.fn(), getStockPendings: jest.fn(),
        getOrderVisitAssetsMaterialsByVisit: jest.fn(), getLaunchOrigins: jest.fn(), getMaterialInvoices: jest.fn(), getLaunchInvoice: jest.fn(), getMaterialAdjustments: jest.fn(), adjustMaterialStock: jest.fn(),
    },
}));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
let mockCompanyId = '1';
jest.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { companyId: mockCompanyId } }), useOptionalAuth: () => null }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const material = { id: '8', code: 'R1', description: 'Rolamento', unit: 'un', priceUnit: 60, isAvailable: true } as any;
const openVisitAsset = jest.fn();
const details = () => wrap(<MaterialDetails material={material} onEdit={jest.fn()} onDelete={jest.fn()} onOpenVisitAsset={openVisitAsset} />);
const abrirExtrato = async () => {
    details();
    await userEvent.click(await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 }));
};

beforeEach(() => {
    jest.clearAllMocks();
    mockCompanyId = '1';
    svc.getPurchaseFlow.mockResolvedValue('direct');
    svc.getMaterialOwnership.mockResolvedValue({ isOwn: true, providerCompanyId: '7' });
    svc.getMaterialsStatuses.mockResolvedValue([]);
    svc.getWarehouseMaterials.mockResolvedValue([{ warehouse_id: '2', warehouse_code: 'C', warehouse_description: 'Central', quantity: 11, min_stock: 1, cost_avg: 55 }]);
    svc.getMaterialLots.mockResolvedValue([
        { id: '1', materialId: '8', warehouseId: '2', quantity: 10, balance: 1, unitPrice: 50, invoiceNumber: '100', supplierName: 'Sul', warehouseName: 'Central' },
        { id: '2', materialId: '8', warehouseId: '2', quantity: 10, balance: 10, unitPrice: 60, invoiceNumber: '200', supplierName: 'Norte', warehouseName: 'Central' },
    ]);
    svc.getMaterialStatement.mockResolvedValue([
        { date: '2026-12-03', kind: 'use', warehouseId: '2', quantity: 9, unitPrice: 50, invoiceNumber: '100', invoiceId: '5', visitId: '77', visitMask: '2345.1.2026.03', ovaId: '900', assetCode: 'BB-01', assetDescription: 'Bomba 1' },
        { date: '2026-12-01', kind: 'entry', warehouseId: '2', quantity: 10, unitPrice: 50, invoiceNumber: '100' },
        { date: '2026-11-30', kind: 'entry', warehouseId: '9', quantity: 4, unitPrice: 1, invoiceNumber: '999' },
    ]);
    svc.updateWarehouseMaterial.mockResolvedValue(undefined);
    svc.getMaterialAdjustments.mockResolvedValue([]);
});

describe('estoque por nota no material', () => {
    it('material controlado oferece o ajuste no cartão do almoxarifado', async () => {
        details();
        await userEvent.click(await screen.findByRole('button', { name: 'Ajustar estoque de Central' }, { timeout: 8000 }));
        expect(await screen.findByTestId('adjust-preview')).toBeInTheDocument();
    });

    it('material de outra empresa é só consulta, com extrato', async () => {
        svc.getMaterialOwnership.mockResolvedValue({ isOwn: false, providerCompanyId: '20' });
        details();
        await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 });
        // O processo de compra consultado é o da empresa do material.
        expect(svc.getPurchaseFlow).toHaveBeenCalledWith('20');
        expect(screen.queryByRole('button', { name: 'Ajustar estoque de Central' })).not.toBeInTheDocument();
        expect(screen.queryByTitle('Editar estoque')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Mais opções' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Almoxarifado$/ })).not.toBeInTheDocument();
    });

    it('a empresa selecionada na busca define o processo de compra', async () => {
        svc.getMaterialOwnership.mockResolvedValue({ isOwn: false, providerCompanyId: '1' });
        svc.getPurchaseFlow.mockImplementation(async (id: string) => (id === '30' ? 'direct' : 'approval'));
        wrap(<MaterialDetails material={material} onEdit={jest.fn()} flowCompanyId="30" />);
        await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 });
        expect(svc.getPurchaseFlow).toHaveBeenCalledWith('30');
    });

    it('o extrato só aparece pelo botão do almoxarifado', async () => {
        details();
        await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 });
        expect(screen.queryByTestId('material-lot')).not.toBeInTheDocument();
        expect(screen.queryByTestId('material-statement')).not.toBeInTheDocument();
    });

    it('mostra o material, o saldo e as notas na ordem de consumo', async () => {
        await abrirExtrato();
        const lots = await screen.findAllByTestId('material-lot');
        expect(lots[0]).toHaveTextContent(/NF 100.*Sul.*1 de 10/);
        expect(lots[1]).toHaveTextContent(/NF 200.*Norte.*10 de 10/);
        const cabecalho = screen.getByTestId('statement-header');
        expect(cabecalho).toHaveTextContent(/Rolamento.*R1.*Central/);
    });

    it('tocar na visita abre o ativo da visita', async () => {
        await abrirExtrato();
        await userEvent.click(await screen.findByRole('button', { name: 'Visita 2345.1.2026.03' }));
        expect(openVisitAsset).toHaveBeenCalledWith('900');
    });

    it('Uso/Entrada ficam abaixo da data', async () => {
        await abrirExtrato();
        const [uso] = await screen.findAllByTestId('material-statement');
        expect(uso.firstElementChild).toHaveTextContent(/^03\/12\/2026Uso$/);
    });

    it('tocar na NF abre os detalhes da nota', async () => {
        svc.getMaterialInvoices.mockResolvedValue([{ id: '5', providerCompanyId: '7', supplierId: '3', supplierName: 'Sul', number: '100', series: '', issuedAt: '2026-12-01', warehouseId: '2', warehouseName: 'Central', isOpening: false, status: 'finalized', items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 50, balance: 1 }] }]);
        await abrirExtrato();
        const [uso] = await screen.findAllByTestId('material-statement');
        await userEvent.click(within(uso).getByRole('button', { name: 'NF 100' }));
        expect(await screen.findByTestId('invoice-header')).toHaveTextContent(/Sul.*Central/);
        expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    });

    it('NF fora do perfil (outra empresa) abre só para leitura pela visualização pública', async () => {
        svc.getMaterialInvoices.mockResolvedValue([]);
        svc.getLaunchInvoice.mockResolvedValue({ id: '5', providerCompanyId: '20', supplierId: '3', supplierName: 'Sul', number: '100', series: '', issuedAt: '2026-12-01', warehouseId: '2', warehouseName: 'Central', isOpening: false, status: 'finalized', items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 50, balance: 1 }] });
        await abrirExtrato();
        const [uso] = await screen.findAllByTestId('material-statement');
        await userEvent.click(within(uso).getByRole('button', { name: 'NF 100' }));
        expect(await screen.findByTestId('invoice-header')).toHaveTextContent(/Sul.*Central/);
        expect(svc.getLaunchInvoice).toHaveBeenCalledWith('5');
        expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    });

    it('resume entradas, saídas, saldo e valor em estoque, com saldo após cada movimento', async () => {
        await abrirExtrato();
        const lines = await screen.findAllByTestId('material-statement');
        expect(screen.getByTestId('statement-summary')).toHaveTextContent(/Entradas.*10.*Saídas.*9.*Saldo atual.*11.*Valor em estoque.*R\$\s650,00/);
        expect(lines[0]).toHaveTextContent(/−9.*1$/);
        expect(lines[1]).toHaveTextContent(/\+10.*10$/);
    });

    it('lista só os movimentos do almoxarifado, com entrada e uso', async () => {
        await abrirExtrato();
        const lines = await screen.findAllByTestId('material-statement');
        expect(lines).toHaveLength(2);
        expect(lines[0]).toHaveTextContent(/03\/12\/2026.*Uso.*NF 100.*Vlr unit: R\$\s50,00.*Visita 2345\.1\.2026\.03.*BB-01 - Bomba 1.*−9/);
        expect(lines[1]).toHaveTextContent(/Entrada.*NF 100.*\+10/);
        expect(screen.queryByText(/NF 999/)).not.toBeInTheDocument();
    });

    it('incluir almoxarifado em material controlado não aceita saldo digitado', async () => {
        svc.getWarehouses.mockResolvedValue([{ id: '3', code: 'F', description: 'Filial' }]);
        svc.createWarehouseMaterial.mockResolvedValue(undefined);
        details();
        await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 });
        await userEvent.click(screen.getByRole('button', { name: /almoxarifado$/i }));
        expect(await screen.findByLabelText('Quantidade Inicial')).toBeDisabled();
        await userEvent.click(screen.getByRole('combobox'));
        await userEvent.click(await screen.findByRole('option', { name: /Filial/ }));
        await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(svc.createWarehouseMaterial).toHaveBeenCalledWith({ warehouseId: '3', materialId: '8', quantity: 0, minStock: 0 }));
    });

    it('usuário de outra empresa que não a 1 não edita o estoque', async () => {
        mockCompanyId = '7';
        details();
        await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 });
        expect(screen.queryByTitle('Editar estoque')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Ajustar estoque de Central' })).toBeInTheDocument();
    });

    it('saldo de material controlado não é editável; estoque mínimo continua', async () => {
        details();
        await screen.findByRole('button', { name: 'Ver extrato de Central' }, { timeout: 8000 });
        await userEvent.click(screen.getByTitle('Editar estoque'));
        expect(screen.getByLabelText('Quantidade')).toBeDisabled();
        const min = screen.getByLabelText('Estoque Mínimo');
        await userEvent.clear(min);
        await userEvent.type(min, '2.5');
        await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(svc.updateWarehouseMaterial).toHaveBeenCalledWith('2', '8', { minStock: 2.5 }));
    });
});

describe('pendências e origem nos custos', () => {
    it('lista o que aguarda nota', async () => {
        svc.getStockPendings.mockResolvedValue([{ ovamId: '4', materialId: '8', materialDescription: 'Rolamento', quantity: 3, visitId: '77', createdAt: '' }]);
        wrap(<MaterialStockPendingList onBack={jest.fn()} />);
        expect(await screen.findByText('Rolamento')).toBeInTheDocument();
        expect(screen.getByText(/Visita 77.*3/)).toBeInTheDocument();
    });

    it('mostra a máscara e o ativo, e o toque abre a visita', async () => {
        const open = jest.fn();
        svc.getStockPendings.mockResolvedValue([{ ovamId: '4', materialId: '8', materialDescription: 'Rolamento', quantity: 3, visitId: '77', ovaId: '900', visitMask: '2345.1.2026.03', assetCode: 'BB-01', assetDescription: 'Bomba', createdAt: '' }]);
        wrap(<MaterialStockPendingList embedded onOpenVisitAsset={open} />);
        await userEvent.click(await screen.findByRole('button', { name: 'Visita 2345.1.2026.03' }));
        expect(open).toHaveBeenCalledWith('900');
        expect(screen.getByText('BB-01 - Bomba')).toBeInTheDocument();
        expect(screen.queryByText(/77/)).not.toBeInTheDocument();
    });

    it('mostra a NF de origem do material nos custos da visita', async () => {
        svc.getOrderVisitAssetsMaterialsByVisit.mockResolvedValue([{ id: '4', materialDescription: 'Rolamento' }]);
        svc.getLaunchOrigins.mockResolvedValue([{ ovamId: '4', invoiceNumber: '100', supplierName: 'Sul', quantity: 2, unitPrice: 50 }]);
        wrap(<VisitMaterialOrigins visitId="77" />);
        expect(await screen.findByText(/NF 100 · Sul · 2 × R\$\s50,00/)).toBeInTheDocument();
    });
});
