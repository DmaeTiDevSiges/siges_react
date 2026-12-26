import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../../services/core/queryClient';
import { UiVersionProvider } from '../../../../contexts/UiVersionContext';
import { dataService } from '../../../../services/dataService';
import { SupplierTypeConflictError } from '../../../../utils/suppliers';
import { SupplierFormModal } from './SupplierFormModal';
import { SuppliersList } from './SuppliersList';
import { MaterialInvoiceForm } from './MaterialInvoiceForm';

jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getSuppliers: jest.fn(), saveSupplier: jest.fn(), addSupplierType: jest.fn(), countSupplierInvoices: jest.fn(), deleteSupplier: jest.fn(),
        getMaterialInvoices: jest.fn(), getWarehouses: jest.fn(),
    },
}));
let mockKeys: string[] = [];
const mockCan = (k: string) => mockKeys.includes(k);
jest.mock('../../../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: mockCan, canCreate: mockCan, canEdit: mockCan, canDelete: mockCan }) }));
jest.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: '1' } }), useOptionalAuth: () => undefined }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.setTimeout(60000);

const svc = dataService as unknown as Record<string, jest.Mock>;
const person = (id: string, name: string, supplierType: string) => ({ id, name, supplierType, document: '', contactName: '', phone: '', email: '', isAvailable: true });
const all = [person('1', 'Aço Sul', 'supplier'), person('2', 'Mecânica Norte', 'service'), person('3', 'Elétrica Leste', 'both')];
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}><UiVersionProvider>{node}</UiVersionProvider></QueryClientProvider>);

beforeEach(() => {
    jest.clearAllMocks();
    mockKeys = ['materials_invoices', 'services_invoices'];
    svc.getSuppliers.mockResolvedValue(all);
    svc.getMaterialInvoices.mockResolvedValue([]);
    svc.getWarehouses.mockResolvedValue([]);
});

describe('SupplierFormModal — tipo', () => {
    const open = (onSaved = jest.fn()) => {
        wrap(<SupplierFormModal supplier={{ name: 'Sul' }} defaultType="service" onClose={jest.fn()} onSaved={onSaved} />);
        return onSaved;
    };
    const fill = async () => {
        await userEvent.type(screen.getByLabelText('CNPJ ou CPF *'), '11222333000181');
        await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    };

    it('vem com o tipo de quem abriu e grava o escolhido', async () => {
        svc.saveSupplier.mockResolvedValue(person('9', 'Sul', 'both'));
        open();
        expect(screen.getByRole('radio', { name: 'Prest. serviço' })).toBeChecked();
        await userEvent.click(screen.getByRole('radio', { name: 'Ambos' }));
        await fill();
        await waitFor(() => expect(svc.saveSupplier).toHaveBeenCalledWith(expect.objectContaining({ supplierType: 'both' })));
    });

    it('CNPJ já cadastrado com outro tipo: oferece usar para ambos', async () => {
        svc.saveSupplier.mockRejectedValue(new SupplierTypeConflictError('3', 'Sul Ltda'));
        const both = person('3', 'Sul Ltda', 'both');
        svc.addSupplierType.mockResolvedValue(both);
        const onSaved = open();
        await fill();
        expect(await screen.findByText(/Sul Ltda já está cadastrado com outro tipo\. Usar para ambos\?/)).toBeInTheDocument();
        expect(onSaved).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'Usar para ambos' }));
        await waitFor(() => expect(svc.addSupplierType).toHaveBeenCalledWith('3', 'service'));
        expect(onSaved).toHaveBeenCalledWith(both);
    });
});

describe('SupplierFormModal — tipos permitidos', () => {
    const radios = () => screen.getAllByRole('radio').map(r => (r.closest('label') as HTMLElement).textContent);
    it('só NF de material: só Fornecedor', () => {
        mockKeys = ['materials_invoices'];
        wrap(<SupplierFormModal supplier={{}} defaultType="service" onClose={jest.fn()} onSaved={jest.fn()} />);
        expect(radios()).toEqual(['Fornecedor']);
        expect(screen.getByRole('radio', { name: 'Fornecedor' })).toBeChecked();
    });
    it('só NF de serviço: só Prest. serviço', () => {
        mockKeys = ['services_invoices'];
        wrap(<SupplierFormModal supplier={{}} defaultType="supplier" onClose={jest.fn()} onSaved={jest.fn()} />);
        expect(radios()).toEqual(['Prest. serviço']);
    });
    it('cadastro existente de outro tipo continua mostrando o tipo dele', () => {
        mockKeys = ['services_invoices'];
        wrap(<SupplierFormModal supplier={{ id: '3', supplierType: 'both' }} onClose={jest.fn()} onSaved={jest.fn()} />);
        expect(radios()).toEqual(['Prest. serviço', 'Ambos']);
        expect(screen.getByRole('radio', { name: 'Ambos' })).toBeChecked();
    });
});

describe('SuppliersList — tipo', () => {
    it('mostra o tipo e filtra: prestador inclui ambos', async () => {
        wrap(<SuppliersList embedded />);
        expect(await screen.findByText('Aço Sul')).toBeInTheDocument();
        expect(screen.getAllByTestId('supplier-type').map(e => e.textContent)).toEqual(['Fornecedor', 'Prest. serviço', 'Ambos']);
        await userEvent.click(screen.getByRole('button', { name: 'Prest. serviço' }));
        expect(screen.queryByText('Aço Sul')).not.toBeInTheDocument();
        expect(screen.getByText('Mecânica Norte')).toBeInTheDocument();
        expect(screen.getByText('Elétrica Leste')).toBeInTheDocument();
    });

    it('prestadores: abre só com a permissão de NF de serviço e edita o que ela cobre', async () => {
        mockKeys = ['services_invoices'];
        svc.getSuppliers.mockResolvedValue(all.slice(1));
        wrap(<SuppliersList embedded context="service" />);
        expect(await screen.findByText('Mecânica Norte')).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: 'Editar fornecedor' })).toHaveLength(2);
        await userEvent.click(screen.getByRole('button', { name: 'Novo' }));
        expect(screen.getByRole('radio', { name: 'Prest. serviço' })).toBeChecked();
    });

    it('prestadores sem permissão: não consulta', () => {
        mockKeys = ['materials_invoices'];
        wrap(<SuppliersList embedded context="service" />);
        expect(screen.getByText(/sem permissão/i)).toBeInTheDocument();
        expect(svc.getSuppliers).not.toHaveBeenCalled();
    });
});

describe('MaterialInvoiceForm — tipo', () => {
    it('não oferece quem é só prestador de serviço', async () => {
        wrap(<MaterialInvoiceForm onSaved={jest.fn()} onCancel={jest.fn()} />);
        await waitFor(() => expect(svc.getSuppliers).toHaveBeenCalled());
        await userEvent.click(screen.getByRole('combobox', { name: /fornecedor/i }));
        expect(await screen.findByRole('option', { name: 'Aço Sul' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'Elétrica Leste' })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: 'Mecânica Norte' })).not.toBeInTheDocument();
    });
});

describe('SuppliersList — textos conforme a tela', () => {
    it('em serviços de terceiros fala em prestador', async () => {
        wrap(<SuppliersList embedded context="service" />);
        const search = await screen.findByRole('textbox', { name: 'Pesquisar prestador' });
        await userEvent.type(search, 'xyz');
        expect(await screen.findByText('Nenhum prestador encontrado para "xyz".')).toBeInTheDocument();
        expect(screen.queryByText(/fornecedor encontrado/)).not.toBeInTheDocument();
    });

    it('sem cadastros, também fala em prestador', async () => {
        svc.getSuppliers.mockResolvedValue([]);
        wrap(<SuppliersList embedded context="service" />);
        expect(await screen.findByText('Nenhum prestador cadastrado.')).toBeInTheDocument();
    });
});
