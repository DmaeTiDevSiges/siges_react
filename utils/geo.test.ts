import { externalMapUrl, parseCoords, toCoords } from './geo';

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

describe('parseCoords', () => {
    const at = { latitude: -29.978971, longitude: -51.138107 };

    it.each([
        '-29.978971, -51.138107',
        '-29.978971 -51.138107',
        '-29.978971;-51.138107',
        '(-29.978971, -51.138107)',
        '-29,978971, -51,138107',
        '-29,978971 -51,138107',
        'LAT: -29.978971 LON: -51.138107',
    ])('lê "%s"', (text) => expect(parseCoords(text)).toEqual(at));

    it.each(['r josue de castro', 'Rua A, 10', '100, 200', '-29,978971', '-29.9', '91.5, 10.0', ''])(
        'não confunde "%s" com coordenadas', (text) => expect(parseCoords(text)).toBeNull(),
    );
});
