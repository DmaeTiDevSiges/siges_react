import { buildPositionMarkers, hasLocatedPositions } from './positionMarkers';

const at = { latitude: 1, longitude: 2 };
const asset = (id: number, over: object = {}) => ({ id, description: `P${id}`, isActive: true, isAvailable: true, location: at, ...over });
const units = [
    { id: '10', assets: [asset(1), asset(2, { isActive: false }), asset(3, { location: null })] },
    { id: '11', assets: [asset(4, { isAvailable: null })] },
];

describe('buildPositionMarkers', () => {
    it('sem seleção e sem "todas" não marca nada', () => expect(buildPositionMarkers(units, null, false)).toEqual([]));

    it('só a unidade selecionada, ignorando inativa e sem localização', () => {
        expect(buildPositionMarkers(units, 10, false)).toEqual([{ id: '1', unitId: 10, label: 'P1', isAvailable: true, ...at }]);
    });

    it('"todas" inclui todas as unidades; nunca informada conta como indisponível', () => {
        const markers = buildPositionMarkers(units, null, true);
        expect(markers.map(m => m.id)).toEqual(['1', '4']);
        expect(markers[1].isAvailable).toBe(false);
    });

    it('hasLocatedPositions ignora inativas', () => {
        expect(hasLocatedPositions(units)).toBe(true);
        expect(hasLocatedPositions([{ id: '1', assets: [asset(1, { isActive: false })] }])).toBe(false);
    });
});
