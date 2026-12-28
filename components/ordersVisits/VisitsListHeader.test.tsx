import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { VisitsListHeader } from './VisitsListHeader';

const setup = (over: Partial<React.ComponentProps<typeof VisitsListHeader>> = {}) => {
    const actions = { onSearchChange: jest.fn(), onToggleSort: jest.fn(), onClearAging: jest.fn(), onPdf: jest.fn() };
    const { onPdf, ...props } = actions;
    render(<VisitsListHeader count={2} totals={{ services: 75, materials: 25, vehicles: 0 }} search="" sortOrder="desc" exportActions={<button onClick={onPdf}>PDF</button>} {...props} {...over} />);
    return actions;
};
const menuButton = () => screen.getByRole('button', { name: 'Exportar lista' });

it('quantidade, total e composição', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Visitas (2)' })).toBeInTheDocument();
    expect(screen.getByText(/100,00/)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Composição do total' })).getAllByRole('listitem').map(li => li.textContent))
        .toEqual(['Serviços 75%', 'Materiais 25%', 'Transp.Transportes 0%']);
});

it('total zerado: tudo em 0%', () => {
    setup({ totals: { services: 0, materials: 0, vehicles: 0 } });
    expect(screen.getAllByText('0%')).toHaveLength(3);
});

it('a ordem atual está no nome do botão', () => {
    const { onToggleSort } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Ordem por data de início: mais recentes primeiro' }));
    expect(onToggleSort).toHaveBeenCalledTimes(1);
});

it('menu de exportação: abre, exporta e fecha; Esc e toque fora também fecham', () => {
    const { onPdf } = setup();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByText('PDF'));
    expect(onPdf).toHaveBeenCalledTimes(1);
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton());
    fireEvent.pointerDown(document.body);
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
});

it('filtro de tempo parado sai pelo ✕', () => {
    const { onClearAging } = setup({ agingLabel: '+30 dias' });
    fireEvent.click(screen.getByRole('button', { name: 'Remover filtro de tempo parado' }));
    expect(onClearAging).toHaveBeenCalledTimes(1);
});

it('alternar visão: sem a função (celular) o botão não existe; o nome diz para onde leva', () => {
    setup();
    expect(screen.queryByRole('button', { name: /^Ver em/ })).toBeNull();
    const onToggleLayout = jest.fn();
    setup({ onToggleLayout });
    fireEvent.click(screen.getByRole('button', { name: 'Ver em lista' }));
    expect(onToggleLayout).toHaveBeenCalledTimes(1);
    setup({ onToggleLayout, isList: true });
    expect(screen.getByRole('button', { name: 'Ver em cartões' })).toBeInTheDocument();
});
