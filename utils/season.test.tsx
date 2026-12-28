import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { installSeason } from './season';
import { SplashScreen } from '../components/shell/SplashScreen';

jest.mock('../hooks/useSplashCompanyLogo', () => ({ useSplashCompanyLogo: () => null }));

const root = document.documentElement;
const startAt = (local: string) => { jest.setSystemTime(new Date(`${local}-03:00`)); act(() => installSeason()); };

beforeAll(() => { (globalThis as any).__BUILD_ID__ = 'teste'; });
beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

describe('tema de fim de ano no app', () => {
    it('com o app aberto, troca sozinho: Natal → Ano Novo → normal', () => {
        startAt('2026-12-25T23:59:00');
        render(<SplashScreen />);
        expect(root.dataset.season).toBe('christmas');
        expect(screen.getByText('Feliz Natal e boas festas!')).toBeInTheDocument();
        expect(screen.getByTestId('season-sky-christmas')).toBeInTheDocument();

        act(() => { jest.advanceTimersByTime(61_000); });
        expect(root.dataset.season).toBe('new-year');
        expect(screen.getByTestId('season-sky-new-year')).toBeInTheDocument();

        act(() => { jest.advanceTimersByTime(7 * 24 * 3600 * 1000); });
        expect(root.dataset.season).toBeUndefined();
        expect(screen.queryByTestId(/season-sky/)).not.toBeInTheDocument();
    });

    it('ao voltar do segundo plano, corrige o tema mesmo sem o temporizador ter rodado', () => {
        startAt('2026-12-25T12:00:00');
        jest.setSystemTime(new Date('2027-01-03T12:00:00-03:00'));
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(root.dataset.season).toBeUndefined();
    });
});

describe('cores dos temas (index.css)', () => {
    const css = fs.readFileSync(path.join(__dirname, '../index.css'), 'utf8');
    const token = (selector: string, name: string) => {
        const block = css.slice(css.indexOf(`${selector} {`)).split('}')[0];
        return block.match(new RegExp(`${name}: (#[0-9a-f]{6})`))![1];
    };
    const luminance = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map((i) => {
            const c = parseInt(hex.slice(i, i + 2), 16) / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    };

    it.each(['christmas', 'new-year'])('%s: legível no claro e no escuro', (season) => {
        const light = token(`:root[data-season="${season}"]`, '--color-primary');
        const dark = token(`:root[data-season="${season}"].dark`, '--color-primary');
        expect(contrast(light, '#ffffff')).toBeGreaterThanOrEqual(4.5);
        expect(contrast(dark, '#ffffff')).toBeGreaterThanOrEqual(4.4);
        // Texto na cor da marca sobre o cartão escuro: nunca pior que 3:1 (ícones e texto grande).
        expect(contrast(dark, '#1b2531')).toBeGreaterThanOrEqual(3);
        const v2Brand = token(`:root[data-season="${season}"].ui-v2.dark`, '--color-brand');
        expect(contrast(v2Brand, '#0e0e10')).toBeGreaterThanOrEqual(4.5);
    });
});
