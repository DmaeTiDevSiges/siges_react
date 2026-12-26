import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getCurrentUser: jest.fn().mockResolvedValue({ id: '5' }),
        getAssetTags: jest.fn().mockResolvedValue([{ id: '3', code: '', description: 'Bombas' }]),
        getAssetTagSubs: jest.fn().mockResolvedValue([{ id: '4', parentId: '3', code: '', description: 'B01' }]),
        findUnitAssetTag: jest.fn().mockResolvedValue(null),
        createUnitAssetTag: jest.fn().mockResolvedValue({}),
        updateUnitAssetTag: jest.fn().mockResolvedValue({}),
    },
}));
jest.mock('../../components/units/UnitPositionMap', () => ({
    UnitPositionMap: ({ value, onChange, address, onAddressChange }: any) => (
        <div>
            <input aria-label="end" value={address} onChange={e => onAddressChange(e.target.value)} />
            <span data-testid="loc">{value ? `${value.latitude},${value.longitude}` : 'vazio'}</span>
            <button type="button" onClick={() => onChange(null)}>limpar-mapa</button>
        </div>
    ),
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { UnitAssetTagForm } from './UnitAssetTagForm';

const sector = (extra: any = {}) => ({ id: 8, asset_tag_id: 3, asset_tag_sub_id: 4, asset_available_rate: 0, is_active: true, ...extra }) as any;
const form = (sectorData: any) => <UnitAssetTagForm isOpen onClose={jest.fn()} unitId="13" sectorData={sectorData} />;
const open = async (sectorData: any = null) => {
    const view = render(form(sectorData));
    await act(async () => { });
    return view;
};
const submit = async (name: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

beforeEach(() => jest.clearAllMocks());

describe('UnitAssetTagForm — localização', () => {
    it('incluir envia o endereço digitado, sem espaços sobrando', async () => {
        await open();
        const pick = async (index: number, option: string) => {
            await act(async () => { fireEvent.click(screen.getAllByRole('combobox')[index]); });
            await act(async () => { fireEvent.click(screen.getByRole('option', { name: option })); });
        };
        await pick(0, 'Bombas');
        await pick(1, 'B01');
        fireEvent.change(screen.getByLabelText('end'), { target: { value: '  Rua A, 10 ' } });
        await submit(/incluir/i);
        expect(dataService.createUnitAssetTag).toHaveBeenCalledWith(expect.objectContaining({ address: 'Rua A, 10' }));
    });

    it('editar carrega o endereço salvo e só regrava se mudar', async () => {
        await open(sector({ address: 'Rua A' }));
        expect(screen.getByLabelText('end')).toHaveValue('Rua A');
        await submit(/confirmar edição/i);
        expect((dataService.updateUnitAssetTag as jest.Mock).mock.calls[0][1]).not.toHaveProperty('address');
    });

    it('apagar o endereço envia null', async () => {
        await open(sector({ address: 'Rua A' }));
        fireEvent.change(screen.getByLabelText('end'), { target: { value: '' } });
        await submit(/confirmar edição/i);
        expect(dataService.updateUnitAssetTag).toHaveBeenCalledWith(8, expect.objectContaining({ address: null }));
    });

    it('o modal ocupa a largura da web e a tela do celular', async () => {
        await open();
        const box = screen.getByRole('dialog').querySelector('.max-w-2xl');
        expect(box).toHaveClass('max-h-modal-safe-92');
    });

    it('o mapa vem logo abaixo das grandezas, antes do rateio', async () => {
        await open();
        const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        const map = screen.getByTestId('loc');
        expect(follows(screen.getByText('Pressão'), map)).toBe(true);
        expect(follows(map, screen.getByText(/rateio disponibilidade/i))).toBe(true);
    });

    it('incluir sem marcar envia latitude e longitude null', async () => {
        await open();
        const pick = async (index: number, option: string) => {
            await act(async () => { fireEvent.click(screen.getAllByRole('combobox')[index]); });
            await act(async () => { fireEvent.click(screen.getByRole('option', { name: option })); });
        };
        await pick(0, 'Bombas');
        await pick(1, 'B01');
        await submit(/incluir/i);
        expect(dataService.createUnitAssetTag).toHaveBeenCalledWith(expect.objectContaining({ latitude: null, longitude: null }));
    });

    it('editar sem tocar no mapa não regrava a localização (dado antigo na tela não apaga a salva)', async () => {
        await open(sector({ latitude: -29.9, longitude: -51.1 }));
        expect(screen.getByTestId('loc')).toHaveTextContent('-29.9,-51.1');
        await submit(/confirmar edição/i);
        const [, payload] = (dataService.updateUnitAssetTag as jest.Mock).mock.calls[0];
        expect(payload).not.toHaveProperty('latitude');
        expect(payload).not.toHaveProperty('longitude');
    });

    it('remover envia null', async () => {
        await open(sector({ latitude: -29.9, longitude: -51.1 }));
        fireEvent.click(screen.getByText('limpar-mapa'));
        await submit(/confirmar edição/i);
        expect(dataService.updateUnitAssetTag).toHaveBeenCalledWith(8, expect.objectContaining({ latitude: null, longitude: null }));
    });

    it('abrir outro setor sem localização não herda a anterior', async () => {
        const view = await open(sector({ latitude: -29.9, longitude: -51.1 }));
        view.rerender(form(sector({ id: 9 })));
        await act(async () => { });
        expect(screen.getByTestId('loc')).toHaveTextContent('vazio');
    });
});

describe('UnitAssetTagForm — registrador obrigatório', () => {
    const toggle = () => screen.getByRole('switch', { name: 'Registrador Operação' });
    const unitField = () => screen.getByRole('textbox', { name: /unidade operação/i });
    const lastUpdate = () => (dataService.updateUnitAssetTag as jest.Mock).mock.calls[0][1];

    it('a unidade de operação fica entre o texto Registrador Operação e a chave', async () => {
        await open(sector({ operation_unit: 'h' }));
        const unit = unitField();
        expect(unit).toHaveValue('h');
        const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        expect(follows(screen.getByText('Registrador Operação'), unit)).toBe(true);
        expect(follows(unit, toggle())).toBe(true);
    });

    it('com a chave ligada, a unidade de operação é obrigatória', async () => {
        await open(sector({ operation_unit: null }));
        expect(unitField()).not.toBeRequired();
        fireEvent.click(toggle());
        expect(unitField()).toBeRequired();
        fireEvent.change(unitField(), { target: { value: '  ' } });
        await submit(/confirmar edição/i);
        expect(toast.error).toHaveBeenCalledWith('Informe a Unidade de Operação (km, h, m³) do registrador');
        expect(dataService.updateUnitAssetTag).not.toHaveBeenCalled();

        fireEvent.change(unitField(), { target: { value: ' h ' } });
        await submit(/confirmar edição/i);
        expect(lastUpdate()).toMatchObject({ requiresRecorder: true, operationUnit: 'h' });
    });

    it('com a chave desligada, a unidade de operação continua opcional', async () => {
        await open(sector({ operation_unit: null }));
        await submit(/confirmar edição/i);
        expect(dataService.updateUnitAssetTag).toHaveBeenCalled();
    });

    it('setor novo nasce opcional; ligar a chave inclui como obrigatório', async () => {
        await open();
        expect(toggle()).toHaveAttribute('aria-checked', 'false');
        fireEvent.click(toggle());
        fireEvent.change(unitField(), { target: { value: 'h' } });
        const pick = async (index: number, option: string) => {
            await act(async () => { fireEvent.click(screen.getAllByRole('combobox')[index]); });
            await act(async () => { fireEvent.click(screen.getByRole('option', { name: option })); });
        };
        await pick(0, 'Bombas');
        await pick(1, 'B01');
        await submit(/incluir/i);
        expect(dataService.createUnitAssetTag).toHaveBeenCalledWith(expect.objectContaining({ requiresRecorder: true }));
    });

    it('editar abre com o que está salvo e desligar grava', async () => {
        await open(sector({ requires_recorder: true }));
        expect(toggle()).toHaveAttribute('aria-checked', 'true');
        fireEvent.click(toggle());
        await submit(/confirmar edição/i);
        expect(lastUpdate()).toMatchObject({ requiresRecorder: false });
    });

    it('sem tocar na chave não regrava (cópia antiga do aparelho não desfaz a marcação)', async () => {
        await open(sector());
        await submit(/confirmar edição/i);
        expect(lastUpdate()).not.toHaveProperty('requiresRecorder');
    });

    it('abrir outro setor não herda a chave', async () => {
        const view = await open(sector({ requires_recorder: true }));
        view.rerender(form(sector({ id: 9 })));
        await act(async () => { });
        expect(toggle()).toHaveAttribute('aria-checked', 'false');
    });
});
