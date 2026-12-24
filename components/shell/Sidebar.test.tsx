import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2 }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canSearch: () => true }) }));

import { Sidebar } from './Sidebar';

const renderBar = (isCollapsed = false) => {
    const onNavigate = jest.fn();
    const onToggleCollapse = jest.fn();
    const { container } = render(<Sidebar onNavigate={onNavigate} activeTab="units" isCollapsed={isCollapsed} onToggleCollapse={onToggleCollapse} />);
    return { bar: container.firstElementChild!, onNavigate, onToggleCollapse };
};

it('estilo Novo: na cor do topo, com o item atual em destaque', () => {
    mockV2 = true;
    const { bar, onNavigate } = renderBar();
    expect(bar).toHaveClass('bg-hero', 'text-on-hero');
    expect(screen.getByRole('button', { name: /Unidades/ })).toHaveClass('bg-white', 'text-hero');
    expect(screen.getByRole('button', { name: /Ativos/ })).not.toHaveClass('bg-white');
    fireEvent.click(screen.getByRole('button', { name: /Ativos/ }));
    expect(onNavigate).toHaveBeenCalledWith('assets');
});

it('estilo Novo recolhido: a seta expande o menu', () => {
    mockV2 = true;
    const { onToggleCollapse } = renderBar(true);
    fireEvent.click(screen.getByTitle('Expandir'));
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    expect(screen.getByTitle('Unidades')).toBeInTheDocument();
});

it('estilo Atual: continua claro', () => {
    mockV2 = false;
    const { bar } = renderBar();
    expect(bar).toHaveClass('bg-white');
    expect(bar).not.toHaveClass('bg-hero');
    expect(screen.getByRole('button', { name: /Unidades/ })).toHaveClass('bg-primary', 'text-white');
});

it.each([[true, false], [true, true], [false, false], [false, true]])('sem o logo do app (estilo novo: %s, recolhido: %s)', (v2, isCollapsed) => {
    mockV2 = v2;
    const { bar } = renderBar(isCollapsed);
    expect(bar.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: isCollapsed ? 'Expandir menu' : 'Recolher menu' })).toBeInTheDocument();
});
