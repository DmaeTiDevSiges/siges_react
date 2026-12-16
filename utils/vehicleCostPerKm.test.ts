import { applyVehicleCostPerKm, vehicleCostPerKm } from './vehicleCostPerKm';

describe('vehicleCostPerKm', () => {
    it('soma aluguel/Km, despesas/Km e fixo/Km', () => {
        expect(vehicleCostPerKm({ rentalValue: 3354.71, expensesValue: 72, totalKm: 72, fixedPerKm: 1.2 })).toBeCloseTo(3354.71 / 72 + 1 + 1.2);
    });
    it('sem Km apropriado não há custo por Km', () => {
        expect(vehicleCostPerKm({ rentalValue: 100, expensesValue: 0, totalKm: 0, fixedPerKm: 2 })).toBeNull();
    });
});

describe('applyVehicleCostPerKm', () => {
    const linha = { id: 1, vehicle_id: 7, cost_type: 'odometer', amount: 72, value_unit: 1.2, value_total: 86.4 };

    it('troca unitário e total pelo custo/Km da competência do lançamento', () => {
        const [r] = applyVehicleCostPerKm([linha], { '1': '2026-12' }, { '7|2026-12': 47.8 });
        expect(r.value_unit).toBe(47.8);
        expect(r.value_total).toBeCloseTo(3441.6);
    });
    it('mantém o gravado sem custo apurado, sem competência ou fora de linha de Km', () => {
        const idle = { ...linha, id: 2, cost_type: 'idle' };
        const semMes = { ...linha, id: 3 };
        const rows = applyVehicleCostPerKm([linha, idle, semMes], { '1': '2026-11', '2': '2026-12' }, { '7|2026-12': 47.8 });
        expect(rows).toEqual([linha, idle, semMes]);
    });
});
