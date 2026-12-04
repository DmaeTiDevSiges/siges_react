import { act, fireEvent, render, screen } from '@testing-library/react';

const mockMapHandlers: Record<string, (e?: any) => void> = {};
const mockMarkers: any[] = [];
const mockCenters: any[] = [];
const mockZoom = jest.fn();
jest.mock('leaflet', () => {
    const map: any = {
        setView: (c: any) => { mockCenters.push(c); return map; },
        on: (ev: string, fn: any) => { mockMapHandlers[ev] = fn; return map; },
        remove: jest.fn(), removeLayer: jest.fn(), invalidateSize: jest.fn(), getZoom: () => 13,
    };
    const L = {
        map: () => map,
        control: { zoom: (o: any) => ({ addTo: () => mockZoom(o) }) },
        tileLayer: () => ({ addTo: () => ({}) }),
        marker: (pos: any) => {
            const m: any = {
                pos, handlers: {} as any, removed: false,
                addTo: () => m, on: (ev: string, fn: any) => { m.handlers[ev] = fn; return m; },
                setLatLng: (p: any) => { m.pos = p; return m; },
                getLatLng: () => ({ lat: 3, lng: 4 }), remove: () => { m.removed = true; },
            };
            mockMarkers.push(m);
            return m;
        },
        divIcon: () => ({}),
        Icon: { Default: { prototype: {}, mergeOptions: jest.fn() } },
    };
    return { __esModule: true, default: L };
});
const mockPosition = jest.fn();
jest.mock('../../services/core/currentPositionService', () => ({
    getCurrentPosition: (...a: unknown[]) => mockPosition(...a),
    CurrentPositionError: class extends Error { constructor(public code: string, message: string) { super(message); } },
    CURRENT_POSITION_MESSAGES: { unavailable: 'indisponível' },
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

import { toast } from 'sonner';
import { CurrentPositionError } from '../../services/core/currentPositionService';
import { UnitPositionMap } from './UnitPositionMap';

const open = (value: any = null, fallbackCenter: any = null) => {
    const onChange = jest.fn();
    const view = render(<UnitPositionMap value={value} fallbackCenter={fallbackCenter} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: value ? /ver no mapa/i : /marcar no mapa/i }));
    act(() => { jest.advanceTimersByTime(2500); });
    return { onChange, view };
};

beforeEach(() => { jest.useFakeTimers(); mockMarkers.length = 0; mockCenters.length = 0; mockPosition.mockReset(); });
afterEach(() => jest.useRealTimers());

describe('UnitPositionMap', () => {
    it('sem valor não cria marcador nem chama onChange, e centraliza na unidade', () => {
        const { onChange } = open(null, { latitude: 10, longitude: 20 });
        expect(mockMarkers).toHaveLength(0);
        expect(mockCenters[0]).toEqual([10, 20]);
        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByText('Sem localização')).toBeInTheDocument();
    });

    it('o mapa tem botões de zoom, longe do botão de satélite', () => {
        mockZoom.mockClear();
        open();
        expect(mockZoom).toHaveBeenCalledWith({ position: 'bottomright' });
    });

    it('toque no mapa marca o ponto', () => {
        const { onChange } = open();
        mockMapHandlers.click({ latlng: { lat: 1, lng: 2 } });
        expect(onChange).toHaveBeenCalledWith({ latitude: 1, longitude: 2 });
    });

    it('arrastar o marcador atualiza', () => {
        const { onChange } = open({ latitude: 1, longitude: 2 });
        mockMarkers[0].handlers.dragend();
        expect(onChange).toHaveBeenCalledWith({ latitude: 3, longitude: 4 });
    });

    it('"Usar minha localização" chama onChange com o GPS', async () => {
        mockPosition.mockResolvedValue({ latitude: -29.9, longitude: -51.1, accuracy: 5 });
        const { onChange } = open();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /usar minha localização/i })); });
        expect(onChange).toHaveBeenCalledWith({ latitude: -29.9, longitude: -51.1 });
    });

    it('GPS negado mostra o aviso e não chama onChange', async () => {
        const err = new (CurrentPositionError as any)('permission_denied', 'Permissão negada');
        mockPosition.mockRejectedValue(err);
        jest.spyOn(console, 'error').mockImplementationOnce(() => { });
        const { onChange } = open();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /usar minha localização/i })); });
        expect(toast.error).toHaveBeenCalledWith('Permissão negada');
        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('Permissão negada');
        expect(mockPosition).toHaveBeenCalledTimes(1);
    });

    it.each(['timeout', 'unavailable'])('sem GPS preciso (%s) tenta com precisão menor e avisa a margem', async (code) => {
        mockPosition
            .mockRejectedValueOnce(new (CurrentPositionError as any)(code, 'falhou'))
            .mockResolvedValueOnce({ latitude: 1, longitude: 2, accuracy: 1200 });
        const { onChange } = open();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /usar minha localização/i })); });
        expect(mockPosition.mock.calls[1][0]).toMatchObject({ enableHighAccuracy: false });
        expect(onChange).toHaveBeenCalledWith({ latitude: 1, longitude: 2 });
        expect(screen.getByRole('alert')).toHaveTextContent('±1200 m');
    });

    it('sem localização: recolhido, "Marcar no mapa" e sem botão de GPS', () => {
        render(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} />);
        act(() => { jest.advanceTimersByTime(2500); });
        expect(mockCenters).toHaveLength(0);
        expect(screen.queryByRole('button', { name: /usar minha localização/i })).toBeNull();
        expect(screen.getByRole('button', { name: /marcar no mapa/i })).toHaveAttribute('aria-expanded', 'false');
    });

    it('com localização: recolhido, "Ver no mapa"; abrir mostra mapa e GPS, recolher esconde', () => {
        render(<UnitPositionMap value={{ latitude: 1, longitude: 2 }} fallbackCenter={null} onChange={jest.fn()} />);
        act(() => { jest.advanceTimersByTime(2500); });
        expect(mockCenters).toHaveLength(0);
        fireEvent.click(screen.getByRole('button', { name: /ver no mapa/i }));
        act(() => { jest.advanceTimersByTime(2500); });
        expect(mockMarkers).toHaveLength(1);
        expect(screen.getByRole('button', { name: /usar minha localização/i })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /recolher mapa/i }));
        expect(screen.queryByRole('button', { name: /usar minha localização/i })).toBeNull();
    });

    it('removendo a localização o mapa recolhe', () => {
        const view = open({ latitude: 1, longitude: 2 }).view;
        fireEvent.click(screen.getByRole('button', { name: /remover/i }));
        view.rerender(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} />);
        expect(screen.getByRole('button', { name: /marcar no mapa/i })).toHaveAttribute('aria-expanded', 'false');
    });

    it('a opção de abrir o mapa fica ao lado do título', () => {
        render(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} />);
        const toggle = screen.getByRole('button', { name: /marcar no mapa/i });
        expect(toggle.parentElement).toContainElement(screen.getByText('Localização'));
    });

    it('"Remover" só aparece com valor e chama onChange(null)', () => {
        const empty = open();
        expect(screen.queryByRole('button', { name: /remover/i })).toBeNull();
        empty.view.unmount();
        const { onChange } = open({ latitude: 1, longitude: 2 });
        fireEvent.click(screen.getByRole('button', { name: /remover/i }));
        expect(onChange).toHaveBeenCalledWith(null);
    });
});
