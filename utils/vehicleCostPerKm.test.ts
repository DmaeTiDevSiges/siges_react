import { applyVehicleCostPerKm, summarizeVisitTransport, vehicleCostPerKm, withTransportCost, withTransportLines } from './vehicleCostPerKm';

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

describe('transporte nos PDFs', () => {
    const gravadas = [
        { id: 1, ov_id: 9, vehicle_id: 7, cost_type: 'rate', amount: 10, value_total: 12 },
        { id: 2, ov_id: 9, vehicle_id: 7, cost_type: 'rental', amount: 10, value_total: 400 },
        { id: 3, ov_id: 9, vehicle_id: 8, cost_type: 'rental', amount: 5, value_total: 50 },
    ];
    const custeadas = applyVehicleCostPerKm(gravadas, { '1': '2026-12' }, { '7|2026-12': 45 });
    const custo = summarizeVisitTransport(gravadas, custeadas, { '9': 2 })['9'];

    it('não conta em dobro o rateio antigo do mesmo veículo', () => {
        expect(custeadas.map(l => l.id)).toEqual([1, 3]);
    });
    it('visita recebe a diferença inteira e o ativo, a sua parte', () => {
        expect(custo).toMatchObject({ delta: 38, assetsAmount: 2 });
        expect(withTransportCost({ vehiclesValue: 462, totalValue: 562 }, custo)).toEqual({ vehiclesValue: 500, totalValue: 600 });
        expect(withTransportCost({ vehiclesValue: 231, totalValue: 331 }, custo, 2)).toEqual({ vehiclesValue: 250, totalValue: 350 });
    });
    it('linhas do relatório somam o transporte da visita', () => {
        const linhas = withTransportLines([{ id: '1', valueTotal: 12 }, { id: '2', valueTotal: 400 }, { id: '3', valueTotal: 50 }], custo);
        expect(linhas).toEqual([{ id: '1', valueTotal: 450 }, { id: '3', valueTotal: 50 }]);
    });
    it('sem custo consultado mantém o gravado', () => {
        const v = { vehiclesValue: 1, totalValue: 2 };
        expect(withTransportCost(v, undefined)).toBe(v);
        expect(withTransportLines([{ id: '1', valueTotal: 12 }], undefined)).toEqual([{ id: '1', valueTotal: 12 }]);
    });
});
