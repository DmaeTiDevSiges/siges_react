import type { AvailabilityStatus } from '../assets/availabilityBaseService';
import { replaceUnitStatus } from './availabilityBase';
import { readAvailabilityBase, updateAvailabilityBase } from './availabilityStore';
import { isOnline } from './offlineConfig';

type StatusSource = (unitId: string) => Promise<AvailabilityStatus>;

/** Quem busca a situação no servidor; a camada offline informa ao ser instalada. */
let source: StatusSource | null = null;

export const setUnitStatusSource = (next: StatusSource): void => {
    source = next;
};

/**
 * Atualiza no aparelho a situação dos setores de uma unidade, com o que está no
 * servidor. Pedidos feitos durante a busca se juntam em uma única busca
 * seguinte, para que ninguém fique com uma resposta anterior ao próprio pedido.
 * Devolve se a cópia ficou igual ao servidor.
 */
const fetchAndSave = async (unitId: string): Promise<boolean> => {
    try {
        if (!source || !isOnline() || !(await readAvailabilityBase())) return false;
        const status = await source(unitId);
        // Resposta vazia (sessão ou permissão) não apaga o que está no aparelho.
        if (!status?.nodes?.length) return false;
        await updateAvailabilityBase(base => replaceUnitStatus(base, unitId, status));
        return true;
    } catch (e) {
        console.warn('[offline] situação da unidade não atualizada no aparelho:', e);
        return false;
    }
};

const running = new Map<string, Promise<boolean>>();
const waiting = new Map<string, Promise<boolean>>();

export const refreshUnitOnDevice = (unitId: string): Promise<boolean> => {
    const current = running.get(unitId);
    if (!current) {
        const run = fetchAndSave(unitId).finally(() => running.delete(unitId));
        running.set(unitId, run);
        return run;
    }
    let next = waiting.get(unitId);
    if (!next) {
        next = current.then(() => {
            waiting.delete(unitId);
            return refreshUnitOnDevice(unitId);
        });
        waiting.set(unitId, next);
    }
    return next;
};
