import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../../../services/dataService', () => ({
    dataService: {
        getUnitAssetTags: jest.fn().mockResolvedValue([]),
        getUnitAssetTagsItems: jest.fn().mockResolvedValue([]),
    },
}));
jest.mock('../../../../services/core/supabase', () => {
    const channel: any = { on: () => channel, subscribe: () => channel };
    return { supabase: { channel: () => channel, removeChannel: jest.fn() } };
});
jest.mock('../../../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => true, canCreate: () => false }),
}));
jest.mock('../../../../hooks/useUnitEditScope', () => ({
    useUnitEditScope: () => ({ canEditUnit: () => false, canDeleteUnit: () => false }),
}));
jest.mock('../../../../hooks/useReloadAfterSync', () => ({ useReloadAfterSync: jest.fn() }));
jest.mock('../../../../components/units/UnitDocumentsSection', () => ({
    UnitDocumentsSection: ({ unitId }: { unitId: string }) => <div data-testid="docs">{unitId}</div>,
}));
jest.mock('../../../../components/units/UnitCardDetail', () => ({ UnitCardDetail: () => null }));
jest.mock('../../../../components/units/UnitStructureOrganogram', () => ({ UnitStructureOrganogram: () => null }));
jest.mock('../../../../components/assets/AssetCard', () => ({ AssetCard: () => null }));
jest.mock('../../../../components/assets/AssetMovementListItem', () => ({ AssetMovementListItem: () => null }));
jest.mock('../../../../components/reports/AssetsListPDFButton', () => ({ AssetsListPDFButton: () => null }));
jest.mock('../../../../components/reports/AssetsListExcelButton', () => ({ AssetsListExcelButton: () => null }));
jest.mock('../../../Units/UnitAssetTagAvailableForm', () => ({ UnitAssetTagAvailableForm: () => null }));
jest.mock('../../../Units/UnitAssetTagForm', () => ({ UnitAssetTagForm: () => null }));
jest.mock('../../../../components/ui/PhotoViewer', () => ({ PhotoViewer: () => null }));
jest.mock('../../../../components/ui/OptimizedImage', () => ({ OptimizedImage: () => null }));
jest.mock('../../../../components/ui/Avatar', () => ({ Avatar: () => null }));

import { dataService } from '../../../../services/dataService';
import { UnitDetails } from './UnitView';

const unit = (id: string) => ({ id, code: `U${id}`, description: `Unidade ${id}`, clientsIds: [] }) as any;
const open = async (id = '7') => {
    const view = render(<UnitDetails unit={unit(id)} onBack={jest.fn()} />);
    await act(async () => { });
    return view;
};
const sectors = () => screen.getByTestId('unit-tab-setores');

beforeEach(() => localStorage.clear());

describe('UnitView — abas', () => {
    it('abre em Setores, sem montar os documentos', async () => {
        await open();
        expect(sectors()).not.toHaveClass('hidden');
        expect(screen.queryByTestId('docs')).toBeNull();
    });

    it('troca para Documentos, mantém os setores montados e lembra a aba', async () => {
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Documentos' }));
        expect(screen.getByTestId('docs')).toHaveTextContent('7');
        expect(sectors()).toHaveClass('hidden');
        expect(localStorage.getItem('unit_tab_7')).toBe('Documentos');
        fireEvent.click(screen.getByRole('button', { name: 'Setores' }));
        expect(sectors()).not.toHaveClass('hidden');
        expect(screen.queryByTestId('docs')).toBeNull();
    });

    it('abre na aba salva', async () => {
        localStorage.setItem('unit_tab_7', 'Documentos');
        await open();
        expect(screen.getByTestId('docs')).toBeInTheDocument();
    });

    it('valor desconhecido volta para Setores', async () => {
        localStorage.setItem('unit_tab_7', 'Outra');
        await open();
        expect(sectors()).not.toHaveClass('hidden');
        expect(screen.queryByTestId('docs')).toBeNull();
    });

    it('cada unidade tem a sua aba', async () => {
        localStorage.setItem('unit_tab_7', 'Documentos');
        const view = await open();
        view.rerender(<UnitDetails unit={unit('8')} onBack={jest.fn()} />);
        await act(async () => { });
        expect(screen.queryByTestId('docs')).toBeNull();
        expect(sectors()).not.toHaveClass('hidden');
    });

    it('ao voltar para Setores, centraliza o setor selecionado', async () => {
        jest.useFakeTimers();
        (dataService.getUnitAssetTags as jest.Mock).mockResolvedValue([{ id: '3', name: 'Setor A', progress: 100 }]);
        const scroll = Element.prototype.scrollIntoView as jest.Mock;
        localStorage.setItem('unit_tab_7', 'Documentos');
        await open();
        act(() => { jest.advanceTimersByTime(400); });
        scroll.mockClear();
        fireEvent.click(screen.getByRole('button', { name: 'Setores' }));
        act(() => { jest.advanceTimersByTime(400); });
        expect(scroll.mock.contexts).toContain(document.getElementById('sector-card-3'));
        jest.useRealTimers();
    });
});

describe('UnitView — localização das posições', () => {
    it('mostra "Abrir no mapa" só na posição localizada', async () => {
        const item = (id: string, extra: object) => ({ id, name: `P${id}`, details: '', status: 'ready', originalData: { id, ...extra } });
        (dataService.getUnitAssetTags as jest.Mock).mockResolvedValueOnce([{ id: '3', name: 'Bombas', progress: 100 }]);
        (dataService.getUnitAssetTagsItems as jest.Mock).mockResolvedValueOnce([item('1', { latitude: -29.9, longitude: -51.1 }), item('2', { latitude: null, longitude: null })]);
        const spy = jest.spyOn(window, 'open').mockImplementation(() => null);
        await open();
        const buttons = screen.getAllByTitle('Abrir no mapa');
        expect(buttons).toHaveLength(1);
        fireEvent.click(buttons[0]);
        expect(spy).toHaveBeenCalledWith('https://www.google.com/maps/search/?api=1&query=-29.9,-51.1', '_blank', 'noopener');
        spy.mockRestore();
    });
});
