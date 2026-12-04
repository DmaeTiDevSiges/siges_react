import { externalMapUrl, toCoords } from './geo';

describe('toCoords', () => {
    it('aceita número e texto numérico, inclusive zero', () => {
        expect(toCoords(-29.9, '-51.1')).toEqual({ latitude: -29.9, longitude: -51.1 });
        expect(toCoords(0, 0)).toEqual({ latitude: 0, longitude: 0 });
    });

    it('nunca inventa ponto a partir de valor ausente ou inválido', () => {
        for (const [a, b] of [[null, null], ['', ''], [' ', ' '], [-29.9, null], [undefined, -51], ['x', 1], [91, 0], [0, 181]]) {
            expect(toCoords(a, b)).toBeNull();
        }
    });
});

it('externalMapUrl aponta para o par', () => {
    expect(externalMapUrl({ latitude: -29.9, longitude: -51.1 }))
        .toBe('https://www.google.com/maps/search/?api=1&query=-29.9,-51.1');
});
