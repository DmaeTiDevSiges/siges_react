import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { MaterialInvoiceForm } from './MaterialInvoiceForm';
import { MaterialsDashboard } from '../MaterialsDashboard';
import { armPendingsReturn } from '../../../../utils/invoiceReturn';
import { SuppliersList } from './SuppliersList';
import { dataService } from '../../../../services/dataService';
import { toast } from 'sonner';
import type { MaterialInvoice } from '../../../../types';

// react-pdf é só ESM: o botão de relatório fica fora destes testes.
jest.mock('../../../../components/reports/MaterialInvoicesPDFButton', () => ({ MaterialInvoicesPDFButton: () => null }));
jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getMaterialInvoices: jest.fn(), getStockPendings: jest.fn(), getSuppliers: jest.fn(), saveSupplier: jest.fn(), createMaterial: jest.fn(), checkMaterialCodeExists: jest.fn(), getMaterialsStatuses: jest.fn(), getMaterialsTypes: jest.fn(), getWarehouses: jest.fn(), getAvailableMaterials: jest.fn(),
        saveMaterialInvoice: jest.fn(), finalizeMaterialInvoice: jest.fn(),
        getMyPurchaseFlow: jest.fn(), getMaterialsStockSummary: jest.fn(), getMaterialsBelowMinStock: jest.fn(),
        getMaterialPurchasesAll: jest.fn(), getActivePurchasesMaterialIds: jest.fn(),
    },
}));
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canCreate: () => true, canEdit: () => true, canDelete: () => true }) }));
jest.mock('../../../../components/reports/MaterialsPurchasesPDFButton', () => ({ MaterialsPurchasesPDFButton: () => null }));
jest.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1', companyId: '7' } }), useOptionalAuth: () => undefined }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(20000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const draft = (over: Partial<MaterialInvoice> = {}): MaterialInvoice => ({
    id: '', providerCompanyId: '7', supplierId: '3', supplierName: 'Sul', number: '123', series: '1', issuedAt: '2026-12-01',
    warehouseId: '2', warehouseName: 'Central', isOpening: false, status: 'draft', filePath: 'materials/invoices/7/nf.pdf',
    items: [
        { materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 50 },
        { materialId: '9', materialDescription: 'Correia', quantity: 4, unitPrice: 30 },
    ],
    ...over,
});
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);
const form = (initial?: MaterialInvoice, invoiceId?: string) => wrap(<MaterialInvoiceForm initial={initial} invoiceId={invoiceId} onSaved={jest.fn()} onCancel={jest.fn()} />);

beforeEach(() => {
    jest.clearAllMocks();
    svc.getSuppliers.mockResolvedValue([{ id: '3', name: 'Sul', isAvailable: true }]);
    svc.getMaterialInvoices.mockResolvedValue([]);
    svc.getWarehouses.mockResolvedValue([{ id: '2', code: 'C', description: 'Central' }]);
    svc.saveMaterialInvoice.mockResolvedValue('41');
    svc.finalizeMaterialInvoice.mockResolvedValue(undefined);
    svc.getMaterialsStockSummary.mockResolvedValue({ materials_without_stock: 0, materials_below_min: 0 });
    svc.getMaterialsBelowMinStock.mockResolvedValue([]);
    svc.getMaterialPurchasesAll.mockResolvedValue([]);
    svc.getActivePurchasesMaterialIds.mockResolvedValue({});
});

describe('MaterialInvoiceForm', () => {
    it('totaliza 2 itens, quantidade 14 e R$ 620,00', async () => {
        form(draft());
        expect(await screen.findByTestId('invoice-totals')).toHaveTextContent(/2 itens.*14.*620,00/);
    });

    it('salvar rascunho não finaliza', async () => {
        form(draft());
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        await waitFor(() => expect(svc.saveMaterialInvoice).toHaveBeenCalledWith(null, expect.objectContaining({ supplierId: '3', number: '123', warehouseId: '2' })));
        expect(svc.finalizeMaterialInvoice).not.toHaveBeenCalled();
    });

    it('finalizar pede confirmação, salva e depois finaliza', async () => {
        form(draft());
        await userEvent.click(screen.getByRole('button', { name: 'Dar Entrada' }));
        expect(svc.saveMaterialInvoice).not.toHaveBeenCalled();
        expect(screen.getByText(/não poderá ser editada nem cancelada/i)).toBeInTheDocument();
        await userEvent.click(await screen.findByRole('button', { name: 'Dar entrada' }));
        await waitFor(() => expect(svc.finalizeMaterialInvoice).toHaveBeenCalledWith('41'));
    });

    it('não finaliza sem o PDF, mas salva o rascunho', async () => {
        form(draft({ filePath: undefined }));
        await userEvent.click(screen.getByRole('button', { name: 'Dar Entrada' }));
        expect(toast.error).toHaveBeenCalledWith('Anexe o PDF da NF para dar entrada.');
        expect(screen.queryByRole('button', { name: 'Dar entrada' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        await waitFor(() => expect(svc.saveMaterialInvoice).toHaveBeenCalled());
    });

    it('com o PDF escolhido, dá entrada', async () => {
        form(draft({ filePath: undefined }));
        const pdf = new File(['x'], 'nf.pdf', { type: 'application/pdf' });
        await userEvent.upload(screen.getByLabelText('PDF da NF *'), pdf);
        await userEvent.click(screen.getByRole('button', { name: 'Dar Entrada' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Dar entrada' }));
        await waitFor(() => expect(svc.finalizeMaterialInvoice).toHaveBeenCalledWith('41'));
        expect(svc.saveMaterialInvoice.mock.calls[0][1].file).toBe(pdf);
    });

    it('exige fornecedor, número, data, almoxarifado e um item', async () => {
        form(draft({ supplierId: '', number: '', issuedAt: '', warehouseId: '', items: [] }));
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        expect(toast.error).toHaveBeenCalled();
        expect(svc.saveMaterialInvoice).not.toHaveBeenCalled();
    });

    it('inclui vários materiais na mesma busca, sem repetir, e salva todos', async () => {
        svc.getAvailableMaterials.mockResolvedValue([
            { id: '8', code: 'R1', description: 'Rolamento', priceUnit: 50 },
            { id: '9', code: 'C1', description: 'Correia', priceUnit: 30 },
        ]);
        form(draft({ items: [] }));
        const busca = screen.getByRole('textbox', { name: 'Buscar material por nome ou código' });
        await userEvent.type(busca, 'ro');
        await userEvent.click(await screen.findByRole('button', { name: 'Incluir Rolamento' }));
        await userEvent.click(screen.getByRole('button', { name: 'Incluir Correia' }));
        expect(busca).toHaveValue('ro');
        expect(screen.getByRole('button', { name: 'Rolamento já está na nota' })).toBeDisabled();
        expect(screen.getByLabelText('Quantidade de Rolamento')).toHaveValue('0,00');
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        expect(toast.error).toHaveBeenCalledWith('Informe quantidade e valor unitário de Rolamento.');
        expect(svc.saveMaterialInvoice).not.toHaveBeenCalled();
        await userEvent.type(screen.getByLabelText('Quantidade de Rolamento'), '100');
        await userEvent.type(screen.getByLabelText('Quantidade de Correia'), '200');
        expect(screen.getByTestId('invoice-totals')).toHaveTextContent(/2 itens.*110,00/);
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        await waitFor(() => expect(svc.saveMaterialInvoice.mock.calls[0][1].items.map((i: any) => i.materialId)).toEqual(['8', '9']));
    });

    it('item incluído mostra "código - descrição" e a unidade ao lado da quantidade', async () => {
        svc.getAvailableMaterials.mockResolvedValue([{ id: '8', code: 'R1', description: 'Rolamento', unit: 'UN', priceUnit: 50 }]);
        form(draft({ items: [] }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Buscar material por nome ou código' }), 'ro');
        await userEvent.click(await screen.findByRole('button', { name: 'Incluir Rolamento' }));
        expect(screen.getByText('R1 - Rolamento')).toBeInTheDocument();
        expect(screen.getByText('UN')).toBeInTheDocument();
    });

    it('quantidade e valor unitário usam a máscara brasileira', async () => {
        form(draft());
        const qty = screen.getByLabelText('Quantidade de Rolamento');
        const price = screen.getByLabelText('Valor unitário de Rolamento');
        expect(qty).toHaveValue('10,00');
        expect(price).toHaveValue('50,00');
        await userEvent.clear(price);
        await userEvent.type(price, 'ab123456');
        expect(price).toHaveValue('1.234,56');
        await userEvent.clear(qty);
        await userEvent.type(qty, '250');
        expect(qty).toHaveValue('2,50');
        await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
        await waitFor(() => expect(svc.saveMaterialInvoice.mock.calls[0][1].items[0]).toMatchObject({ quantity: 2.5, unitPrice: 1234.56 }));
    });

    it('item consumido tem preço e remoção desabilitados', async () => {
        form(draft({ id: '41', status: 'finalized', items: [{ id: '1', materialId: '8', materialDescription: 'Rolamento', quantity: 10, unitPrice: 50, balance: 7 }] }), '41');
        expect(screen.getByLabelText('Valor unitário de Rolamento')).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Remover Rolamento' })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /finalizar/i })).not.toBeInTheDocument();
    });
});

describe('MaterialsDashboard — processo de compra', () => {
    it('com autorização não mostra notas', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('approval');
        wrap(<MaterialsDashboard onBack={jest.fn()} />);
        expect(await screen.findByText('Pendentes')).toBeInTheDocument();
        expect(screen.getByText('Alertas')).toBeInTheDocument();
        expect(screen.getByText('Compras')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /notas de entrada/i })).not.toBeInTheDocument();
    });

    it('compra direta: título Compras e abas Fornecedores, NFs de Entrada e Pendentes de NFs', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('direct');
        wrap(<MaterialsDashboard onBack={jest.fn()} />);
        const first = await screen.findByRole('tab', { name: 'Fornecedores' });
        const labels = screen.getAllByRole('tab').map(b => b.textContent).filter(t => /Fornecedores|NFs de Entrada|Pendentes de NFs/.test(t || ''));
        expect(labels).toEqual(['Fornecedores', 'NFs de Entrada', 'Pendentes de NFs']);
        expect(first).toBeInTheDocument();
        expect(screen.getByText('Compras')).toBeInTheDocument();
        expect(screen.queryByText('Pendentes')).not.toBeInTheDocument();
        expect(screen.queryByText('Alertas')).not.toBeInTheDocument();
    });

    it('voltando da visita aberta pelos pendentes, reabre a aba Pendentes de NFs só uma vez', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('direct');
        svc.getStockPendings.mockResolvedValue([{ ovamId: '4', materialId: '8', materialDescription: 'Rolamento', quantity: 3, visitId: '77', ovaId: '900', visitMask: '2345.1.2026.03', createdAt: '' }]);
        const open = jest.fn();
        const first = wrap(<MaterialsDashboard onBack={jest.fn()} onOpenVisitAsset={open} />);
        await userEvent.click(await screen.findByRole('tab', { name: 'Pendentes de NFs' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Visita 2345.1.2026.03' }));
        expect(open).toHaveBeenCalledWith('900');
        first.unmount();
        armPendingsReturn();
        const second = wrap(<MaterialsDashboard onBack={jest.fn()} onOpenVisitAsset={open} />);
        expect(await screen.findByRole('button', { name: 'Visita 2345.1.2026.03' })).toBeInTheDocument();
        second.unmount();
        wrap(<MaterialsDashboard onBack={jest.fn()} onOpenVisitAsset={open} />);
        expect(await screen.findByRole('tab', { name: 'Fornecedores', selected: true })).toBeInTheDocument();
    });

    it('compra direta: a aba troca o conteúdo mantendo as abas, sem Voltar', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('direct');
        svc.getSuppliers.mockResolvedValue([{ id: '3', name: 'Sul', isAvailable: true }]);
        svc.getMaterialInvoices.mockResolvedValue([]);
        wrap(<MaterialsDashboard onBack={jest.fn()} />);
        expect(await screen.findByText('Sul')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Novo' })).toBeInTheDocument();
        await userEvent.click(screen.getByRole('tab', { name: 'NFs de Entrada' }));
        expect(await screen.findByText('Nenhuma nota registrada.')).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Fornecedores' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    });

    it('compra direta: carregar uma aba não cobre a tela inteira', async () => {
        svc.getMyPurchaseFlow.mockResolvedValue('direct');
        svc.getSuppliers.mockResolvedValue([]);
        svc.getMaterialInvoices.mockReturnValue(new Promise(() => undefined));
        wrap(<MaterialsDashboard onBack={jest.fn()} />);
        await screen.findByText('Nenhum fornecedor cadastrado.');
        await userEvent.click(screen.getByRole('tab', { name: 'NFs de Entrada' }));
        expect((await screen.findByAltText('Loading...')).closest('.fixed')).toBeNull();
    });
});

describe('Fornecedores — pesquisa', () => {
    const lista = [
        { id: '3', name: 'Rolamentos Sul', document: '12345678000199', contactName: 'João', phone: '', email: '', isAvailable: true },
        { id: '4', name: 'Correias Norte', document: '98765432000111', contactName: 'Ana', phone: '', email: 'ana@norte.com', isAvailable: true },
    ];
    const abrir = async () => {
        svc.getSuppliers.mockResolvedValue(lista);
        wrap(<SuppliersList embedded />);
        await screen.findByText('Rolamentos Sul');
        return screen.getByRole('textbox', { name: 'Pesquisar fornecedor' });
    };

    it.each([
        ['rolam', 'Rolamentos Sul', 'Correias Norte'],
        ['joao', 'Rolamentos Sul', 'Correias Norte'],
        ['98.765.432', 'Correias Norte', 'Rolamentos Sul'],
        ['NORTE correias', 'Correias Norte', 'Rolamentos Sul'],
    ])('"%s" mostra só quem combina', async (termo, mostra, esconde) => {
        await userEvent.type(await abrir(), termo);
        expect(screen.getByText(mostra)).toBeInTheDocument();
        expect(screen.queryByText(esconde)).not.toBeInTheDocument();
    });

    it('pesquisa e botão Novo ficam na mesma linha', async () => {
        const campo = await abrir();
        expect(screen.getByTestId('supplier-toolbar')).toContainElement(campo);
        expect(screen.getByTestId('supplier-toolbar')).toContainElement(screen.getByRole('button', { name: 'Novo' }));
    });

    it('sem resultado avisa', async () => {
        await userEvent.type(await abrir(), 'xyz');
        expect(screen.getByText('Nenhum fornecedor encontrado para "xyz".')).toBeInTheDocument();
    });
});

describe('Fornecedor — CNPJ ou CPF', () => {
    const abrir = async () => {
        svc.getSuppliers.mockResolvedValue([]);
        svc.saveSupplier.mockResolvedValue({});
        wrap(<SuppliersList embedded />);
        await userEvent.click(await screen.findByRole('button', { name: 'Novo' }));
        await userEvent.type(screen.getByLabelText('Nome *'), 'Sul');
        return screen.getByLabelText('CNPJ ou CPF *');
    };
    const salvar = () => userEvent.click(screen.getByRole('button', { name: /salvar/i }));

    it('ignora letras e aplica a máscara', async () => {
        const campo = await abrir();
        await userEvent.type(campo, 'qw11222333000181');
        expect(campo).toHaveValue('11.222.333/0001-81');
        await salvar();
        await waitFor(() => expect(svc.saveSupplier).toHaveBeenCalled());
    });

    it.each([['', 'Informe o CNPJ ou CPF.'], ['52998224724', 'CPF inválido.'], ['11222333000180', 'CNPJ inválido.']])('"%s" não salva: %s', async (valor, erro) => {
        const campo = await abrir();
        if (valor) await userEvent.type(campo, valor);
        await salvar();
        expect(await screen.findByText(erro)).toBeInTheDocument();
        expect(svc.saveSupplier).not.toHaveBeenCalled();
    });

    it('telefone recebe máscara; incompleto não salva', async () => {
        await userEvent.type(await abrir(), '11222333000181');
        const fone = screen.getByLabelText('Telefone');
        await userEvent.type(fone, 'ab51999');
        expect(fone).toHaveValue('(51) 999');
        await salvar();
        expect(await screen.findByText('Telefone incompleto.')).toBeInTheDocument();
        await userEvent.type(fone, '990000');
        expect(fone).toHaveValue('(51) 99999-0000');
        await salvar();
        await waitFor(() => expect(svc.saveSupplier).toHaveBeenCalledWith(expect.objectContaining({ phone: '(51) 99999-0000' })));
    });
});

describe('Nota — cadastrar material que não existe', () => {
    const buscar = async (termo: string) => {
        svc.getMaterialsStatuses.mockResolvedValue([]);
        svc.getMaterialsTypes.mockResolvedValue([]);
        svc.checkMaterialCodeExists.mockResolvedValue(false);
        svc.createMaterial.mockResolvedValue({ id: '55', code: 'CR-1', description: 'Correia A42', unit: 'UN', priceUnit: 30 });
        form(draft({ items: [] }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Buscar material por nome ou código' }), termo);
    };

    it('sem resultado oferece o cadastro e inclui o novo material na nota', async () => {
        svc.getAvailableMaterials.mockResolvedValue([]);
        await buscar('Correia A42');
        expect(await screen.findByText('Nenhum material encontrado.')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: /cadastrar novo material/i }));
        expect(screen.getByPlaceholderText('Ex: Parafuso M8')).toHaveValue('Correia A42');
        // mesmos campos da página de material novo, com o almoxarifado da nota
        ['Descrição', 'Código', 'Unidade', 'Situação', 'Tipo', 'Preço Médio', 'Almoxarifado', 'Quantidade Inicial', 'Estoque Mínimo']
            .forEach(campo => expect(screen.getAllByText(campo).length).toBeGreaterThan(0));
        expect(screen.getByText(/deixe a quantidade inicial em 0/i)).toBeInTheDocument();
        await userEvent.type(screen.getByPlaceholderText('Ex: MAT-001'), 'CR-1');
        await userEvent.type(screen.getByPlaceholderText('Ex: UNID, KG, M2, LITRO'), 'UN');
        await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }));
        expect(await screen.findByLabelText('Quantidade de Correia A42')).toHaveValue('0,00');
        expect(screen.getByLabelText('Valor unitário de Correia A42')).toHaveValue('30,00');
        expect(svc.createMaterial.mock.calls[0][0]).toMatchObject({ warehouseId: '2', initialQuantity: 0, minStock: 0 });
        expect(screen.queryByPlaceholderText('Ex: MAT-001')).not.toBeInTheDocument();
    });

    it('digitação contínua faz uma só consulta, com o termo completo', async () => {
        svc.getAvailableMaterials.mockResolvedValue([]);
        await buscar('correia');
        await waitFor(() => expect(svc.getAvailableMaterials).toHaveBeenCalled());
        expect(svc.getAvailableMaterials.mock.calls).toEqual([['correia', 0, 20]]);
    });

    it('antes de buscar não mostra o botão', async () => {
        svc.getAvailableMaterials.mockResolvedValue([]);
        await buscar('c');
        expect(screen.queryByRole('button', { name: /cadastrar novo material/i })).not.toBeInTheDocument();
    });
});

describe('Nota — cadastrar fornecedor que não existe', () => {
    const filtrar = async (termo: string) => {
        form(draft({ supplierId: '', items: [] }));
        await userEvent.click(screen.getByRole('combobox', { name: /fornecedor/i }));
        await userEvent.type(screen.getByRole('textbox', { name: 'Filtrar opções...' }), termo);
    };
    const botao = () => screen.queryByRole('button', { name: /cadastrar novo fornecedor/i });
    const preencher = async () => {
        const novo = { id: '12', name: 'Norte', isAvailable: true };
        svc.saveSupplier.mockImplementation(async () => {
            svc.getSuppliers.mockResolvedValue([novo]);
            return novo;
        });
        expect(screen.getByLabelText('Nome *')).toHaveValue('Norte');
        await userEvent.type(screen.getByLabelText('CNPJ ou CPF *'), '11222333000181');
        await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }));
        await waitFor(() => expect(screen.getByRole('combobox', { name: /fornecedor/i })).toHaveTextContent('Norte'));
    };

    it('mostra o botão mesmo sem filtrar e abre o cadastro vazio', async () => {
        form(draft({ supplierId: '', items: [] }));
        await userEvent.click(screen.getByRole('combobox', { name: /fornecedor/i }));
        await userEvent.click(botao()!);
        expect(screen.getByLabelText('Nome *')).toHaveValue('');
    });

    it('oferece o cadastro com o nome digitado e seleciona o novo fornecedor', async () => {
        await filtrar('Norte');
        await userEvent.click(botao()!);
        await preencher();
    });

    it('sem resultado, Enter abre o cadastro', async () => {
        await filtrar('Norte{Enter}');
        await preencher();
    });
});
