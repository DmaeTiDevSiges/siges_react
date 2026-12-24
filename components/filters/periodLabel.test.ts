import { formatPeriodLabel } from './periodLabel';

it.each([
    ['2026-12-01', '2026-12-23', '01/12 a 23/12'],
    ['2026-12-23', '2026-12-23', '23/12'],
    ['2025-12-01', '2026-01-05', '01/12/25 a 05/01/26'],
    ['2025-03-01', '2025-03-31', '01/03/25 a 31/03/25'],
    ['', '2026-12-23', 'Escolher'],
])('%s a %s → %s', (start, end, label) => expect(formatPeriodLabel(start, end, 2026)).toBe(label));
