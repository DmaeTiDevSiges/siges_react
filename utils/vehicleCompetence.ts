/**
 * Competência ('YYYY-MM') do transporte: mês da VISITA (início; sem início, criação da visita).
 * Km já apropriado fica no mês em que foi apropriado (`allocatedMonth`), para o fechado não mudar.
 * A data do lançamento só vale se a visita não tiver nenhuma. Mesma regra das funções
 * fc_vehicle_rental_* (migration 20261250). Ociosidade não usa isto: tem competência própria.
 */
export const vehicleCompetence = (
    visit?: { ov_started_at?: string | null; ov_created_at?: string | null } | null,
    lineCreatedAt?: string | null,
    allocatedMonth?: string | null
): string => String(allocatedMonth || visit?.ov_started_at || visit?.ov_created_at || lineCreatedAt || '').slice(0, 7);

/** Ociosidade é a mensalidade do veículo parado: linha própria, medida em mês e não em Km. */
export const labelIdleLines = (lines: any[]): any[] => lines.map(line => (
    line.cost_type === 'idle'
        ? { ...line, unit: 'MÊS', vehicle_description: `${line.vehicle_description || line.vehicle_plates || 'Veículo'} — Ociosidade` }
        : line
));
