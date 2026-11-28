import type { AvailabilityBase } from './availabilityBase';
import { getOfflineStore } from './offlineConfig';
import { OFFLINE_COLLECTIONS } from './store/offlineStore';

/**
 * Base de unidades e setores no aparelho. Fica também em memória: o arquivo é
 * grande (todas as unidades) e as telas a leem várias vezes seguidas.
 */
export const AVAILABILITY_BASE_KEY = 'availability:base';

let memory: AvailabilityBase | null = null;

export const readAvailabilityBase = async (): Promise<AvailabilityBase | null> => {
    if (!memory) {
        memory = (await getOfflineStore().get<AvailabilityBase>(OFFLINE_COLLECTIONS.catalog, AVAILABILITY_BASE_KEY).catch(() => null)) || null;
    }
    return memory;
};

export const saveAvailabilityBase = async (base: AvailabilityBase): Promise<void> => {
    await getOfflineStore().put(OFFLINE_COLLECTIONS.catalog, AVAILABILITY_BASE_KEY, base);
    memory = base;
};

/** Logout / limpeza dos dados do aparelho. */
export const forgetAvailabilityBase = (): void => {
    memory = null;
};
