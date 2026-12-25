import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

let mockIsV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockIsV2 }) }));

import { LayoutToggle } from '../orderRequests/OrdersViewControls';
import { SearchModeToggle } from './SearchModeToggle';

it('estilo Novo: tem o mesmo desenho do botão de lista e avisa quando está em período', () => {
    mockIsV2 = true;
    const onToggle = jest.fn();
    const { rerender } = render(<><LayoutToggle isList={false} onToggle={jest.fn()} /><SearchModeToggle mode="online" onToggle={onToggle} /></>);
    const [layout, mode] = screen.getAllByRole('button');
    expect(mode.className).toBe(layout.className);
    expect(mode.firstElementChild!.className).toBe(layout.firstElementChild!.className);
    expect(mode).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(mode);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<SearchModeToggle mode="period" onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: /Pesquisa por período/ })).toHaveAttribute('aria-pressed', 'true');
});

it('estilo Atual: continua com o botão quadrado', () => {
    mockIsV2 = false;
    render(<SearchModeToggle mode="online" onToggle={jest.fn()} />);
    expect(screen.getByRole('button')).toHaveClass('rounded-xl');
});
