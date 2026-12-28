import { spreadMarkers } from './markerSpread';

const overlaps = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) < 52 && Math.abs(a[1] - b[1]) < 66;

describe('spreadMarkers', () => {
    it('longe um do outro: ninguém sai do ponto exato', () => {
        const offsets = spreadMarkers([{ id: '1', x: 0, y: 0 }, { id: '2', x: 300, y: 0 }]);
        expect([...offsets.values()]).toEqual([[0, 0], [0, 0]]);
    });

    it('nove líderes no mesmo lugar ficam todos visíveis', () => {
        const points = Array.from({ length: 9 }, (_, i) => ({ id: String(i), x: 100, y: 100 }));
        const spots = [...spreadMarkers(points).values()];
        spots.forEach((a, i) => spots.slice(i + 1).forEach(b => expect(overlaps(a, b)).toBe(false)));
    });

    it('sai de cima do marcador da unidade', () => {
        const offset = spreadMarkers([{ id: '1', x: 100, y: 100 }], [{ x: 100, y: 100 }]).get('1')!;
        expect(overlaps(offset, [0, 0])).toBe(false);
    });

    it('a ordem de chegada não muda o lugar de ninguém', () => {
        const a = { id: '1', x: 0, y: 0 }, b = { id: '2', x: 5, y: 5 };
        expect(spreadMarkers([a, b]).get('2')).toEqual(spreadMarkers([b, a]).get('2'));
    });
});
