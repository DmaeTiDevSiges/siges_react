/** Normaliza a resposta da IA na leitura do odômetro. `null` = não foi possível ler com certeza. */
export const parseOdometerReading = (text: string): number | null => {
    const match = String(text || '').match(/\{[\s\S]*\}/);
    if (!match) return null;
    let value: unknown;
    try {
        value = JSON.parse(match[0]).odometer;
    } catch {
        return null;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    const km = Math.floor(value);
    return km > 0 && km < 10_000_000 ? km : null;
};
