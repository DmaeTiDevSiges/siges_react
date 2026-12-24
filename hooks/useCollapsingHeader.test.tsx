import React, { useRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { nextCollapsed, useCollapsingHeader } from './useCollapsingHeader';

const m = (scrollTop: number, extra = 1000) => ({ scrollTop, clientHeight: 600, scrollHeight: 600 + extra });

it.each([
    [false, m(48), false],
    [false, m(49), true],
    [true, m(30), true],
    [true, m(8), false],
    // Conteúdo pouco maior que a tela: encolher faria a rolagem sumir e o topo tremer.
    [false, m(100, 240), false],
    [false, m(100, 241), true],
])('nextCollapsed(%s, %o) = %s', (current, metrics, expected) => {
    expect(nextCollapsed(current, metrics)).toBe(expected);
});

const Probe: React.FC<{ enabled?: boolean; resetKey?: string; showPanel?: boolean }> = ({ enabled = true, resetKey = 'a', showPanel = true }) => {
    const ref = useRef<HTMLElement>(null);
    const collapsed = useCollapsingHeader(ref, enabled, resetKey);
    return (
        <>
            <output>{collapsed ? 'encolhido' : 'aberto'}</output>
            <main ref={ref} data-testid="main">
                {showPanel && <div data-testid="panel" />}
                <div data-testid="grid" />
                <div data-testid="small" />
            </main>
        </>
    );
};

const HEIGHTS: Record<string, number> = { main: 600, panel: 500, grid: 500, small: 180 };
const setup = (props: React.ComponentProps<typeof Probe> = {}) => {
    const view = render(<Probe {...props} />);
    for (const [id, height] of Object.entries(HEIGHTS)) {
        Object.defineProperty(screen.getByTestId(id), 'clientHeight', { value: height, configurable: true });
        Object.defineProperty(screen.getByTestId(id), 'scrollHeight', { value: 3000, configurable: true });
    }
    return view;
};
const scroll = (id: string, scrollTop: number) => act(() => { fireEvent.scroll(screen.getByTestId(id), { target: { scrollTop } }); });
const state = () => screen.getByRole('status').textContent;

describe('useCollapsingHeader', () => {
    it('encolhe ao rolar a tela e abre no início', () => {
        setup();
        scroll('main', 100);
        expect(state()).toBe('encolhido');
        scroll('main', 0);
        expect(state()).toBe('aberto');
    });

    it('reage à rolagem que acontece dentro do painel', () => {
        setup();
        scroll('panel', 100);
        expect(state()).toBe('encolhido');
    });

    it('celular pequeno: a lista principal do Início ocupa menos da metade da tela e ainda encolhe o topo', () => {
        setup();
        Object.defineProperty(screen.getByTestId('main'), 'clientHeight', { value: 475 });
        Object.defineProperty(screen.getByTestId('panel'), 'clientHeight', { value: 210 });
        scroll('panel', 100);
        expect(state()).toBe('encolhido');
    });

    it('a lista que encolheu o topo sempre consegue abri-lo, mesmo que a tela cresça', () => {
        setup();
        scroll('panel', 100);
        Object.defineProperty(screen.getByTestId('main'), 'clientHeight', { value: 2000 });
        scroll('panel', 0);
        expect(state()).toBe('aberto');
    });

    it('ignora a rolagem de listas pequenas', () => {
        setup();
        scroll('small', 100);
        expect(state()).toBe('aberto');
    });

    it('rolar de lado não muda o topo', () => {
        setup();
        scroll('panel', 100);
        fireEvent.scroll(screen.getByTestId('grid'), { target: { scrollLeft: 300 } });
        expect(state()).toBe('encolhido');
    });

    it('trocar de tela abre o topo', () => {
        const { rerender } = setup();
        scroll('main', 100);
        rerender(<Probe resetKey="b" />);
        expect(state()).toBe('aberto');
    });

    it('abre quando o painel rolado sai da tela (ex.: recarregou os dados)', async () => {
        const { rerender } = setup();
        scroll('panel', 100);
        rerender(<Probe showPanel={false} />);
        await waitFor(() => expect(state()).toBe('aberto'));
    });

    it('desligado, fica sempre aberto', () => {
        setup({ enabled: false });
        scroll('main', 100);
        expect(state()).toBe('aberto');
    });
});
