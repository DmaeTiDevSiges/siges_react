import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getCurrentUser: jest.fn().mockResolvedValue({ id: '5' }),
        getAssetTags: jest.fn().mockResolvedValue([{ id: '3', code: '', description: 'Bombas' }, { id: '6', code: '', description: 'Painéis' }]),
        getAssetTagSubs: jest.fn().mockResolvedValue([
            { id: '4', parentId: '3', code: '', description: 'B01' },
            { id: '5', parentId: '3', code: '', description: 'B02' },
            { id: '7', parentId: '6', code: '', description: 'P01' },
        ]),
        findUnitAssetTag: jest.fn(),
        createUnitAssetTag: jest.fn().mockResolvedValue({}),
        updateUnitAssetTag: jest.fn().mockResolvedValue({}),
    },
}));
jest.mock('../../components/units/UnitPositionMap', () => ({ UnitPositionMap: () => null }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { UnitAssetTagForm } from './UnitAssetTagForm';

const ds = dataService as unknown as Record<string, jest.Mock>;
const sector = (extra: object = {}) => ({ id: 8, asset_tag_id: 3, asset_tag_sub_id: 4, asset_available_rate: 0, is_active: true, ...extra }) as never;
const open = async (sectorData: never | null = null) => {
    render(<UnitAssetTagForm isOpen onClose={jest.fn()} unitId="13" sectorData={sectorData} />);
    await act(async () => { });
};
const combo = (index: number) => screen.getAllByRole('combobox')[index];
const openList = async (index: number) => { await act(async () => { fireEvent.click(combo(index)); }); };
const pick = async (index: number, option: string) => {
    await openList(index);
    await act(async () => { fireEvent.click(screen.getByRole('option', { name: option })); });
};
const submit = async (name: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

beforeEach(() => { jest.clearAllMocks(); ds.findUnitAssetTag.mockResolvedValue(null); });

describe('UnitAssetTagForm — par setor e posição', () => {
    it('só oferece as posições do setor escolhido', async () => {
        await open();
        expect(combo(1)).toHaveAttribute('aria-disabled', 'true');
        await pick(0, 'Bombas');
        await openList(1);
        expect(screen.getByRole('option', { name: 'B01' })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: /P01/ })).toBeNull();
    });

    it('posição sem setor no cadastro aparece em qualquer setor', async () => {
        ds.getAssetTagSubs.mockResolvedValueOnce([{ id: '9', parentId: '', code: '', description: 'GMB 1' }]);
        await open(sector({ asset_tag_sub_id: null }));
        await openList(1);
        expect(screen.getByRole('option', { name: 'GMB 1' })).toBeInTheDocument();
    });

    it('trocar o setor limpa a posição', async () => {
        await open();
        await pick(0, 'Bombas');
        await pick(1, 'B01');
        await pick(0, 'Painéis');
        await submit(/incluir/i);
        expect(toast.error).toHaveBeenCalledWith('Selecione uma Posição');
        expect(ds.createUnitAssetTag).not.toHaveBeenCalled();
    });

    it('grava o nome com ">"', async () => {
        await open();
        await pick(0, 'Bombas');
        await pick(1, 'B01');
        await submit(/incluir/i);
        expect(ds.createUnitAssetTag).toHaveBeenCalledWith(expect.objectContaining({ assetTagTagSubDescription: 'Bombas > B01' }));
    });

    it.each([
        [true, 'Esta unidade já tem Bombas > B01.'],
        [false, 'Esta unidade já tem Bombas > B01, mas está inativo. Edite o cartão e ligue a chave Ativo.'],
    ])('não inclui par repetido (ativo: %s)', async (isActive, message) => {
        ds.findUnitAssetTag.mockResolvedValue({ id: 20, isActive });
        await open();
        await pick(0, 'Bombas');
        await pick(1, 'B01');
        await submit(/incluir/i);
        expect(ds.findUnitAssetTag).toHaveBeenCalledWith(13, 3, 4, undefined);
        expect(toast.error).toHaveBeenCalledWith(message);
        expect(ds.createUnitAssetTag).not.toHaveBeenCalled();
    });

    it('editar sem trocar o par acerta o nome antigo incompleto', async () => {
        await open(sector({ asset_tag_tag_sub_description: 'B01' }));
        await submit(/confirmar edição/i);
        expect(ds.findUnitAssetTag).not.toHaveBeenCalled();
        expect(ds.updateUnitAssetTag.mock.calls[0][1].assetTagTagSubDescription).toBe('Bombas > B01');
    });

    it('não regrava o nome quando a posição gravada está fora da lista de ativas', async () => {
        await open(sector({ asset_tag_sub_id: 99, asset_tag_tag_sub_description: 'Bombas > B99' }));
        await submit(/confirmar edição/i);
        expect(ds.updateUnitAssetTag.mock.calls[0][1].assetTagTagSubDescription).toBeUndefined();
    });

    it('editar sem trocar o par não confere repetido nem regrava o nome', async () => {
        await open(sector({ asset_tag_tag_sub_description: 'Bombas > B01' }));
        await submit(/confirmar edição/i);
        expect(ds.findUnitAssetTag).not.toHaveBeenCalled();
        expect(ds.updateUnitAssetTag.mock.calls[0][1].assetTagTagSubDescription).toBeUndefined();
    });

    it('editar trocando para um par que já existe é bloqueado', async () => {
        ds.findUnitAssetTag.mockResolvedValue({ id: 20, isActive: true });
        await open(sector());
        await pick(1, 'B02');
        await submit(/confirmar edição/i);
        expect(ds.findUnitAssetTag).toHaveBeenCalledWith(13, 3, 5, 8);
        expect(ds.updateUnitAssetTag).not.toHaveBeenCalled();
    });

    it('cadastro antigo com posição de outro setor continua legível', async () => {
        await open(sector({ asset_tag_sub_id: 7 }));
        expect(combo(1)).toHaveTextContent('Painéis > P01');
    });
});
