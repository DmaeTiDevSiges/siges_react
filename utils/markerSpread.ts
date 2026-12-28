export interface ScreenPoint { id: string; x: number; y: number }
export type MarkerOffset = [dx: number, dy: number];

/** Espaço que um marcador com nome e foto ocupa na tela (px). */
const WIDTH = 52;
const HEIGHT = 66;

/** Deslocamentos possíveis, do mais perto para o mais longe. */
const CANDIDATES: MarkerOffset[] = (() => {
    const list: MarkerOffset[] = [];
    for (let col = -4; col <= 4; col++) for (let row = -4; row <= 4; row++) list.push([col * WIDTH, row * HEIGHT]);
    return list.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
})();

/**
 * Afasta na tela os marcadores que ficariam um em cima do outro (duas pessoas no mesmo lugar).
 * Quem não encosta em ninguém fica no ponto exato. `occupied`: marcadores que não saem do lugar.
 */
export const spreadMarkers = (points: ScreenPoint[], occupied: Omit<ScreenPoint, 'id'>[] = []): Map<string, MarkerOffset> => {
    const placed = [...occupied];
    const offsets = new Map<string, MarkerOffset>();
    // Ordem fixa: a cada atualização de posição ninguém troca de lugar à toa.
    [...points].sort((a, b) => a.id.localeCompare(b.id)).forEach(({ id, x, y }) => {
        const offset = CANDIDATES.find(([dx, dy]) => placed.every(p =>
            Math.abs(p.x - x - dx) >= WIDTH || Math.abs(p.y - y - dy) >= HEIGHT)) ?? [0, 0];
        offsets.set(id, offset);
        placed.push({ x: x + offset[0], y: y + offset[1] });
    });
    return offsets;
};
