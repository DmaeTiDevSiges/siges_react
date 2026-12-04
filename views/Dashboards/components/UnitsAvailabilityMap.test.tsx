import { fireEvent, render, screen } from '@testing-library/react';

const mockMarkers: any[] = [];
const mockMap: any = { setView: jest.fn(), fitBounds: jest.fn(), invalidateSize: jest.fn() };
mockMap.setView.mockReturnValue(mockMap);
jest.mock('leaflet', () => {
    const L = {
        map: () => mockMap,
        tileLayer: () => ({ addTo: jest.fn() }),
        control: { zoom: () => ({ addTo: jest.fn() }) },
        latLng: (lat: number, lng: number) => [lat, lng],
        latLngBounds: (initial: any[] = []) => {
            const points: any[] = [...initial];
            return { points, extend: (p: any) => points.push(p) };
        },
        divIcon: (o: any) => o,
        marker: (pos: any, options: any) => {
            const m: any = {
                pos, options, handlers: {} as any, tooltip: null as any, removed: false,
                addTo: () => m, on: (ev: string, fn: any) => { m.handlers[ev] = fn; return m; },
                bindTooltip: (content: any, o: any) => { m.tooltip = { content, options: o }; return m; },
                getLatLng: () => pos, getElement: () => null, remove: () => { m.removed = true; },
            };
            mockMarkers.push(m);
            return m;
        },
        Icon: { Default: { prototype: {}, mergeOptions: jest.fn() } },
    };
    return { __esModule: true, default: L };
});
jest.mock('../../../components/ui/CircularGauge', () => ({ CircularGauge: () => null }));

import { UnitsAvailabilityMap } from './UnitsAvailabilityMap';

beforeAll(() => { (globalThis as any).ResizeObserver = class { observe() { } disconnect() { } }; });
beforeEach(() => { mockMarkers.length = 0; mockMap.setView.mockClear(); mockMap.fitBounds.mockClear(); });

const units = () => [
    { id: '10', description: 'U10', latitude: 1, longitude: 1, percentage: 50 },
    { id: '11', description: 'U11', latitude: 5, longitude: 5, percentage: 100 },
];
const position = (over: object = {}) => ({ id: '1', unitId: 10, label: 'Bomba', isAvailable: true, latitude: 2, longitude: 2, ...over });
const map = (props: object = {}) => <UnitsAvailabilityMap units={units()} onUnitClick={jest.fn()} {...props} />;
const live = () => mockMarkers.filter(m => !m.removed);
const positionMarkers = () => live().filter(m => m.options.icon.className === 'position-marker');
const unitMarker = (i: number) => live().filter(m => m.options.icon.className === 'custom-unit-marker')[i];
const lastFit = () => mockMap.fitBounds.mock.calls.at(-1)[0].points;

describe('UnitsAvailabilityMap — posições', () => {
    it('polegar segue a disponibilidade', () => {
        render(map({ selectedUnitId: 10, positions: [position(), position({ id: '2', isAvailable: false })] }));
        const [up, down] = positionMarkers().map(m => m.options.icon.html);
        expect(up).toContain('thumb_up');
        expect(up).toContain('bg-emerald-500');
        expect(down).toContain('thumb_down');
        expect(down).toContain('bg-rose-500');
    });

    it('nome com HTML vira texto no rótulo', () => {
        render(map({ selectedUnitId: 10, positions: [position({ label: '<img src=x>' })] }));
        const { content, options } = positionMarkers()[0].tooltip;
        expect(content).toBeInstanceOf(HTMLElement);
        expect(content.textContent).toBe('<img src=x>');
        expect(content.children).toHaveLength(0);
        expect(options.permanent).toBe(true);
    });

    it('com "todas" o nome só aparece ao passar o mouse', () => {
        render(map({ showAllPositions: true, positions: [position()] }));
        expect(positionMarkers()[0].tooltip.options.permanent).toBe(false);
    });

    it('clique no polegar avisa o id', () => {
        const onPositionClick = jest.fn();
        render(map({ selectedUnitId: 10, positions: [position()], onPositionClick }));
        positionMarkers()[0].handlers.click();
        expect(onPositionClick).toHaveBeenCalledWith('1');
    });

    it('enquadra a unidade selecionada com as posições', () => {
        const view = render(map());
        view.rerender(map({ selectedUnitId: 10, positions: [position()] }));
        expect(lastFit()).toEqual([[1, 1], [2, 2]]);
    });

    it('com "todas" enquadra unidades e posições', () => {
        const view = render(map());
        view.rerender(map({ showAllPositions: true, positions: [position()] }));
        expect(lastFit()).toEqual([[1, 1], [5, 5], [2, 2]]);
    });

    it.each([
        ['unidade selecionada', { selectedUnitId: 10 }],
        ['"todas" ligado', { showAllPositions: true }],
    ])('atualização em tempo real não mexe no zoom (%s)', (_n, props) => {
        const view = render(map({ ...props, positions: [position()] }));
        mockMap.fitBounds.mockClear();
        mockMap.setView.mockClear();
        view.rerender(map({ ...props, positions: [position({ isAvailable: false })] }));
        expect(mockMap.fitBounds).not.toHaveBeenCalled();
        expect(mockMap.setView).not.toHaveBeenCalled();
        expect(positionMarkers()).toHaveLength(1);
        expect(positionMarkers()[0].options.icon.html).toContain('thumb_down');
    });

    it('com "todas", abrir ou fechar o cartão não reenquadra', () => {
        const props = { showAllPositions: true, positions: [position()] };
        const view = render(map(props));
        mockMap.fitBounds.mockClear();
        view.rerender(map({ ...props, selectedUnitId: 10 }));
        view.rerender(map({ ...props, selectedUnitId: null }));
        expect(mockMap.fitBounds).not.toHaveBeenCalled();
    });

    it('sem posições os marcadores de posição somem', () => {
        const view = render(map({ selectedUnitId: 10, positions: [position()] }));
        view.rerender(map({ selectedUnitId: null, positions: [] }));
        expect(positionMarkers()).toHaveLength(0);
    });

    it('aproxima ao selecionar, mas não ao clicar de novo para recolher', () => {
        const onUnitClick = jest.fn();
        const fixed = units();
        const view = render(<UnitsAvailabilityMap units={fixed} onUnitClick={onUnitClick} />);
        mockMap.setView.mockClear();
        unitMarker(0).handlers.click();
        expect(mockMap.setView).toHaveBeenCalledTimes(1);
        view.rerender(<UnitsAvailabilityMap units={fixed} onUnitClick={onUnitClick} selectedUnitId={10} />);
        mockMap.setView.mockClear();
        unitMarker(0).handlers.click();
        expect(mockMap.setView).not.toHaveBeenCalled();
        expect(onUnitClick).toHaveBeenLastCalledWith(10);
    });

    it('botão alterna mostrar e esconder, e só existe com ação', () => {
        const onToggle = jest.fn();
        const view = render(map());
        expect(screen.queryByRole('button', { name: /posições|todas/i })).toBeNull();
        view.rerender(map({ onToggleAllPositions: onToggle }));
        fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas as posições' }));
        expect(onToggle).toHaveBeenCalled();
        view.rerender(map({ onToggleAllPositions: onToggle, showAllPositions: true }));
        expect(screen.getByRole('button', { name: 'Esconder todas' })).toBeInTheDocument();
    });
});
