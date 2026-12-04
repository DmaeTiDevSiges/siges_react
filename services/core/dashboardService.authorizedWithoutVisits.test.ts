const calls: Array<[string, unknown[]]> = [];
let rows: any[] = [];

jest.mock('./supabase', () => {
  const builder: any = {};
  for (const m of ['from', 'select', 'eq', 'in', 'gte', 'lte', 'order']) {
    builder[m] = (...args: unknown[]) => { calls.push([m, args]); return builder; };
  }
  builder.range = () => Promise.resolve({ data: rows, error: null });
  return { supabase: builder };
});
jest.mock('../users/usersService', () => ({ usersService: {} }));
jest.mock('../orders/visitsService', () => ({ visitsService: {} }));
jest.mock('./teamShiftsRecordsService', () => ({ teamShiftsRecordsService: {} }));

import { dashboardService } from './dashboardService';

beforeEach(() => { calls.length = 0; rows = []; });

it('busca OSs autorizadas do ano com os filtros e devolve no formato da view de visitas', async () => {
  rows = [{ id: 7, order_mask: 'OS-7', status_id: 3, unit_id: 2, unit_description: 'EBAP 13', requested_at: '2026-12-01 08:00:00', asset_tag_id: 4 }];

  const result = await dashboardService.getAuthorizedOrderRows({
    startDate: '2026-01-01 00:00:00',
    endDate: '2026-12-31 23:59:59',
    assetTagId: ['4'],
    contractId: '9',
  });

  expect(calls).toEqual(expect.arrayContaining([
    ['from', ['v_orders']],
    ['eq', ['status_id', 3]],
    ['gte', ['requested_at', '2026-01-01 00:00:00']],
    ['lte', ['requested_at', '2026-12-31 23:59:59']],
    ['in', ['asset_tag_id', ['4']]],
    ['eq', ['contract_id', '9']],
  ]));
  expect(result[0]).toMatchObject({
    o_id: 7, o_mask: 'OS-7', o_status_id: 3, o_unit_id: 2,
    o_unit_description: 'EBAP 13', o_requested_at: '2026-12-01 08:00:00', o_asset_tag_id: 4,
  });
});
