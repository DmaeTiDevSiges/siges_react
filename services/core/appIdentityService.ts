import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

/**
 * Identificador do app Android (applicationId).
 * Nov/2026: com.ag.siges → br.com.sigesapp. Dez/2026: → br.com.sigesapp.dmae (o
 * anterior já estava em uso no Play Console). Pacotes diferentes são apps diferentes
 * para o Android: o antigo continua instalado até a pessoa desinstalar, e a versão
 * de transição dele mostra a tela de migração (LegacyAppMigrationScreen).
 */
export const CURRENT_APP_ID = 'br.com.sigesapp.dmae';
export const LEGACY_APP_IDS: readonly string[] = ['com.ag.siges', 'br.com.sigesapp'];

let cachedId: Promise<string | null> | null = null;

/** applicationId em execução (null fora do Android nativo ou se não for possível ler). */
export const getRunningAppId = (): Promise<string | null> => {
    if (!cachedId) {
        cachedId = (async () => {
            if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return null;
            try {
                return (await App.getInfo()).id || null;
            } catch {
                return null;
            }
        })();
    }
    return cachedId;
};

/** true quando o app em execução é um dos pacotes antigos (LEGACY_APP_IDS). */
export const isLegacyAppPackage = async (): Promise<boolean> => {
    const id = await getRunningAppId();
    return id !== null && LEGACY_APP_IDS.includes(id);
};
