import { render, screen } from '@testing-library/react';

const mockData = { getUnitAssetTagItemById: jest.fn(), getUnits: jest.fn(), getAssetAvailabilityHistory7Days: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockData as any)[name](...a) }),
}));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: () => false }) }));
jest.mock('../../components/ui/OptimizedImage', () => ({ OptimizedImage: () => null }));
jest.mock('../../components/ui/AvailabilityHistory', () => ({ AvailabilityHistory: () => null }));

import { UnitAssetTagAvailableDetails } from './UnitAssetTagAvailableDetails';

const open = async (extra: Record<string, unknown>) => {
    mockData.getUnitAssetTagItemById.mockResolvedValue({ last_is_available: true, last_reported_at: '2026-11-28 10:00:00', last_reported_by_name: 'José', ...extra });
    render(<UnitAssetTagAvailableDetails unitId="13" assetTagId="8" onBack={jest.fn()} onNewEntry={jest.fn()} />);
    await screen.findByText('José');
};

beforeEach(() => { mockData.getUnits.mockResolvedValue([]); mockData.getAssetAvailabilityHistory7Days.mockResolvedValue([]); });

describe('último informe feito sem internet', () => {
    it('mostra o selo com a chegada no servidor', async () => {
        await open({ last_report_is_offline: true, last_report_arrived_at: '2026-11-28 12:00:00' });
        expect(screen.getByText('Enviado sem internet · chegou em 28/11 às 12:00')).toBeInTheDocument();
    });

    it('informe com internet não mostra selo', async () => {
        await open({ last_report_is_offline: false, last_report_arrived_at: '2026-11-28 10:00:00' });
        expect(screen.queryByText(/Enviado sem internet/)).not.toBeInTheDocument();
    });
});
