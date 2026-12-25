package com.ag.siges;

/**
 * Percebe deslocamento em veículo pela velocidade do GPS. Reserva para quando o Android não
 * informa a atividade (permissão "Atividade física" negada). Sem dependência do Android: testável.
 */
final class SpeedMotionDetector {

    /** ~14 km/h: acima de quem anda ou corre, abaixo do trânsito lento. */
    static final float VEHICLE_MPS = 4f;
    /** Semáforo e congestionamento não encerram o deslocamento. */
    static final long STOP_AFTER_MS = 120_000;
    private static final long MIN_GAP_MS = 5_000;
    private static final long MAX_GAP_MS = 300_000;

    private boolean moving = false;
    private long lastFastMs = 0;

    /**
     * @param timeMs           hora da leitura
     * @param reportedMps      velocidade informada pelo GPS; NaN = não informada
     * @param distanceM        distância até a leitura anterior; NaN = não há anterior
     * @param elapsedMs        tempo desde a leitura anterior
     * @param accuracyMarginM  soma das margens de erro das duas leituras (o "salto" que não é movimento)
     * @return true = em veículo
     */
    boolean update(long timeMs, float reportedMps, float distanceM, long elapsedMs, float accuracyMarginM) {
        float speed = 0f;
        if (!Float.isNaN(reportedMps)) {
            speed = reportedMps;
        } else if (!Float.isNaN(distanceM) && elapsedMs >= MIN_GAP_MS && elapsedMs <= MAX_GAP_MS) {
            speed = Math.max(0f, distanceM - accuracyMarginM) / (elapsedMs / 1000f);
        }

        if (speed >= VEHICLE_MPS) {
            moving = true;
            lastFastMs = timeMs;
        } else if (moving && timeMs - lastFastMs >= STOP_AFTER_MS) {
            moving = false;
        }
        return moving;
    }

    void reset() {
        moving = false;
        lastFastMs = 0;
    }
}
