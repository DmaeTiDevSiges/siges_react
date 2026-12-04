import type { Coords } from './geo';

/** Posição localizada a marcar no mapa de disponibilidade. */
export interface PositionMarker extends Coords {
    id: string;
    unitId: number;
    label: string;
    isAvailable: boolean;
}

const isLocated = (asset: any) => asset.isActive && !!asset.location;

/** `units` são as linhas de computeUnitsRows (posições já filtradas pelo setor). */
export const buildPositionMarkers = (units: any[], selectedUnitId: number | null, showAll: boolean): PositionMarker[] =>
    units
        .filter(unit => showAll || Number(unit.id) === selectedUnitId)
        .flatMap(unit => unit.assets.filter(isLocated).map((asset: any): PositionMarker => ({
            id: String(asset.id),
            unitId: Number(unit.id),
            label: asset.description,
            isAvailable: !!asset.isAvailable,
            ...asset.location,
        })));

export const hasLocatedPositions = (units: any[]): boolean => units.some(unit => unit.assets.some(isLocated));
