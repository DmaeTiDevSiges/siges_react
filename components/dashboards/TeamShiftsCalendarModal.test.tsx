import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { TeamShiftsCalendarModal } from './TeamShiftsCalendarModal';

const mockBack = jest.fn();
jest.mock('../../hooks/useBackToClose', () => ({ useBackToClose: (...a: unknown[]) => mockBack(...a) }));
jest.mock('../reports/TeamShiftsCalendarPDFButton', () => ({ TeamShiftsCalendarPDFButton: () => null }));

const team = { teamId: '1', teamName: 'Equipe A', normalShifts: 0, extraShifts: 0, visits: [] } as any;
const open = (highlightDate?: string, onClose = () => {}) => render(
    <TeamShiftsCalendarModal
        monthRef="2026-11-01" teams={[team]} entries={[]} normalShiftHours="11" extraShiftHours="11"
        isMonthLocked={false} canSaveCalendar canCloseMonth={false} highlightDate={highlightDate}
        onClose={onClose} onRequestCloseMonth={() => {}} onHoursChange={() => {}}
        onCopyCompetence={async () => []} onSave={async () => {}}
    />
);
const highlighted = () => document.querySelectorAll('[aria-current="date"], [data-highlighted="true"]');
const scrollIntoView = jest.fn();

beforeEach(() => { scrollIntoView.mockReset(); Element.prototype.scrollIntoView = scrollIntoView; });

describe('TeamShiftsCalendarModal — dia destacado', () => {
    it('abre na semana do dia destacado', () => {
        open('2026-11-18');
        expect(screen.getByText('Semana 4 de 6')).toBeTruthy();
        const headers = document.querySelectorAll('th[aria-current="date"]');
        expect(headers).toHaveLength(1);
        expect(headers[0].textContent).toContain('18/11');
        const cell = screen.getByRole('button', { name: /Equipe A, Qua 2026-11-18: TN/ }).closest('td');
        expect(cell?.getAttribute('data-highlighted')).toBe('true');
    });

    it('o destaque fica só naquele dia', () => {
        open('2026-11-18');
        fireEvent.click(screen.getByRole('button', { name: 'Próxima semana' }));
        expect(highlighted()).toHaveLength(0);
    });

    it('sem highlightDate abre na semana 1', () => {
        open();
        expect(screen.getByText('Semana 1 de 6')).toBeTruthy();
        expect(highlighted()).toHaveLength(0);
    });

    it('reserva a largura da coluna fixa antes de rolar', () => {
        const width = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(192);
        let padding = '';
        scrollIntoView.mockImplementation(function (this: Element) {
            padding = this.closest<HTMLElement>('.overflow-auto')!.style.scrollPaddingLeft;
        });
        open('2026-11-18');
        expect(padding).toBe('192px');
        width.mockRestore();
    });

    it('o voltar do Android fecha o calendário', () => {
        const onClose = jest.fn();
        open(undefined, onClose);
        const [active, close] = mockBack.mock.calls.at(-1)!;
        expect(active).toBe(true);
        close();
        expect(onClose).toHaveBeenCalled();
    });

    it('rola até a coluna do dia', () => {
        open('2026-11-18');
        expect(scrollIntoView).toHaveBeenCalledWith({ inline: 'center', block: 'nearest' });
    });
});
