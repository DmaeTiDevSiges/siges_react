import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockChannel = { on: () => mockChannel, subscribe: () => mockChannel };
jest.mock('../../services/core/supabase', () => ({ supabase: { channel: () => mockChannel, removeChannel: () => undefined } }));
const mockData = {
    getSystemsParent: jest.fn(async () => [{ id: '9', description: 'Água' }]),
    getUnitTypes: jest.fn(async () => []),
    getSystemsParentAssetsTagsAvailableRate: jest.fn(async () => []),
    getUnitsAssetsTagsDashboard: jest.fn(async () => [
        { id: 1, unit_id: 10, unit_description: 'EBAB Norte', asset_tag_id: 3, tag_description: 'Bombeamento', last_is_available: true, is_active: true },
        { id: 2, unit_id: 10, unit_description: 'EBAB Norte', asset_tag_id: 4, tag_description: 'Subestação', last_is_available: true, is_active: true },
    ]),
};
jest.mock('../../services/dataService', () => ({ dataService: mockData }));
const mockNotices = { notices: [] };
jest.mock('../../hooks/useAppNotices', () => ({ useAppNotices: () => mockNotices }));
jest.mock('../../hooks/useAssetModal', () => ({ useAssetModal: () => ({ setSelectedAssetForModal: () => undefined }) }));
jest.mock('./components/AssetDetailModal', () => ({ AssetDetailModal: () => null }));
jest.mock('./components/AvailabilityExportModal', () => ({ AvailabilityExportModal: () => null }));
jest.mock('./components/UnitsAvailabilityMap', () => ({ UnitsAvailabilityMap: () => <p>mapa</p> }));
jest.mock('./components/AvailabilityDailyHistory', () => ({
    AvailabilityDailyHistory: (p: { systemParentId: string; sectorId: string; sectorName: string }) => <p data-testid="history">{`${p.systemParentId}/${p.sectorId}/${p.sectorName}`}</p>,
}));

import type { User } from '../../types';
import { DashboardUnitsAssetsTags } from './DashboardUnitsAssetsTags';

const open = async () => {
    const view = render(<DashboardUnitsAssetsTags currentUser={{ id: '1' } as User} onSelectVisit={() => undefined} />);
    await screen.findByText('Subestação');
    return view;
};
const option = (name: string) => screen.getByRole('button', { name });

beforeEach(() => localStorage.clear());

it('Histórico é a terceira opção, depois de Lista e Mapa', async () => {
    await open();
    const group = screen.getByRole('group', { name: 'Modo de visualização' });
    expect(Array.from(group.querySelectorAll('button')).map(b => b.getAttribute('aria-label'))).toEqual(['Lista', 'Mapa', 'Histórico']);
    expect(option('Lista')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: 'Histórico' })).toHaveLength(1);
});

it('mostra o histórico do setor escolhido nos cartões e volta para a lista', async () => {
    await open();
    fireEvent.click(option('Histórico'));
    expect(screen.getByTestId('history')).toHaveTextContent('9/3/Bombeamento');
    // Busca e ordenação são da lista e do mapa; o histórico tem o filtro próprio.
    expect(screen.queryByPlaceholderText('Buscar unidade...')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Subestação'));
    expect(screen.getByTestId('history')).toHaveTextContent('9/4/Subestação');
    fireEvent.click(option('Lista'));
    expect(screen.queryByTestId('history')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Buscar unidade...')).toBeInTheDocument();
});

it('a opção Histórico fica lembrada, como Lista e Mapa', async () => {
    const first = await open();
    fireEvent.click(option('Histórico'));
    first.unmount();
    await open();
    await waitFor(() => expect(screen.getByTestId('history')).toHaveTextContent('9/3/Bombeamento'));
});
