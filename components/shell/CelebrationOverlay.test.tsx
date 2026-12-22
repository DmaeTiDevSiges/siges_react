import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { installSeason } from '../../utils/season';
import { celebrationAt, msUntilNextCelebration } from '../../utils/celebration';
import { CelebrationOverlay } from './CelebrationOverlay';

const at = (local: string) => Date.parse(`${local}-03:00`);
const startAt = (local: string) => { jest.setSystemTime(new Date(`${local}-03:00`)); act(() => installSeason()); };
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeAll(() => {
    // jsdom não tem canvas: os fogos simplesmente não desenham.
    HTMLCanvasElement.prototype.getContext = (() => null) as any;
});
beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

describe('celebrationAt', () => {
    it('conta 15 → 1 nos 15 s antes da meia-noite de 25/12 e festeja por 30 s', () => {
        expect(celebrationAt(at('2026-12-24T23:59:44'))).toBeNull();
        expect(celebrationAt(at('2026-12-24T23:59:45'))).toMatchObject({ kind: 'christmas', phase: 'countdown', seconds: 15 });
        expect(celebrationAt(at('2026-12-24T23:59:59.500'))).toMatchObject({ phase: 'countdown', seconds: 1 });
        expect(celebrationAt(at('2026-12-25T00:00:00'))).toMatchObject({ kind: 'christmas', phase: 'party', elapsedMs: 0 });
        expect(celebrationAt(at('2026-12-25T00:00:29.999'))).toMatchObject({ phase: 'party' });
        expect(celebrationAt(at('2026-12-25T00:00:30'))).toBeNull();
    });

    it('faz o mesmo na virada para 2027', () => {
        expect(celebrationAt(at('2026-12-31T23:59:50'))).toMatchObject({ kind: 'new-year', phase: 'countdown', seconds: 10 });
        expect(celebrationAt(at('2027-01-01T00:00:10'))).toMatchObject({ kind: 'new-year', phase: 'party', elapsedMs: 10_000 });
    });

    it('sabe quanto falta para a próxima contagem', () => {
        expect(msUntilNextCelebration(at('2026-12-24T23:59:00'))).toBe(45_000);
        expect(msUntilNextCelebration(at('2026-12-26T00:00:00'))).toBe(at('2026-12-31T23:59:45') - at('2026-12-26T00:00:00'));
        expect(msUntilNextCelebration(at('2027-01-02T00:00:00'))).toBeNull();
    });
});

describe('<CelebrationOverlay />', () => {
    it('com o app aberto: nada → contagem → festa de Natal → some sozinha', () => {
        startAt('2026-12-24T23:59:40');
        render(<CelebrationOverlay />);
        expect(screen.queryByTestId(/celebration-/)).not.toBeInTheDocument();

        advance(5_000);
        expect(screen.getByTestId('celebration-christmas-countdown')).toBeInTheDocument();
        expect(screen.getByText('15')).toBeInTheDocument();

        advance(5_000);
        expect(screen.getByText('10')).toBeInTheDocument();

        advance(10_000);
        expect(screen.getByTestId('celebration-christmas-party')).toBeInTheDocument();
        expect(screen.getByText('Feliz Natal!')).toBeInTheDocument();

        advance(30_000);
        expect(screen.queryByTestId(/celebration-/)).not.toBeInTheDocument();
    });

    it('não bloqueia a tela de baixo: só o ✕ recebe toque', () => {
        startAt('2026-12-31T23:59:55');
        render(<CelebrationOverlay />);
        const overlay = screen.getByTestId('celebration-new-year-countdown');
        expect(overlay).toHaveClass('pointer-events-none');
        expect(screen.getByRole('button', { name: 'Fechar animação' })).toHaveClass('pointer-events-auto');
    });

    it('fechar no ✕ esconde até o fim daquela virada', () => {
        startAt('2026-12-31T23:59:55');
        render(<CelebrationOverlay />);
        fireEvent.click(screen.getByRole('button', { name: 'Fechar animação' }));
        expect(screen.queryByTestId(/celebration-/)).not.toBeInTheDocument();
        advance(10_000);
        expect(screen.queryByTestId(/celebration-/)).not.toBeInTheDocument();
    });

    it('quem abre o app no meio da festa ainda vê o restante', () => {
        startAt('2027-01-01T00:00:20');
        render(<CelebrationOverlay />);
        expect(screen.getByText('Feliz 2027!')).toBeInTheDocument();
        advance(10_000);
        expect(screen.queryByTestId(/celebration-/)).not.toBeInTheDocument();
    });
});
