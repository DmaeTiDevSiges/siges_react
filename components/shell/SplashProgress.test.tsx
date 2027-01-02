import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SplashProgress, coloringDuration, liquidClip, FULL_COLOR_HOLD_MS, LOGO_WAIT_MS, MIN_COLORING_MS } from './SplashProgress';

let logo: string | null | undefined;
jest.mock('../../hooks/useSplashCompanyLogo', () => ({ useSplashCompanyLogo: () => logo }));

const onComplete = jest.fn();
beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(performance, 'now').mockReturnValue(60_000);
    onComplete.mockClear();
    logo = 'https://img/dmae.webp';
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

const renderIt = () => render(<SplashProgress isDarkMode isSeason={false} onComplete={onComplete} />);
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
/** Alturas da superfície do líquido, da esquerda para a direita (0 = topo, 100 = fundo). */
const surfaceOf = (clip: string) => [...clip.matchAll(/([\d.]+)% ([\d.]+)%/g)].map(m => Number(m[2])).slice(0, -2);
const surface = () => surfaceOf(screen.getByTestId('splash-logo-color').style.clipPath);
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe('SplashProgress', () => {
    it('começa vazio, enche com o progresso e só libera o app com o logo cheio', () => {
        renderIt();
        advance(1000); // imagem ainda baixando: continua vazio
        expect(screen.getByTestId('splash-logo-gray')).toHaveClass('grayscale');
        expect(surface().every(y => y === 100)).toBe(true);

        fireEvent.load(screen.getByTestId('splash-logo-gray'));
        advance(MIN_COLORING_MS / 2);
        expect(Math.abs(average(surface()) - 50)).toBeLessThan(4);
        expect(new Set(surface()).size).toBeGreaterThan(3); // superfície ondulada, não um corte reto
        advance(MIN_COLORING_MS / 2);
        expect(surface().every(y => y === 0)).toBe(true);
        expect(onComplete).not.toHaveBeenCalled();
        advance(FULL_COLOR_HOLD_MS);
        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('Carregando...')).not.toBeInTheDocument();
    });

    it.each([
        ['não há avatar', () => { logo = null; renderIt(); }],
        ['a imagem falha', () => { renderIt(); fireEvent.error(screen.getByTestId('splash-logo-gray')); }],
        ['a imagem demora demais', () => { renderIt(); advance(LOGO_WAIT_MS); }],
        ['o cadastro não responde', () => { logo = undefined; renderIt(); advance(LOGO_WAIT_MS); }],
    ])('mostra a barra e não prende o app quando %s', (_caso, arrange) => {
        arrange();
        expect(screen.getByText('Carregando...')).toBeInTheDocument();
        advance(MIN_COLORING_MS);
        advance(FULL_COLOR_HOLD_MS);
        expect(onComplete).toHaveBeenCalledTimes(1);
    });

    it('desconta o tempo já gasto na abertura, sem passar do mínimo', () => {
        expect(coloringDuration(1000)).toBe(6000);
        expect(coloringDuration(20_000)).toBe(MIN_COLORING_MS);
    });

    it('a onda anda com o tempo e fica parada para quem pede menos movimento', () => {
        expect(liquidClip(50, 0)).not.toBe(liquidClip(50, 400));
        expect(new Set(surfaceOf(liquidClip(50, 400, 0, false)))).toEqual(new Set([50]));
    });
});
