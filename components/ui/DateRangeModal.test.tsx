import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { DateRangeModal } from './DateRangeModal';

const range = { start: '2026-11-01', end: '2026-11-30' };
const setup = (over: Partial<React.ComponentProps<typeof DateRangeModal>> = {}) => {
    const actions = { onClose: jest.fn(), onChange: jest.fn(), onApply: jest.fn() };
    render(<DateRangeModal isOpen value={range} {...actions} {...over} />);
    return actions;
};

it('mostra atalhos, campos, calendário e o botão de aplicar', () => {
    const { onApply, onChange } = setup();
    expect(screen.getByRole('dialog', { name: 'INFORMAR PERÍODO' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Atalhos de período' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Início/ })).toHaveTextContent('01/11/2026');
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(onChange).toHaveBeenCalledWith({ start: '2026-11-05', end: '2026-11-30' });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar Período' }));
    expect(onApply).toHaveBeenCalledTimes(1);
});

it('botão de aplicar fica preso ao rodapé, com o texto da tela', () => {
    setup({ applyLabel: 'Aplicar Período de Solicitação' });
    expect(screen.getByRole('button', { name: 'Aplicar Período de Solicitação' }).parentElement).toHaveClass('sticky', 'bottom-0');
});

it('fechado não aparece', () => {
    setup({ isOpen: false, value: null });
    expect(screen.queryByRole('dialog')).toBeNull();
});
