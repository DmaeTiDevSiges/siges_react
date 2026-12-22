import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';
import { celebrationAt, msUntilNextCelebration } from '../../utils/celebration';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../public', file), 'utf8');

type Celebration = { phaseAt(ms: number): unknown; msUntilNext(ms: number): number | null };
const window = {} as { SigesCelebration: Celebration };
vm.runInNewContext(read('celebration.js'), { window });
const { phaseAt, msUntilNext } = window.SigesCelebration;
/** Horário de São Paulo. */
const at = (local: string) => Date.parse(`${local}-03:00`);

describe('celebration.js (contagem e festa da virada na landing)', () => {
    it.each([
        '2026-12-24T23:59:44',
        '2026-12-24T23:59:45',
        '2026-12-24T23:59:59.500',
        '2026-12-25T00:00:00',
        '2026-12-25T00:00:29.999',
        '2026-12-25T00:00:30',
        '2026-12-31T23:59:50',
        '2027-01-01T00:00:10',
        '2027-01-02T00:00:00',
    ])('%s: mesma fase do app (utils/celebration.ts)', (local) => {
        expect(phaseAt(at(local))).toEqual(celebrationAt(at(local)));
        expect(msUntilNext(at(local))).toBe(msUntilNextCelebration(at(local)));
    });

    it('a landing carrega o script depois do relógio simulado de seasonal.js', () => {
        const html = read('about.html');
        expect(html.indexOf('/celebration.js')).toBeGreaterThan(html.indexOf('/seasonal.js'));
        expect(read('seasonal.js')).toContain('w.SigesSeason.now = now');
    });
});
