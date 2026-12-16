import { aggregateAppropriation } from './aggregateAppropriation';
import { labelIdleLines, vehicleCompetence } from './vehicleCompetence';

describe('vehicleCompetence', () => {
    it('visita de novembro lançada em dezembro conta em novembro', () => {
        expect(vehicleCompetence({ ov_started_at: '2026-11-30T22:00:00', ov_created_at: '2026-12-01T08:00:00' }, '2026-12-11T10:00:00')).toBe('2026-11');
    });
    it('Km já apropriado fica no mês da apropriação', () => {
        expect(vehicleCompetence({ ov_started_at: '2026-07-31T22:00:00' }, '2026-08-02', '2026-08')).toBe('2026-08');
    });
    it('sem início usa a criação da visita e, por fim, a do lançamento', () => {
        expect(vehicleCompetence({ ov_started_at: null, ov_created_at: '2026-10-05T08:00:00' }, '2026-12-11')).toBe('2026-10');
        expect(vehicleCompetence(undefined, '2026-12-11T10:00:00')).toBe('2026-12');
        expect(vehicleCompetence(null, null)).toBe('');
    });
});

it('ociosidade soma no transporte em linha própria, em mês', () => {
    const rows = aggregateAppropriation(labelIdleLines([
        { cost_type: 'odometer', vehicle_description: 'FUY7I67', unit: 'KM', amount: 10, value_unit: 2, value_total: 20 },
        { cost_type: 'idle', vehicle_description: 'FUY7I67', unit: 'KM', amount: 1, value_unit: 10330.98, value_total: 10330.98 },
    ]), 'code', 'vehicle_description');
    expect(rows.map(r => [r.description, r.unit, r.value_total])).toEqual([
        ['FUY7I67', 'KM', 20], ['FUY7I67 — Ociosidade', 'MÊS', 10330.98],
    ]);
});
