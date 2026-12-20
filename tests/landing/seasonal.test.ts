import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';
import { seasonAt as appSeasonAt, seasonGreetingAt, simulatedOffset } from '../../utils/season';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../public', file), 'utf8');

type Season = { seasonAt(ms: number): string | null; yearAt(ms: number): number; noteAt(ms: number): string };
const window = {} as { SigesSeason: Season };
vm.runInNewContext(read('seasonal.js'), { window });
const { seasonAt, yearAt, noteAt } = window.SigesSeason;
/** Horário de São Paulo. */
const at = (local: string) => Date.parse(`${local}-03:00`);

describe('seasonal.js (temas de fim de ano da landing)', () => {
    it.each([
        ['2026-12-19T23:59:59', null],
        ['2026-12-20T00:00:00', 'christmas'],
        ['2026-12-25T23:59:59', 'christmas'],
        ['2026-12-26T00:00:00', 'new-year'],
        ['2027-01-01T23:59:59', 'new-year'],
        ['2027-01-02T00:00:00', null],
        ['2027-12-20T12:00:00', null],
    ])('%s → %s', (local, season) => {
        expect(seasonAt(at(local))).toBe(season);
    });

    it('o ano da numeração vira à meia-noite de São Paulo e continua depois do tema', () => {
        expect(yearAt(at('2026-12-31T23:59:59'))).toBe(2026);
        expect(yearAt(at('2027-01-01T00:00:00'))).toBe(2027);
        expect(yearAt(at('2027-01-02T00:00:00'))).toBe(2027);
    });

    it('a saudação acompanha o tema e some na página original', () => {
        expect(noteAt(at('2026-12-24T12:00:00'))).toContain('Feliz Natal');
        expect(noteAt(at('2026-12-31T23:59:59'))).toBe('Que venha 2027!');
        expect(noteAt(at('2027-01-01T00:00:00'))).toBe('Feliz 2027!');
        expect(noteAt(at('2027-01-02T00:00:00'))).toBe('');
    });

    it('o app (utils/season.ts) troca nas mesmas datas e com a mesma saudação', () => {
        const start = at('2026-12-18T00:00:00');
        for (let ms = start; ms < at('2027-01-05T00:00:00'); ms += 30 * 60 * 1000) {
            for (const t of [ms - 1, ms]) {
                expect(appSeasonAt(t)).toBe(seasonAt(t));
                expect(seasonGreetingAt(t)).toBe(noteAt(t));
            }
        }
    });

    it('?data= simula outra data no app; valor inválido é ignorado', () => {
        const now = at('2026-12-21T12:00:00');
        expect(now + simulatedOffset('?data=2026-12-31T23:59:50', now)).toBe(at('2026-12-31T23:59:50'));
        expect(now + simulatedOffset('?data=2027-01-02', now)).toBe(at('2027-01-02T12:00:00'));
        expect(simulatedOffset('?data=ontem', now)).toBe(0);
        expect(simulatedOffset('', now)).toBe(0);
    });

    it('a landing carrega o tema e marca todos os anos de exemplo', () => {
        const html = read('about.html');
        expect(html).toContain('<script src="/seasonal.js"></script>');
        expect(html).toContain('<link rel="stylesheet" href="/seasonal.css">');
        expect(html.match(/<span data-year>\d{4}<\/span>/g)).toHaveLength(3);
    });
});
