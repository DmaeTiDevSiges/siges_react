import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

let mockIsV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockIsV2 }) }));

import { MonthStepper } from './MonthStepper';

const onChange = jest.fn();
const setup = (props = {}) => render(<MonthStepper month="2026-10" onChange={onChange} {...props}>10/2026</MonthStepper>);
const button = (name: string) => screen.getByRole('button', { name });
const open = () => fireEvent.click(button('10/2026'));

beforeEach(() => { onChange.mockClear(); mockIsV2 = true; });

it.each([true, false])('toque no mês lista os 12 meses e escolhe (estilo Novo: %s)', isV2 => {
    mockIsV2 = isV2;
    setup();
    open();
    expect(button('Outubro de 2026')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Outubro de 2026')).toHaveFocus();
    fireEvent.click(button('Março de 2026'));
    expect(onChange).toHaveBeenCalledWith('2026-03');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button('10/2026')).toHaveFocus();
});

it('escolhe mês de outro ano, e as setas de fora andam um mês', () => {
    setup();
    open();
    fireEvent.click(button('Ano anterior'));
    fireEvent.click(button('Dezembro de 2025'));
    expect(onChange).toHaveBeenLastCalledWith('2025-12');
    fireEvent.click(button('Próximo mês'));
    expect(onChange).toHaveBeenLastCalledWith('2026-11');
});

it('não passa do último mês permitido', () => {
    setup({ max: '2026-10' });
    expect(button('Próximo mês')).toBeDisabled();
    open();
    expect(button('Novembro de 2026')).toBeDisabled();
    expect(button('Próximo ano')).toBeDisabled();
});

it('Esc e toque fora fecham sem trocar', () => {
    setup();
    open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    open();
    fireEvent(document.body, new Event('pointerdown', { bubbles: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
});
