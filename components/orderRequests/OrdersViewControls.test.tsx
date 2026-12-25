import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SortSelect } from './OrdersViewControls';

const trigger = () => screen.getByRole('button', { name: "Ordem das OS's: Mais urgentes" });

it('abre o menu com a ordem atual marcada e troca ao escolher', () => {
    const onChange = jest.fn();
    render(<SortSelect label="Ordem das OS's" value="urgent" onChange={onChange} />);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(trigger());
    expect(screen.getByRole('menuitemradio', { name: 'Mais urgentes' })).toBeChecked();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Mais antigas' }));
    expect(onChange).toHaveBeenCalledWith('oldest');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger()).toHaveFocus();
});

it('teclado: setas circulam e Esc fecha sem trocar; clicar fora também fecha', () => {
    const onChange = jest.fn();
    render(<SortSelect label="Ordem das OS's" value="urgent" onChange={onChange} />);
    fireEvent.click(trigger());
    expect(screen.getByRole('menuitemradio', { name: 'Mais urgentes' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    expect(screen.getByRole('menuitemradio', { name: 'Mais recentes' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(screen.getByRole('menuitemradio', { name: 'Mais urgentes' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(trigger());
    fireEvent(document.body, new Event('pointerdown', { bubbles: true }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
});
