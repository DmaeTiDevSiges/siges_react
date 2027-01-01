import * as fs from 'fs';
import * as path from 'path';

const script = fs.readFileSync(path.join(__dirname, '../../public/celebration.js'), 'utf8');

/** Roda o script da landing com o relógio (horário de São Paulo) parado em `local`. */
const openAt = (local: string) => {
    const now = Date.parse(`${local}-03:00`);
    Object.assign(window, { SigesSeason: { now: () => now } });
    window.eval(script);
};
const text = (selector: string) => document.querySelector(selector)?.textContent;

describe('celebration.js: numeração na virada do Ano Novo', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        document.body.innerHTML = '';
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    });
    afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('na contagem mostra 42.1.2026.01', () => {
        openAt('2026-12-31T23:59:50');
        expect(text('.cel-ticket')).toBe('42.1.2026.01');
        expect(document.querySelector('.cel-turn')).toBeNull();
    });

    it('esconde a numeração do topo e a devolve ao fechar', () => {
        openAt('2026-12-31T23:59:50');
        expect(document.documentElement.classList.contains('cel-ticket-on')).toBe(true);
        document.querySelector<HTMLButtonElement>('.cel-x')!.click();
        expect(document.documentElement.classList.contains('cel-ticket-on')).toBe(false);
    });

    it('na virada troca 2026 por 2027', () => {
        openAt('2027-01-01T00:00:02');
        expect(text('.cel-turn .cel-old')).toBe('2026');
        expect(text('.cel-turn .cel-new')).toBe('2027');
    });

    it('4 s depois da virada a numeração já voltou para o topo da página, com a festa ainda na tela', () => {
        openAt('2027-01-01T00:00:04');
        expect(document.querySelector('.cel-party')).not.toBeNull();
        expect(document.querySelector('.cel-ticket')).toBeNull();
        expect(document.documentElement.classList.contains('cel-ticket-on')).toBe(false);
    });

    it('no Natal não mostra a numeração', () => {
        openAt('2026-12-25T00:00:05');
        expect(document.querySelector('.cel')).not.toBeNull();
        expect(document.querySelector('.cel-ticket')).toBeNull();
    });
});
