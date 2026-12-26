import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { UiVersionProvider } from '../../../contexts/UiVersionContext';
import { OrderVisitVehiclesList } from './OrderVisitVehiclesList';
import { dataService } from '../../../services/dataService';
import { toast } from 'sonner';

jest.mock('../../../services/dataService', () => ({
    dataService: {
        getOrderVisitVehicles: jest.fn(),
        getRentalContracts: jest.fn(),
        getPreviousVehicleOdometer: jest.fn(),
        getCurrentUser: jest.fn(),
        updateVehicleKm: jest.fn(),
        findVehicleKmConflict: jest.fn(),
        updateVehicleDiscount: jest.fn(),
        searchVehicles: jest.fn(),
        addVehicleToOrderVisit: jest.fn(),
        getOrderVisitById: jest.fn(),
        getContractAdFactors: jest.fn(),
        addIdleToOrderVisit: jest.fn(),
    },
    competenceLabel: (m: string) => m,
    previousCompetenceMonth: (m: string) => m,
}));
let mockShowCosts = true;
jest.mock('../../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => mockShowCosts }),
}));
jest.mock('../../../contexts/AuthContext', () => ({ useOptionalAuth: () => null, useAuth: () => ({ currentUser: { id: '1' } }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn() } }));

const svc = dataService as unknown as Record<string, jest.Mock>;

const renderList = async () => {
    render(<OrderVisitVehiclesList visitId="1" />);
    const inicio = await screen.findByLabelText('INÍCIO') as HTMLInputElement;
    const fim = screen.getByLabelText('FIM') as HTMLInputElement;
    return { inicio, fim };
};

const digitar = (input: HTMLInputElement, value: string) => {
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
};

describe('OrderVisitVehiclesList - quilometragem', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getOrderVisitVehicles.mockResolvedValue([
            { id: '10', vehicleId: '5', plates: 'ABC1D23', recorderStart: 1000, recorderEnd: 1020, valueUnit: 1, valueTotal: 20 },
        ]);
        svc.getRentalContracts.mockResolvedValue([]);
        svc.getPreviousVehicleOdometer.mockResolvedValue(990);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.updateVehicleKm.mockResolvedValue(undefined);
        svc.findVehicleKmConflict.mockResolvedValue(null);
    });

    it.each([
        ['FIM', '1100', [undefined, 1100]],
        ['INÍCIO', '990', [990, undefined]],
    ] as const)('alterar %s com diferença acima de 50 km só grava após confirmar', async (campo, valor, args) => {
        // INÍCIO: o fim 1060 faz o novo início 990 passar de 50 km
        svc.getOrderVisitVehicles.mockResolvedValue([
            { id: '10', vehicleId: '5', plates: 'ABC1D23', recorderStart: 1000, recorderEnd: 1045, valueUnit: 1, valueTotal: 45 },
        ]);
        const { inicio, fim } = await renderList();
        digitar(campo === 'FIM' ? fim : inicio, valor);

        expect(await screen.findByText('Confirmar quilometragem')).toBeTruthy();
        expect(svc.updateVehicleKm).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
        await waitFor(() => expect(svc.updateVehicleKm).toHaveBeenCalledWith('10', ...args));
    });

    it('"Corrigir" volta ao valor original sem gravar', async () => {
        const { fim } = await renderList();
        digitar(fim, '1100');
        fireEvent.click(await screen.findByRole('button', { name: 'Corrigir' }));

        expect(fim.value).toBe('1020');
        expect(svc.updateVehicleKm).not.toHaveBeenCalled();
    });

    it('Início abaixo do último registrado grava quando a faixa está livre', async () => {
        const { inicio } = await renderList();
        digitar(inicio, '980');

        await waitFor(() => expect(svc.updateVehicleKm).toHaveBeenCalledWith('10', 980, undefined));
        expect(svc.findVehicleKmConflict).toHaveBeenCalledWith('5', '10', 980, 1020);
    });

    it('faixa ocupada restaura o valor e avisa', async () => {
        svc.findVehicleKmConflict.mockResolvedValue({ start: 880, end: 950, visitMask: 'V-1' });
        const { inicio } = await renderList();
        digitar(inicio, '900');

        await waitFor(() => expect(inicio.value).toBe('1000'));
        expect(toast.error).toHaveBeenCalledWith('A faixa 900–1.020 cruza a faixa 880–950 já lançada para este veículo em outra visita (V-1). Para mover o lançamento para outro trecho, apague o Fim antes.');
        expect(svc.updateVehicleKm).not.toHaveBeenCalled();
    });

    it('Km digitado com ponto de milhar é lido como inteiro', async () => {
        const { fim } = await renderList();
        digitar(fim, '1.030');

        await waitFor(() => expect(svc.updateVehicleKm).toHaveBeenCalledWith('10', undefined, 1030));
        expect(svc.findVehicleKmConflict).toHaveBeenCalledWith('5', '10', 1000, 1030);
    });

    it('falha na consulta de faixa não impede gravar', async () => {
        svc.findVehicleKmConflict.mockRejectedValue(new Error('rede'));
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { fim } = await renderList();
        digitar(fim, '1030');

        await waitFor(() => expect(svc.updateVehicleKm).toHaveBeenCalledWith('10', undefined, 1030));
    });

    it('durante a consulta de faixa os campos de Km ficam somente leitura', async () => {
        let liberar!: (v: null) => void;
        svc.findVehicleKmConflict.mockReturnValue(new Promise(resolve => { liberar = resolve; }));
        const { inicio, fim } = await renderList();
        digitar(fim, '1030');

        await waitFor(() => expect(inicio.readOnly).toBe(true));
        expect(fim.readOnly).toBe(true);
        liberar(null);
        await waitFor(() => expect(inicio.readOnly).toBe(false));
    });

    it('salto acima de 500 km pede confirmação', async () => {
        svc.getOrderVisitVehicles.mockResolvedValue([
            { id: '10', vehicleId: '5', plates: 'ABC1D23', recorderStart: 1000, recorderEnd: 0, valueUnit: 1, valueTotal: 0 },
        ]);
        const { inicio } = await renderList();
        digitar(inicio, '1491');

        expect(await screen.findByText(/acima do maior registrado/)).toBeTruthy();
        expect(svc.updateVehicleKm).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
        await waitFor(() => expect(svc.updateVehicleKm).toHaveBeenCalledWith('10', 1491, undefined));
    });

    it('Fim menor que o Início mantém o valor original', async () => {
        const { fim } = await renderList();
        digitar(fim, '500');

        expect(fim.value).toBe('1020');
        expect(svc.updateVehicleKm).not.toHaveBeenCalled();
    });

    it('erro ao salvar devolve o valor original', async () => {
        svc.updateVehicleKm.mockRejectedValue(new Error('sem contrato'));
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { fim } = await renderList();
        digitar(fim, '1030');

        await waitFor(() => expect(fim.value).toBe('1020'));
    });

    it('sair do campo sem alterar não grava nem pede confirmação', async () => {
        const { inicio, fim } = await renderList();
        digitar(inicio, '1000');
        digitar(fim, '1020');

        expect(svc.updateVehicleKm).not.toHaveBeenCalled();
        expect(screen.queryByText('Confirmar quilometragem')).toBeNull();
    });
});

describe('OrderVisitVehiclesList - modo empilhado (dentro de modal)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getOrderVisitVehicles.mockResolvedValue([]);
        svc.getRentalContracts.mockResolvedValue([]);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
    });

    it('stacked: a busca ocupa a largura toda (sem grade de 2 colunas nem cartão lateral)', async () => {
        const { container } = render(<OrderVisitVehiclesList visitId="1" stacked />);
        await screen.findByLabelText('Buscar placa ou modelo...');
        expect(container.querySelector('.lg\\:grid')).toBeNull();
        expect(container.querySelector('.lg\\:sticky')).toBeNull();
    });

    it('sem stacked mantém a grade de 2 colunas no desktop', async () => {
        const { container } = render(<OrderVisitVehiclesList visitId="1" />);
        await screen.findByLabelText('Buscar placa ou modelo...');
        expect(container.querySelector('.lg\\:grid')).not.toBeNull();
    });
});

describe('OrderVisitVehiclesList - foto do odômetro', () => {
    beforeEach(() => {
        svc.getOrderVisitVehicles.mockResolvedValue([{ id: '10', vehicleId: '5', plates: 'ABC1D23' }]);
        svc.getRentalContracts.mockResolvedValue([]);
        svc.getPreviousVehicleOdometer.mockResolvedValue(null);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
    });

    it('oferece a foto inicial e a final', async () => {
        render(<OrderVisitVehiclesList visitId="1" />);
        expect(await screen.findByRole('button', { name: 'Anexar foto do odômetro inicial' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Anexar foto do odômetro final' })).toBeTruthy();
    });

    it('na abertura da visita oferece só a foto inicial', async () => {
        render(<OrderVisitVehiclesList visitId="1" initialPhotoOnly />);
        expect(await screen.findByRole('button', { name: 'Anexar foto do odômetro inicial' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Anexar foto do odômetro final' })).toBeNull();
    });
});

describe('OrderVisitVehiclesList - A/D do Km rodado', () => {
    const linha = { id: '10', vehicleId: '5', plates: 'ABC1D23', recorderStart: 1000, recorderEnd: 1020, valueUnit: 1, valueTotal: 18, discount: 0.9, costType: 'odometer' };
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getOrderVisitVehicles.mockResolvedValue([linha]);
        svc.getRentalContracts.mockResolvedValue([]);
        svc.getPreviousVehicleOdometer.mockResolvedValue(990);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.updateVehicleKm.mockResolvedValue(undefined);
        svc.updateVehicleDiscount.mockResolvedValue(undefined);
    });
    const ad = () => screen.findByLabelText('A / D (fator)') as Promise<HTMLInputElement>;

    it('editar o A/D grava e atualiza o total', async () => {
        render(<OrderVisitVehiclesList visitId="1" />);
        const campo = await ad();
        expect(campo.value).toBe('0,9');
        digitar(campo, '0,8');
        await waitFor(() => expect(svc.updateVehicleDiscount).toHaveBeenCalledWith('10', 0.8));
        expect(screen.getAllByText('R$ 16,00').length).toBeGreaterThan(0);
    });

    it('valor inválido volta ao anterior sem gravar', async () => {
        render(<OrderVisitVehiclesList visitId="1" />);
        const campo = await ad();
        digitar(campo, '0');
        expect(campo.value).toBe('0,9');
        expect(svc.updateVehicleDiscount).not.toHaveBeenCalled();
    });

    it('falha ao gravar restaura o valor', async () => {
        svc.updateVehicleDiscount.mockRejectedValue(new Error('Visita arquivada'));
        render(<OrderVisitVehiclesList visitId="1" />);
        const campo = await ad();
        digitar(campo, '0,8');
        await waitFor(() => expect(campo.value).toBe('0,9'));
    });

    it('alterar o Km mantém o A/D no total', async () => {
        render(<OrderVisitVehiclesList visitId="1" />);
        await ad();
        digitar(screen.getByLabelText('FIM') as HTMLInputElement, '1030');
        await waitFor(() => expect(screen.getAllByText('R$ 27,00').length).toBeGreaterThan(0));
    });

    it('somente leitura quando não editável', async () => {
        render(<OrderVisitVehiclesList visitId="1" isEditable={false} />);
        expect(await ad()).toBeDisabled();
    });

    it.each(['idle', 'rental', 'variable', 'rate'])('linha %s não tem campo de A/D', async (costType) => {
        svc.getOrderVisitVehicles.mockResolvedValue([{ ...linha, costType }]);
        render(<OrderVisitVehiclesList visitId="1" />);
        await screen.findByText('ABC1D23', { exact: false });
        expect(screen.queryByLabelText('A / D (fator)')).toBeNull();
    });

    it('sem permissão de custos: vê o A/D e o valor, sem poder alterar', async () => {
        mockShowCosts = false;
        render(<OrderVisitVehiclesList visitId="1" />);
        expect(await screen.findByLabelText('A / D (fator)')).toBeDisabled();
        expect(screen.getByLabelText('FIM')).toBeEnabled();
        expect(screen.getAllByText('R$ 18,00').length).toBeGreaterThan(0);
        mockShowCosts = true;
    });

    it('com permissão de custos associa direto, sem janela', async () => {
        svc.getOrderVisitVehicles.mockResolvedValue([]);
        svc.searchVehicles.mockResolvedValue([{ id: '6', plates: 'XYZ9K88', model: 'Strada' }]);
        svc.getOrderVisitById.mockResolvedValue({ id: 1, o_contract_id: 7 });
        svc.getContractAdFactors.mockResolvedValue({ services: 1, materials: 1, km: 0.9 });
        svc.addVehicleToOrderVisit.mockResolvedValue(undefined);
        render(<UiVersionProvider><OrderVisitVehiclesList visitId="1" /></UiVersionProvider>);
        fireEvent.change(await screen.findByLabelText('Buscar placa ou modelo...'), { target: { value: 'xyz' } });
        const card = (await screen.findByText('XYZ9K88')).closest('.justify-between') as HTMLElement;
        fireEvent.click(within(card).getByRole('button'));
        await waitFor(() => expect(svc.addVehicleToOrderVisit).toHaveBeenCalledWith('1', '6', '1', { discount: 0.9 }));
        expect(screen.queryByRole('button', { name: /^incluir$/i })).toBeNull();
    });
});

describe('OrderVisitVehiclesList - aprovação financeira', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        svc.getOrderVisitVehicles.mockResolvedValue([{ id: '10', vehicleId: '5', plates: 'ABC1D23', recorderStart: 1000, recorderEnd: 1020, valueUnit: 1, valueTotal: 20 }]);
        svc.getRentalContracts.mockResolvedValue([]);
        svc.getPreviousVehicleOdometer.mockResolvedValue(990);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
    });

    it('custos aprovados: somente leitura, com aviso', async () => {
        render(<OrderVisitVehiclesList visitId="1" costsApproved />);
        expect(await screen.findByLabelText('INÍCIO')).toBeDisabled();
        expect(screen.getByLabelText('FIM')).toBeDisabled();
        expect(screen.getByLabelText('A / D (fator)')).toBeDisabled();
        expect(screen.getByText(/aprovação financeira realizada/i)).toBeInTheDocument();
        expect(screen.queryByLabelText('Buscar placa ou modelo...')).toBeNull();
    });
});

describe('OrderVisitVehiclesList - ociosidade', () => {
    const comKm = (recorderStart: number | null, recorderEnd: number | null) =>
        svc.getOrderVisitVehicles.mockResolvedValue([
            { id: '10', vehicleId: '5', plates: 'FUY7I67', recorderStart, recorderEnd, valueUnit: 2.3, valueTotal: 0 },
        ]);

    beforeEach(() => {
        jest.clearAllMocks();
        mockShowCosts = true;
        svc.getRentalContracts.mockResolvedValue([{ id: '1', vehicleId: '5', active: true, monthlyValue: 10330.98, valueUnit: 2.3 }]);
        svc.getPreviousVehicleOdometer.mockResolvedValue(null);
        svc.getCurrentUser.mockResolvedValue({ id: '1' });
        svc.addIdleToOrderVisit.mockResolvedValue(undefined);
    });

    it.each([[null], [0]])('contrato com aluguel e R$/km, Km %s: registra a mensalidade com os centavos', async km => {
        comKm(km, km);
        render(<OrderVisitVehiclesList visitId="1" />);
        fireEvent.click(await screen.findByRole('button', { name: /Registrar ociosidade/ }));
        expect(screen.getByDisplayValue('10.330,98')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Competência'), { target: { value: '2026-12' } });
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
        await waitFor(() => expect(svc.addIdleToOrderVisit).toHaveBeenCalledWith('1', '5', '1', 10330.98, '2026-12'));
    });

    it('no cartão estreito (celular), competência e aluguel ficam um abaixo do outro', async () => {
        comKm(null, null);
        render(<OrderVisitVehiclesList visitId="1" />);
        fireEvent.click(await screen.findByRole('button', { name: /Registrar ociosidade/ }));
        const fields = screen.getByTestId('idle-fields');
        expect(fields).toContainElement(screen.getByLabelText('Competência'));
        expect(fields).toContainElement(screen.getByDisplayValue('10.330,98'));
        // Lado a lado só quando o cartão tem largura para mostrar os dois valores inteiros.
        expect(fields).toHaveClass('grid-cols-1', '@min-[420px]:grid-cols-2');
        expect(fields.parentElement).toHaveClass('@container');
    });

    it('com Km inicial apontado o veículo não está parado', async () => {
        comKm(1000, null);
        await renderList();
        await waitFor(() => expect(svc.getRentalContracts).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: /Registrar ociosidade/ })).toBeNull();
    });

    it('ociosidade registrada soma no total da visita, em moeda brasileira', async () => {
        svc.getOrderVisitVehicles.mockResolvedValue([
            { id: '11', vehicleId: '5', plates: 'FUY7I67', costType: 'idle', amount: 1, valueUnit: 10330.98, valueTotal: 10330.98 },
        ]);
        render(<OrderVisitVehiclesList visitId="1" />);
        // Total da visita e cartão do veículo
        expect(await screen.findAllByText('R$ 10.330,98')).toHaveLength(2);
    });
});
