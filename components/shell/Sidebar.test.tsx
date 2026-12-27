import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2 }) }));
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canView: () => true, canSearch: () => true }) }));

jest.mock('../../utils/appUpdate', () => ({ ...jest.requireActual('../../utils/appUpdate'), CURRENT_VERSION: '2.0.7' }));

import { Sidebar } from './Sidebar';
import { onOpenUpdatePrompt, setAvailableUpdate } from '../../utils/appUpdate';

afterEach(() => act(() => setAvailableUpdate(null)));

const renderBar = (isCollapsed = false) => {
    const onNavigate = jest.fn();
    const onToggleCollapse = jest.fn();
    const { container } = render(<Sidebar onManagementSelect={jest.fn()} onNavigate={onNavigate} activeTab="units" isCollapsed={isCollapsed} onToggleCollapse={onToggleCollapse} />);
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

it.each([[true, false], [true, true], [false, false], [false, true]])('logo e versão só no rodapé (estilo novo: %s, recolhido: %s)', (v2, isCollapsed) => {
    mockV2 = v2;
    const { bar } = renderBar(isCollapsed);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByAltText('SIGES')).toBeInTheDocument();
    expect(footer).toHaveTextContent('2.0.7');
    expect(screen.queryByRole('button', { name: /Nova versão/ })).not.toBeInTheDocument();
    expect(bar.querySelectorAll('img[src="/siges_logo.png"]')).toHaveLength(1);
    expect(screen.getByRole('button', { name: isCollapsed ? 'Expandir menu' : 'Recolher menu' })).toBeInTheDocument();
});

it.each([false, true])('versão nova: o aviso aparece no rodapé e abre a janela de atualização (recolhido: %s)', (isCollapsed) => {
    mockV2 = true;
    const open = jest.fn();
    const unsubscribe = onOpenUpdatePrompt(open);
    renderBar(isCollapsed);
    act(() => setAvailableUpdate('2.0.8'));
    fireEvent.click(screen.getByRole('button', { name: 'Nova versão disponível: 2.0.8. Atualizar' }));
    expect(open).toHaveBeenCalledTimes(1);
    act(() => setAvailableUpdate(null));
    expect(screen.queryByRole('button', { name: /Nova versão/ })).not.toBeInTheDocument();
    unsubscribe();
});
