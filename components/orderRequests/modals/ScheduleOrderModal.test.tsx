import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('../../../services/dataService', () => ({ dataService: { scheduleOrder: jest.fn() } }));

import { ScheduleOrderModal } from './ScheduleOrderModal';

const order = (extra: object) => ({ id: '1', orderMask: '10.1.2026', requestedAt: '2026-12-01T08:10:00', ...extra }) as never;
const field = () => screen.getByLabelText(/Data e Hora Agendada/) as HTMLInputElement;

describe('ScheduleOrderModal — data inicial do campo', () => {
    it('ao agendar, começa vazio (não com a data de abertura da OS)', () => {
        render(<ScheduleOrderModal isOpen onClose={() => undefined} order={order({ statusId: 3, statusAt: '2026-12-02T09:00:00' })} />);
        expect(field().value).toBe('');
    });

    it('ao reagendar, começa com a data que estava marcada', () => {
        render(<ScheduleOrderModal isOpen onClose={() => undefined} order={order({ statusId: 4, statusAt: '2026-12-29T08:00:00' })} />);
        expect(field().value).toBe('2026-12-29T08:00');
    });
});
