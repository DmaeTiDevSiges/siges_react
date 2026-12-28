import type { OrderVisit } from '../types';

/** Localização do setor/posição (unit_asset_tag_id) de uma OS. */
export interface OrderPositionLocation {
    orderId: string;
    unitId: string;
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

type Visit = Pick<OrderVisit, 'oId' | 'unitId' | 'assetTagDescription' | 'assetTagSubDescription'>;

/** Onde marcar a visita no mapa: setor/posição da OS com localização informada → cadastro da unidade (mesma regra gravada na OS). */
export const visitMapTarget = (visit: Visit, positions: OrderPositionLocation[], unit?: UnitLocation): VisitMapTarget | null => {
    const imageUrl = unit?.imageUrl;
    const position = positions.find(p => p.orderId === visit.oId && p.unitId === visit.unitId);
    if (position) {
        const place = [visit.assetTagDescription, visit.assetTagSubDescription].filter(Boolean).join(' / ');
        return { lat: position.latitude, lng: position.longitude, imageUrl, place };
    }
    if (unit?.latitude && unit?.longitude) return { lat: unit.latitude, lng: unit.longitude, imageUrl };
    return null;
};
