import { getUtilizationMismatch } from './utilizationMismatch';

const rows = (...kms: number[]) => kms.map(kmDiff => ({ kmDiff }));

describe('getUtilizationMismatch', () => {
    it('devolve null quando os km listados batem com os km apurados', () => {
        expect(getUtilizationMismatch(rows(24, 23), 47)).toBeNull();
    });

    it('caso da captura: tabela lista 47 km e a competência foi apurada com 24', () => {
        expect(getUtilizationMismatch(rows(24, 23), 24)).toEqual({ listedKm: 47, apportionedKm: 24, diffKm: 23 });
    });

    it('diferença para menos: tabela lista menos km que o apurado (diff negativa)', () => {
        expect(getUtilizationMismatch(rows(10), 24)).toEqual({ listedKm: 10, apportionedKm: 24, diffKm: -14 });
    });

    it('compara km inteiros: fração que some no arredondamento do banco não avisa', () => {
        expect(getUtilizationMismatch(rows(23.6, 23.4), 47)).toBeNull();
    });

    it('sem linhas na tabela não há o que comparar', () => {
        expect(getUtilizationMismatch([], 24)).toBeNull();
    });

    it('apurado nulo ou inválido não avisa (competência ainda sem apuração)', () => {
        expect(getUtilizationMismatch(rows(24), null)).toBeNull();
        expect(getUtilizationMismatch(rows(24), Number.NaN)).toBeNull();
    });
});
