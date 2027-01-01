import type { OrderVisitAssetView } from '../types';
import { buildBrief, canDismiss, findSensitive, getReleaseBlockers, getSensitiveTerms, getServicePlace, isReleasedCode, redact } from './marketingRules';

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
    it.each([
        'ABC1D23', 'ABC 1D23', 'abc-1234', 'placa ABC 1234', 'placa: ABC1234', 'a@b.com',
        '(51) 99999-0000', '51999990000', '(51) 999990000', '51 99999 0000', '+55 51 99999-0000', '(51) 3333.4444', '51 3333-4444', '99999-0000', '3333-4444', '0800 123 4567',
        '123.456.789-00', '12345678900', '12.345.678/0001-90', '12345678000190',
    ])('acha %s', value => {
        expect(findSensitive(`contato ${value} aqui`, [])).toEqual([value]);
    });
    it.each([
        'Concluído em 3 dias, 120 m³/h', 'Contrato 2025-2026', 'de 1500-2000 rpm', 'de 3000-3500 rpm', 'motor WEG3000', 'bomba KSB2500',
        'motor 1500 rpm', 'norma NBR5410', 'NBR 5410', 'NBR-5410', 'ISO9001', 'ISO 9001', 'ISO-9001',
    ])('não confunde "%s"', text => {
        expect(findSensitive(text, [])).toEqual([]);
    });
    it('ignora diferença de espaço e hífen', () => {
        expect(findSensitive('Na EBAP-São João e na EBAP  São João', ['EBAP São João'])).toEqual(['EBAP-São João', 'EBAP  São João']);
    });
    it('devolve o trecho como está no texto, sem repetir', () => {
        expect(findSensitive('São João e São João', ['SAO JOAO'])).toEqual(['São João']);
    });
});

describe('canDismiss', () => {
    it('só o que foi achado pelo formato, nunca um dado do relatório', () => {
        expect(canDismiss('SKF-6205', ['DMAE'])).toBe(true);
        expect(canDismiss('Dmae', ['DMAE'])).toBe(false);
    });
});

describe('getSensitiveTerms', () => {
    const terms = (data: object, allow = false) => getSensitiveTerms(data as OrderVisitAssetView, allow);
    it.each(['-', '0', '1', '12', 'S/N', 's/n', 'N/A', 'Sem série', '---'])('ignora o valor vazio de sentido "%s"', serial => {
        expect(terms({ serial })).toEqual([]);
    });
    it('setor com nome técnico comum não é sensível; com número, identifica o lugar', () => {
        expect(terms({ beforeTagDescription: 'Bombeamento', beforeTagSubDescription: 'Bomba Centrífuga' })).toEqual([]);
        expect(terms({ beforeTagDescription: 'Poço 2' })).toEqual(['Poço 2']);
    });
    it.each(['CORSAN S.A.', 'CORSAN - Companhia de Saneamento', 'CORSAN LTDA', 'CORSAN (RS)'])('acha a forma curta de "%s"', clientName => {
        expect(findSensitive('Obra da Corsan', terms({ clientName }))).toEqual(['Corsan']);
    });
    it('acha só o primeiro nome da pessoa', () => {
        expect(findSensitive('Carlos e Ana trocaram', terms({ oTeamLeaderNameShort: 'Carlos Lima', reportedUserNameShort: 'Ana Souza' }))).toEqual(['Carlos', 'Ana']);
    });
    it('unidade com o nome do cliente autorizado não bloqueia', () => {
        expect(terms({ clientName: 'DMAE', beforeUnitDescription: 'Dmae', afterUnitDescription: 'EBAP Norte' }, true)).toEqual(['EBAP Norte']);
    });
    it('reúne todos os identificadores', () => {
        expect(getSensitiveTerms(asset, false)).toEqual(expect.arrayContaining([
            'DMAE', 'DMAE Pluvial', 'DMAE Água', 'EBAP São João', 'Oficina Central', 'Poço 2', 'Bancada 4',
            'Rua A, 10', 'Rua B, 20', 'BMB-0042', 'SN998877', 'OS-120/26', 'VT-450/26', 'Carlos Lima', 'Ana Souza',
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

it('relatório longo é cortado para caber no limite do servidor', () => {
    const long = 'palavra '.repeat(3000);
    const brief = buildBrief({ beforeComments: long, activitiesDescription: long, afterComments: long } as OrderVisitAssetView,
        { channel: 'linkedin', result: long, duration: long, allowClientName: false });
    expect(JSON.stringify(brief).length).toBeLessThan(10_000);
});

describe('canal Comunidade', () => {
    const terms = getSensitiveTerms(asset, false, 'community');
    it('libera unidade, setor, local, código, série e números de OS e visita', () => {
        const text = 'EBAP São João, Poço 2, Lado Norte 3, Rua A, 10, SN998877, OS-120/26, VT-450/26';
        expect(findSensitive(text, terms)).toEqual([]);
        expect(findSensitive(text, getSensitiveTerms(asset, false, 'linkedin')).length).toBeGreaterThan(4);
    });
    it('continua achando pessoas, cliente e contatos', () => {
        expect(findSensitive('Carlos e Ana Souza no DMAE, (51) 99999-1234, a@b.com', terms)).toEqual(['Carlos', 'Ana Souza', 'DMAE', '(51) 99999-1234', 'a@b.com']);
        expect(findSensitive('No DMAE', getSensitiveTerms(asset, true, 'community'))).toEqual([]);
    });
    it('código do relatório com formato de placa passa; outra placa, não', () => {
        expect(isReleasedCode('BMB-0042', asset, 'community')).toBe(true);
        expect(isReleasedCode('BMB-0042', asset, 'linkedin')).toBe(false);
        expect(isReleasedCode('XYZ-1234', asset, 'community')).toBe(false);
    });
    it('local do serviço: unidade e setor/posição de onde o ativo foi atendido', () => {
        expect(getServicePlace({ ...asset, beforeTagSubLocationCode: 'P1' } as OrderVisitAssetView, terms))
            .toEqual(['Unidade: EBAP São João', 'Setor/Posição: Poço 2 > Lado Norte > P1']);
        expect(getServicePlace({ beforeUnitDescription: ' ' } as OrderVisitAssetView, terms)).toEqual([]);
    });
    it('unidade com o nome do cliente só aparece se ele puder ser citado', () => {
        const withClient = { ...asset, beforeUnitDescription: 'Sede DMAE' } as OrderVisitAssetView;
        expect(getServicePlace(withClient, terms)).toEqual(['Setor/Posição: Poço 2 > Lado Norte']);
        expect(getServicePlace(withClient, getSensitiveTerms(asset, true, 'community'))[0]).toBe('Unidade: Sede DMAE');
    });
    it('a IA continua sem receber esses dados', () => {
        const brief = buildBrief(asset, { channel: 'community', result: '', duration: '', allowClientName: false });
        expect(JSON.stringify(brief)).not.toMatch(/BMB-0042|EBAP/);
    });
});

describe('getReleaseBlockers', () => {
    const ok = {
        body: 'Texto', beforePhotoUrl: 'a', afterPhotoUrl: 'b', sensitive: [] as string[],
        checks: { clientAuthorized: true, teamAuthorized: true, ppeOk: true, photosSafe: true },
    };
    it('limite de 3.000 caracteres só na Comunidade', () => {
        const long = { ...ok, body: 'a'.repeat(3001) };
        expect(getReleaseBlockers({ ...long, channel: 'linkedin' })).toEqual([]);
        expect(getReleaseBlockers({ ...long, channel: 'community' })).toEqual(['Reduza o texto para até 3.000 caracteres.']);
    });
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
