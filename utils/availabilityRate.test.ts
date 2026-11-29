import { getRateBadge, getRateTotal } from './availabilityRate';

const rows = (...rates: unknown[]) => rates.map(r => ({ asset_available_rate: r }));

describe('getRateBadge', () => {
    it.each([
        [0.33333, 0.33333, 'Rateio 33,33%', 'green'],
        ['0.33333', '0.33333', 'Rateio 33,33%', 'green'],
        [0.5, 0.5, 'Rateio 50%', 'green'],
        [0.125, 0.125, 'Rateio 12,5%', 'green'],
        [0.33333, 0, 'Rateio 0% de 33,33%', 'red'],
        [0.33333, null, 'Rateio 0% de 33,33%', 'red'],
        [0.5, 0.25, 'Rateio 25% de 50%', 'red'],
        [0, 0, 'Rateio 0%', 'gray'],
        [null, undefined, 'Rateio 0%', 'gray'],
        [0.33333, 0.5, 'Rateio 50% de 33,33%', 'gray'],
        [0, 0.5, 'Rateio 50% de 0%', 'gray'],
    ])('cadastrado %p, contando %p', (configured, current, label, tone) => {
        expect(getRateBadge(configured, current)).toEqual({ label, tone });
    });
});

describe('getRateTotal', () => {
    it.each([
        [[0.33333, 0.33333, 0.33333], 'Soma dos rateios: 100%', true],
        [['0.5', '0.5'], 'Soma dos rateios: 100%', true],
        [[0.999], 'Soma dos rateios: 100%', true],
        [[1.001], 'Soma dos rateios: 100%', true],
        [[0.9989], 'Soma dos rateios: 99,89%', false],
        [[1.0011], 'Soma dos rateios: 100,11%', false],
        [[0.4, 0.5], 'Soma dos rateios: 90%', false],
        [[null, undefined], 'Soma dos rateios: 0%', false],
    ])('%p', (rates, label, isComplete) => {
        expect(getRateTotal(rows(...rates))).toEqual({ label, isComplete });
    });
});
