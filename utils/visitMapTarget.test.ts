import { visitMapTarget } from './visitMapTarget';

const visit = { unitId: '1', assetTagId: '5', assetTagSubId: '9', assetTagDescription: 'BOMBEAMENTO', assetTagSubDescription: 'GMB 01' };
const at = (unitId: string, assetTagId: string, assetTagSubId: string | null, latitude: number) => ({ unitId, assetTagId, assetTagSubId, latitude, longitude: -51 });
const unit = { latitude: -30, longitude: -51, imageUrl: 'foto' };

it('usa a posição da OS, com a foto da unidade', () => {
    expect(visitMapTarget(visit, [at('1', '5', null, -31), at('1', '5', '9', -32)], unit))
        .toEqual({ lat: -32, lng: -51, imageUrl: 'foto', place: 'BOMBEAMENTO / GMB 01' });
});

it('posição sem localização cai para o setor', () => {
    expect(visitMapTarget(visit, [at('1', '5', null, -31), at('1', '5', '8', -33)], unit)).toMatchObject({ lat: -31, place: 'BOMBEAMENTO' });
});

it('sem setor nem posição localizados, usa a unidade; outra unidade ou setor não conta', () => {
    const target = visitMapTarget(visit, [at('2', '5', '9', -34), at('1', '6', '9', -35)], unit);
    expect(target).toEqual({ lat: -30, lng: -51, imageUrl: 'foto' });
});

it('unidade sem coordenadas aparece pela posição; sem nada, não aparece', () => {
    expect(visitMapTarget(visit, [at('1', '5', '9', -32)])?.lat).toBe(-32);
    expect(visitMapTarget(visit, [], { latitude: null, longitude: null })).toBeNull();
});
