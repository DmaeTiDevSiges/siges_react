import { visitMapTarget } from './visitMapTarget';

const visit = { oId: '7', unitId: '1', assetTagDescription: 'BOMBEAMENTO', assetTagSubDescription: 'GMB 01' };
const at = (orderId: string, unitId: string, latitude: number) => ({ orderId, unitId, latitude, longitude: -51 });
const unit = { latitude: -30, longitude: -51, imageUrl: 'foto' };

it('usa o setor/posição da OS da visita, com a foto da unidade', () => {
    expect(visitMapTarget(visit, [at('6', '1', -31), at('7', '1', -32)], unit))
        .toEqual({ lat: -32, lng: -51, imageUrl: 'foto', place: 'BOMBEAMENTO / GMB 01' });
});

it('OS sem setor/posição localizado usa a unidade; o de outra OS não conta', () => {
    expect(visitMapTarget(visit, [at('6', '1', -31)], unit)).toEqual({ lat: -30, lng: -51, imageUrl: 'foto' });
});

it('setor/posição de outra unidade não conta', () => {
    expect(visitMapTarget(visit, [at('7', '2', -32)], unit)?.lat).toBe(-30);
});

it('unidade sem coordenadas aparece pelo setor/posição; sem nada, não aparece', () => {
    expect(visitMapTarget(visit, [at('7', '1', -32)])?.lat).toBe(-32);
    expect(visitMapTarget(visit, [], { latitude: null, longitude: null })).toBeNull();
});
