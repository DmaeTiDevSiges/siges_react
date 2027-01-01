import type { OrderVisitAssetView } from '../types';
import { buildBrief, findSensitive, getReleaseBlockers, getSensitiveTerms, redact } from './marketingRules';

const asset = {
    clientName: 'DMAE', beforeClientName: 'DMAE Pluvial', afterClientName: 'DMAE Água',
    beforeUnitDescription: 'EBAP São João', afterUnitDescription: 'Oficina Central',
    beforeTagDescription: 'Poço 2', beforeTagSubDescription: 'Lado Norte',
    afterTagDescription: 'Bancada 4', afterTagSubDescription: 'Canto Sul',
    beforeLocation: 'Rua A, 10', afterLocation: 'Rua B, 20',
    code: 'BMB-0042', serial: 'SN998877', orderMask: 'OS-120/26', ovMask: 'VT-450/26',
    oTeamLeaderNameShort: 'Carlos Lima', reportedUserNameShort: 'Ana Souza',
    beforeComments: 'Bomba BMB-0042 da EBAP SAO JOAO travada.',
    activitiesDescription: 'Troca de rolamentos por Carlos Lima',
    afterComments: 'Operando normalmente no DMAE.',
} as unknown as OrderVisitAssetView;

describe('redact', () => {
    it('ignora acento e caixa', () => {
        expect(redact('Bomba da EBAP São João', ['SAO JOAO'])).toBe('Bomba da EBAP [removido]');
    });
    it('termo curto só sai como palavra inteira', () => {
        expect(redact('Bomba B12 no setor B1', ['B1'])).toBe('Bomba B12 no setor [removido]');
        expect(redact('Sábado o Sá voltou', ['Sá'])).toBe('Sábado o [removido] voltou');
    });
    it('remove o termo maior primeiro', () => {
        expect(redact('No DMAE Pluvial', ['DMAE', 'DMAE Pluvial'])).toBe('No [removido]');
    });
    it('trata acento decomposto sem deslocar o texto', () => {
        expect(redact('EBAP Sa\u0303o Joa\u0303o parada', ['São João'])).toBe('EBAP [removido] parada');
    });
});

describe('findSensitive', () => {
    it.each(['ABC1D23', 'ABC-1234', '(51) 99999-0000', 'a@b.com', '123.456.789-00', '12.345.678/0001-90'])('acha %s', value => {
        expect(findSensitive(`contato ${value} aqui`, [])).toEqual([value]);
    });
    it('não confunde medidas e prazos', () => {
        expect(findSensitive('Concluído em 3 dias, 120 m³/h', [])).toEqual([]);
    });
    it('devolve o trecho como está no texto, sem repetir', () => {
        expect(findSensitive('São João e São João', ['SAO JOAO'])).toEqual(['São João']);
    });
});

describe('getSensitiveTerms', () => {
    it('reúne todos os identificadores', () => {
        expect(getSensitiveTerms(asset, false)).toEqual(expect.arrayContaining([
            'DMAE', 'DMAE Pluvial', 'DMAE Água', 'EBAP São João', 'Oficina Central', 'Poço 2', 'Lado Norte', 'Bancada 4',
            'Canto Sul', 'Rua A, 10', 'Rua B, 20', 'BMB-0042', 'SN998877', 'OS-120/26', 'VT-450/26', 'Carlos Lima', 'Ana Souza',
        ]));
    });
    it('ignora vazios', () => {
        expect(getSensitiveTerms({ code: ' ', serial: undefined } as unknown as OrderVisitAssetView, false)).toEqual([]);
    });
    it('cliente autorizado deixa de ser sensível', () => {
        const terms = getSensitiveTerms(asset, true);
        ['DMAE', 'DMAE Pluvial', 'DMAE Água'].forEach(name => expect(terms).not.toContain(name));
        expect(terms).toContain('EBAP São João');
    });
});

describe('buildBrief', () => {
    const input = { channel: 'linkedin' as const, result: 'Vazão normal na EBAP São João', duration: '3 dias', allowClientName: false };
    it('envia tudo sem dados sensíveis', () => {
        expect(buildBrief(asset, input)).toEqual({
            channel: 'linkedin',
            before: 'Bomba [removido] da [removido] travada.',
            activities: 'Troca de rolamentos por [removido]',
            after: 'Operando normalmente no [removido].',
            result: 'Vazão normal na [removido]', duration: '3 dias', clientName: null,
        });
    });
    it('com autorização, leva o nome do cliente', () => {
        expect(buildBrief(asset, { ...input, allowClientName: true })).toMatchObject({ clientName: 'DMAE', after: 'Operando normalmente no DMAE.' });
    });
});

describe('getReleaseBlockers', () => {
    const ok = {
        body: 'Texto', beforePhotoUrl: 'a', afterPhotoUrl: 'b', sensitive: [] as string[],
        checks: { clientAuthorized: true, teamAuthorized: true, ppeOk: true, photosSafe: true },
    };
    it('tudo certo libera', () => expect(getReleaseBlockers(ok)).toEqual([]));
    it.each([
        ['texto', { body: '  ' }], ['foto de antes', { beforePhotoUrl: null }], ['foto de depois', { afterPhotoUrl: null }],
        ['cliente', { checks: { ...ok.checks, clientAuthorized: false } }], ['equipe', { checks: { ...ok.checks, teamAuthorized: false } }],
        ['EPI', { checks: { ...ok.checks, ppeOk: false } }], ['fotos', { checks: { ...ok.checks, photosSafe: false } }],
        ['DMAE', { sensitive: ['DMAE'] }],
    ])('falta %s: um motivo', (word, change) => {
        const blockers = getReleaseBlockers({ ...ok, ...change });
        expect(blockers).toHaveLength(1);
        expect(blockers[0]).toContain(word);
    });
});
