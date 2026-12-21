import { keepCardInView } from './keepCardInView';

const makeCard = (rect: { top: number; bottom: number }) => {
    const el = document.createElement('div');
    el.id = 'visit-admin-item-9';
    el.getBoundingClientRect = () => ({ top: rect.top, bottom: rect.bottom } as DOMRect);
    el.scrollIntoView = jest.fn();
    return el;
};

beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = '';
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
});
afterEach(() => jest.useRealTimers());

describe('keepCardInView', () => {
    it('rola até o card que ficou fora da tela', () => {
        const card = makeCard({ top: 2000, bottom: 2300 });
        document.body.appendChild(card);
        keepCardInView('visit-admin-item-9');
        jest.advanceTimersByTime(50);
        expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    });

    it('espera o card aparecer na página', () => {
        keepCardInView('visit-admin-item-9');
        jest.advanceTimersByTime(200);
        const card = makeCard({ top: 2000, bottom: 2300 });
        document.body.appendChild(card);
        jest.advanceTimersByTime(50);
        expect(card.scrollIntoView).toHaveBeenCalled();
    });

    it('volta a rolar se algo empurrar o card para fora da tela', () => {
        const rect = { top: 2000, bottom: 2300 };
        const card = makeCard(rect);
        card.getBoundingClientRect = () => ({ ...rect } as DOMRect);
        document.body.appendChild(card);
        keepCardInView('visit-admin-item-9');
        jest.advanceTimersByTime(50);
        rect.top = 300; rect.bottom = 600; // ficou visível
        jest.advanceTimersByTime(200);
        const calls = (card.scrollIntoView as jest.Mock).mock.calls.length;
        rect.top = 1500; rect.bottom = 1800; // conteúdo acima carregou e empurrou o card
        jest.advanceTimersByTime(50);
        expect((card.scrollIntoView as jest.Mock).mock.calls.length).toBeGreaterThan(calls);
    });

    it.each(['wheel', 'touchstart', 'keydown', 'pointerdown'])('para quando o usuário mexe (%s)', type => {
        const card = makeCard({ top: 2000, bottom: 2300 });
        document.body.appendChild(card);
        keepCardInView('visit-admin-item-9');
        window.dispatchEvent(new Event(type));
        jest.advanceTimersByTime(500);
        expect(card.scrollIntoView).not.toHaveBeenCalled();
    });

    it('para sozinho depois do prazo', () => {
        keepCardInView('visit-admin-item-9', { durationMs: 1000 });
        jest.advanceTimersByTime(1100);
        const card = makeCard({ top: 2000, bottom: 2300 });
        document.body.appendChild(card);
        jest.advanceTimersByTime(500);
        expect(card.scrollIntoView).not.toHaveBeenCalled();
    });

    it('cancelar interrompe', () => {
        const card = makeCard({ top: 2000, bottom: 2300 });
        document.body.appendChild(card);
        const cancel = keepCardInView('visit-admin-item-9');
        cancel();
        jest.advanceTimersByTime(500);
        expect(card.scrollIntoView).not.toHaveBeenCalled();
    });
});
