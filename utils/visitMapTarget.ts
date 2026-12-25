import type { OrderVisit } from '../types';

export interface PositionLocation {
    unitId: string;
    assetTagId: string;
    /** null = o próprio setor, sem posição. */
    assetTagSubId: string | null;
    latitude: number;
    longitude: number;
}

export interface UnitLocation {
    latitude?: number | null;
    longitude?: number | null;
    imageUrl?: string;
}

export interface VisitMapTarget {
    lat: number;
    lng: number;
    imageUrl?: string;
    /** Setor/posição de onde veio a localização; vazio = cadastro da unidade. */
    place?: string;
}

type Visit = Pick<OrderVisit, 'unitId' | 'assetTagId' | 'assetTagSubId' | 'assetTagDescription' | 'assetTagSubDescription'>;

/** Onde marcar a visita no mapa: posição com localização informada → setor → cadastro da unidade. */
export const visitMapTarget = (visit: Visit, positions: PositionLocation[], unit?: UnitLocation): VisitMapTarget | null => {
    const imageUrl = unit?.imageUrl;
    const inSector = positions.filter(p => p.unitId === visit.unitId && p.assetTagId === visit.assetTagId);
    const position = visit.assetTagSubId ? inSector.find(p => p.assetTagSubId === visit.assetTagSubId) : undefined;
    if (position) {
        const place = [visit.assetTagDescription, visit.assetTagSubDescription].filter(Boolean).join(' / ');
        return { lat: position.latitude, lng: position.longitude, imageUrl, place };
    }
    const sector = inSector.find(p => p.assetTagSubId === null);
    if (sector) return { lat: sector.latitude, lng: sector.longitude, imageUrl, place: visit.assetTagDescription };
    if (unit?.latitude && unit?.longitude) return { lat: unit.latitude, lng: unit.longitude, imageUrl };
    return null;
};
