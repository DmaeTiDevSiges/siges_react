import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockUpdate = jest.fn();
jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getAssetTagSubPositions: (...a: unknown[]) => mockGet(...a),
        updateAssetTagSubPosition: (...a: unknown[]) => mockUpdate(...a),
    },
}));

import { AssetTagSubPositionsList } from './AssetTagSubPositionsList';

const renderList = (props: { onSelect?: jest.Mock; onAdd?: jest.Mock } = {}) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <AssetTagSubPositionsList onSelect={props.onSelect || jest.fn()} onAdd={props.onAdd || jest.fn()} />
        </QueryClientProvider>,
    );
};

beforeEach(() => { mockGet.mockReset(); mockUpdate.mockReset(); });

describe('AssetTagSubPositionsList', () => {
    it('lista código e descrição e abre o item', async () => {
        mockGet.mockResolvedValue([{ id: '1', code: 'SUC', description: 'Sucção', isAvailable: true }]);
        const onSelect = jest.fn();
        renderList({ onSelect });
        fireEvent.click(await screen.findByText('Sucção'));
        expect(screen.getByText('SUC')).toBeTruthy();
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    });

    it('sem itens mostra o aviso', async () => {
        mockGet.mockResolvedValue([]);
        renderList();
        expect(await screen.findByText('Nenhuma sub posição cadastrada')).toBeTruthy();
    });
});
