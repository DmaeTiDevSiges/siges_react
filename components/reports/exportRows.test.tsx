import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Order } from '../../types';

const mockGetOrdersFilters = jest.fn();
const mockGetUnscheduledSS = jest.fn();
const mockExport = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: {
        getOrdersFilters: (...args: unknown[]) => mockGetOrdersFilters(...args),
        getUnscheduledSS: (...args: unknown[]) => mockGetUnscheduledSS(...args),
    },
}));
jest.mock('../../utils/ExcelExportUtils', () => ({
    ExcelExportUtils: { formatDataForExport: (rows: unknown[]) => rows, exportToExcel: (...args: unknown[]) => mockExport(...args) },
}));
jest.mock('sonner', () => ({ toast: { loading: jest.fn(), success: jest.fn(), error: jest.fn() } }));

import { ExcelExportButton } from './ExcelExportButton';
import { RequestsExcelExportButton } from './RequestsExcelExportButton';

const rows = [{ id: '1', orderMask: '1.1.2026' }, { id: '2', orderMask: '2.1.2026' }] as Order[];
const exportedIds = () => mockExport.mock.calls[0][0].map((o: Order) => o.id);

beforeEach(() => jest.clearAllMocks());

it.each([
    ['OS', ExcelExportButton],
    ['SS', RequestsExcelExportButton],
])('%s: com as linhas da tela, badge e arquivo têm os mesmos registros', async (_name, Button) => {
    render(<Button filters={{}} filename="x" rows={rows} totalCount={99} />);
    const button = screen.getByRole('button', { name: /\(2\)$/ });
    fireEvent.click(button);
    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
    expect(exportedIds()).toEqual(['1', '2']);
    expect(mockGetOrdersFilters).not.toHaveBeenCalled();
    expect(mockGetUnscheduledSS).not.toHaveBeenCalled();
});

it('sem as linhas da tela: conta pelo total e busca tudo', async () => {
    const fetchData = jest.fn().mockResolvedValue({ data: rows, total: 350 });
    render(<ExcelExportButton filters={{}} filename="x" totalCount={350} fetchData={fetchData} />);
    fireEvent.click(screen.getByRole('button', { name: /\(350\)$/ }));
    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
    expect(fetchData).toHaveBeenCalledWith(expect.objectContaining({ page: 0, pageSize: 1000 }));
});
