import { registerPlugin } from '@capacitor/core';

// Plugin nativo (android/.../LocationServicePlugin.java) que controla o
// LocationForegroundService. Registrado uma única vez e compartilhado pelo
// hook de rastreamento e pelo permissionService.

export interface LocationServiceStatus {
    fineLocation: boolean;
    /** "Permitir o tempo todo" (Android 10+). */
    backgroundLocation: boolean;
    /** "Atividade física" (Android 10+). Ausente em APK que não a declara. */
    activityRecognition?: boolean;
    ignoringBatteryOptimizations: boolean;
    /** false = o serviço se desligou (token revogado ou usuário indisponível) ou foi parado. */
    trackingEnabled: boolean;
    /** Serviço ativo agora (inclusive pausado fora do expediente). Ausente em APK antigo. */
    running?: boolean;
    manufacturer: string;
    sdkInt: number;
}

export interface LocationServicePlugin {
    start(opts: {
        userId: string;
        supabaseUrl: string;
        supabaseKey: string;
        /** Token do aparelho emitido por fn_tracker_issue_token. */
        trackerToken: string;
        intervalSeconds: number;
        distanceMeters: number;
        /**
         * JSON de cfg_app.tracker_config (intervalos por atividade). Opcional:
         * ausente → padrões do APK. APKs antigos ignoram o campo.
         */
        trackerConfig?: string;
        /** users.shift_start / shift_end ("HH:mm[:ss]"). APKs antigos ignoram. */
        shiftStart?: string;
        shiftEnd?: string;
        /** true = visita aberta: rastreia mesmo fora do expediente. */
        ignoreShift?: boolean;
    }): Promise<void>;
    stop(): Promise<void>;
    getStatus(): Promise<LocationServiceStatus>;
    requestIgnoreBatteryOptimizations(): Promise<{ ignoringBatteryOptimizations: boolean }>;
    /**
     * Pede "Permitir o tempo todo". Android 11+: abre direto a tela
     * "Permissões de localização" do app. `shown=false` = o sistema não exibiu nada.
     */
    requestBackgroundLocation(): Promise<{ granted: boolean; shown: boolean; needsForeground?: boolean }>;
    /** Pede "Atividade física", para o Android informar parado / a pé / em veículo. */
    requestActivityRecognition(): Promise<{ granted: boolean; shown: boolean }>;
    openAppSettings(): Promise<void>;
}

export const LocationService = registerPlugin<LocationServicePlugin>('LocationService');
