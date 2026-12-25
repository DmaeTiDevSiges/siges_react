import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../../../services/dataService', () => ({
    dataService: { getAssetTags: jest.fn().mockResolvedValue([{ id: '3', code: '', description: 'Bombas' }]) },
}));

import { AssetTagSubForm } from './AssetTagSubForm';

const onSave = jest.fn().mockResolvedValue(undefined);
const position = { id: '4', parentId: '3', code: 'POS01', description: 'Bomba 1', isAvailable: true };
const reading = () => screen.getByRole('combobox', { name: /Leitura do registrador/ });
const open = async (initialTagSub?: any) => {
    render(<AssetTagSubForm initialTagSub={initialTagSub} onSave={onSave} onCancel={jest.fn()} />);
    await act(async () => { });
};
const save = async () => { await act(async () => { fireEvent.submit(screen.getByRole('button', { name: 'Salvar' }).closest('form')!); }); };

beforeEach(() => onSave.mockClear());

describe('AssetTagSubForm — leitura do registrador', () => {
    it('posição nova nasce opcional', async () => {
        await open();
        await save();
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ requiresRecorder: false }));
    });

    it('escolher "Obrigatória" salva a marcação', async () => {
        await open(position);
        await act(async () => { fireEvent.click(reading()); });
        await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Obrigatória' })); });
        await save();
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ requiresRecorder: true }));
    });

    it('posição já marcada abre em "Obrigatória"', async () => {
        await open({ ...position, requiresRecorder: true });
        expect(reading()).toHaveTextContent('Obrigatória');
    });
});
