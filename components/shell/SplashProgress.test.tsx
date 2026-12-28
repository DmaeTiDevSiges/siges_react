import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SplashProgress, coloringDuration, FULL_COLOR_HOLD_MS, LOGO_WAIT_MS, MIN_COLORING_MS } from './SplashProgress';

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
const colorClip = () => screen.getByTestId('splash-logo-color').style.clipPath;

describe('SplashProgress', () => {
    it('começa cinza, colore com o progresso e só libera o app todo colorido', () => {
        renderIt();
        advance(1000); // imagem ainda baixando: continua cinza
        expect(screen.getByTestId('splash-logo-gray')).toHaveClass('grayscale');
        expect(colorClip()).toMatch(/^inset\(100% 0/);

        fireEvent.load(screen.getByTestId('splash-logo-gray'));
        advance(MIN_COLORING_MS / 2);
        expect(colorClip()).toMatch(/^inset\(50% 0/);
        advance(MIN_COLORING_MS / 2);
        expect(colorClip()).toMatch(/^inset\(0% 0/);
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
});
