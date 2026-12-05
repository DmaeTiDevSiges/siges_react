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
import { UnitPositionMap as Controlled } from './UnitPositionMap';
import React from 'react';

const mockAddress = jest.fn();
const UnitPositionMap = (props: any) => {
    const [address, setAddress] = React.useState(props.initialAddress ?? '');
    return <Controlled {...props} address={address} onAddressChange={(v: string) => { mockAddress(v); setAddress(v); }} />;
};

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

    it('limpar a localização mantém o mapa aberto', () => {
        const view = open({ latitude: 1, longitude: 2 }).view;
        fireEvent.click(screen.getByRole('button', { name: /limpar/i }));
        view.rerender(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} />);
        expect(screen.getByRole('button', { name: /recolher mapa/i })).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('textbox', { name: /endereço/i })).toBeInTheDocument();
    });

    it('a opção de abrir o mapa fica ao lado do título', () => {
        render(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} />);
        const toggle = screen.getByRole('button', { name: /marcar no mapa/i });
        expect(toggle.parentElement).toContainElement(screen.getByText('Localização'));
    });

    it('"Limpar" sem nada digitado só aparece com valor e chama onChange(null)', () => {
        const empty = open();
        expect(screen.queryByRole('button', { name: /limpar/i })).toBeNull();
        empty.view.unmount();
        const { onChange } = open({ latitude: 1, longitude: 2 });
        fireEvent.click(screen.getByRole('button', { name: /limpar/i }));
        expect(onChange).toHaveBeenCalledWith(null);
    });
});

describe('UnitPositionMap — busca por endereço', () => {
    const reply = (data: unknown, ok = true) => { (globalThis as any).fetch = jest.fn().mockResolvedValue({ ok, json: async () => data }); };
    const field = () => screen.getByRole('textbox', { name: /endereço/i });
    const search = async (text: string) => {
        fireEvent.change(field(), { target: { value: text } });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /buscar endereço/i })); });
    };

    it('o campo só aparece com o mapa aberto', () => {
        render(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} />);
        expect(screen.queryByRole('textbox', { name: /endereço/i })).toBeNull();
    });

    it('marca o ponto encontrado, priorizando a região da unidade', async () => {
        reply([{ lat: '-29.9', lon: '-51.1', display_name: 'Rua A, Canoas' }]);
        const { onChange } = open(null, { latitude: -29, longitude: -51 });
        await search('Rua A & B, 10');
        const url = (globalThis.fetch as jest.Mock).mock.calls[0][0] as string;
        expect(url).toContain('q=Rua%20A%20%26%20B%2C%2010');
        expect(url).toContain('viewbox=-51.5,-28.5,-50.5,-29.5');
        expect(onChange).toHaveBeenCalledWith({ latitude: -29.9, longitude: -51.1 });
        expect(screen.getByRole('alert')).toHaveTextContent('Rua A, Canoas');
    });

    it('Enter busca sem enviar o formulário do setor', async () => {
        reply([{ lat: '1', lon: '2', display_name: 'X' }]);
        open();
        fireEvent.change(field(), { target: { value: 'rua' } });
        let notPrevented = true;
        await act(async () => { notPrevented = fireEvent.keyDown(field(), { key: 'Enter' }); });
        expect(notPrevented).toBe(false);
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it('texto vazio não busca', async () => {
        reply([]);
        open();
        await search('   ');
        expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it.each([
        ['nada encontrado', [], true, 'Endereço não encontrado'],
        ['serviço com erro', {}, false, 'Não foi possível buscar o endereço'],
    ])('%s: avisa e não muda o ponto', async (_n, data, ok, message) => {
        reply(data, ok);
        jest.spyOn(console, 'error').mockImplementationOnce(() => { });
        const { onChange } = open();
        await search('rua');
        expect(screen.getByRole('alert')).toHaveTextContent(message);
        expect(onChange).not.toHaveBeenCalled();
    });
});

describe('UnitPositionMap — limpar', () => {
    it('apaga ponto, endereço digitado e aviso, sem fechar o mapa', async () => {
        (globalThis as any).fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [] });
        const { onChange } = open({ latitude: 1, longitude: 2 });
        fireEvent.change(screen.getByRole('textbox', { name: /endereço/i }), { target: { value: 'rua' } });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /buscar endereço/i })); });
        fireEvent.click(screen.getByRole('button', { name: /limpar/i }));
        expect(onChange).toHaveBeenCalledWith(null);
        expect(mockAddress).toHaveBeenLastCalledWith('');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByRole('textbox', { name: /endereço/i })).toHaveValue('');
    });

    it('sem ponto, aparece quando há endereço digitado', () => {
        open();
        expect(screen.queryByRole('button', { name: /limpar/i })).toBeNull();
        fireEvent.change(screen.getByRole('textbox', { name: /endereço/i }), { target: { value: 'rua' } });
        expect(screen.getByRole('button', { name: /limpar/i })).toBeInTheDocument();
    });
});

describe('UnitPositionMap — endereço automático e resumo', () => {
    const gps = () => mockPosition.mockResolvedValue({ latitude: -29.9, longitude: -51.1, accuracy: 5 });
    const locate = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /usar minha localização/i })); }); };
    const field = () => screen.getByRole('textbox', { name: /endereço/i });

    it('obter a localização preenche o endereço', async () => {
        gps();
        (globalThis as any).fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ address: { road: 'Rua A', house_number: '10', suburb: 'Centro', city: 'Canoas', state: 'RS', postcode: '92000-000' } }) });
        open();
        await locate();
        expect((globalThis.fetch as jest.Mock).mock.calls[0][0]).toContain('/reverse?format=json&lat=-29.9&lon=-51.1');
        expect(field()).toHaveValue('Rua A, 10 - Centro - Canoas - RS - 92000-000');
    });

    it('sem resposta do endereço, a localização vale e o campo fica como estava', async () => {
        gps();
        (globalThis as any).fetch = jest.fn().mockRejectedValue(new Error('sem rede'));
        jest.spyOn(console, 'warn').mockImplementationOnce(() => { });
        const { onChange } = open();
        fireEvent.change(field(), { target: { value: 'meu texto' } });
        await locate();
        expect(onChange).toHaveBeenCalledWith({ latitude: -29.9, longitude: -51.1 });
        expect(field()).toHaveValue('meu texto');
    });

    it('resposta que chega depois de "Limpar" não repreenche o campo', async () => {
        gps();
        let answer: (v: unknown) => void = () => { };
        (globalThis as any).fetch = jest.fn(() => new Promise(r => { answer = r; }));
        open({ latitude: 1, longitude: 2 });
        await locate();
        fireEvent.click(screen.getByRole('button', { name: /limpar/i }));
        await act(async () => { answer({ ok: true, json: async () => ({ display_name: 'Rua Velha' }) }); });
        expect(field()).toHaveValue('');
    });

    it('mapa fechado com localização mostra o endereço', () => {
        const at = { latitude: 1, longitude: 2 };
        render(<UnitPositionMap value={at} fallbackCenter={null} onChange={jest.fn()} initialAddress="Rua A, 10" />);
        expect(screen.getByText('Rua A, 10')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /ver no mapa/i }));
        expect(screen.queryByText('Rua A, 10')).toBeNull();
        expect(field()).toHaveValue('Rua A, 10');
    });

    it('sem localização não mostra o resumo do endereço', () => {
        render(<UnitPositionMap value={null} fallbackCenter={null} onChange={jest.fn()} initialAddress="Rua A, 10" />);
        expect(screen.queryByText('Rua A, 10')).toBeNull();
    });
});

it('"Limpar" só aparece com o mapa aberto', () => {
    render(<UnitPositionMap value={{ latitude: 1, longitude: 2 }} fallbackCenter={null} onChange={jest.fn()} initialAddress="Rua A" />);
    expect(screen.queryByRole('button', { name: /limpar/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /ver no mapa/i }));
    expect(screen.getByRole('button', { name: /limpar/i })).toBeInTheDocument();
});

describe('UnitPositionMap — busca por coordenadas', () => {
    const search = async (text: string) => {
        fireEvent.change(screen.getByRole('textbox', { name: /endereço/i }), { target: { value: text } });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /buscar/i })); });
    };

    it('a lupa leva o marcador às coordenadas digitadas e preenche o endereço', async () => {
        (globalThis as any).fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ address: { road: 'Rua Josué de Castro' } }) });
        const { onChange } = open();
        await search('-29.978971, -51.138107');
        expect(onChange).toHaveBeenCalledWith({ latitude: -29.978971, longitude: -51.138107 });
        expect(mockCenters.at(-1)).toEqual([-29.978971, -51.138107]);
        expect((globalThis.fetch as jest.Mock).mock.calls).toHaveLength(1);
        expect((globalThis.fetch as jest.Mock).mock.calls[0][0]).toContain('/reverse?');
        expect(screen.getByRole('textbox', { name: /endereço/i })).toHaveValue('Rua Josué de Castro');
    });

    it('sem internet as coordenadas valem mesmo assim', async () => {
        (globalThis as any).fetch = jest.fn().mockRejectedValue(new Error('sem rede'));
        jest.spyOn(console, 'warn').mockImplementationOnce(() => { });
        const { onChange } = open();
        await search('-29.978971 -51.138107');
        expect(onChange).toHaveBeenCalledWith({ latitude: -29.978971, longitude: -51.138107 });
    });
});
