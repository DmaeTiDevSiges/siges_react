import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { getManagementItems } from './managementNav';
import { ManagementShortcuts, getShortcutSlots } from './ManagementShortcuts';
import { ManagementScreensSheet } from './ManagementScreensSheet';

const items = getManagementItems(() => true, true);

it('largura → quantidade de lugares', () => {
    // Abaixo de 352 px os nomes de 5 atalhos se sobrepõem.
    expect([320, 351, 352, 412, 639, 880].map(getShortcutSlots)).toEqual([4, 4, 5, 5, 5, 10]);
});

describe('ManagementShortcuts', () => {
    it('mostra 4 atalhos e "Mais", e marca a tela atual', () => {
        render(<ManagementShortcuts items={items} activeId="visits" onSelect={jest.fn()} onOpenMore={jest.fn()} />);
        expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label')))
            .toEqual(["OS's", 'Visitas', 'Programação', 'Orçamentos', 'Mais telas de Gestão']);
        expect(screen.getByRole('button', { name: 'Visitas' })).toHaveAttribute('aria-current', 'page');
        expect(screen.getByRole('button', { name: "OS's" })).not.toHaveAttribute('aria-current');
    });

    it('sem tela ativa, nenhum atalho fica marcado', () => {
        const { container } = render(<ManagementShortcuts items={items} activeId={null} onSelect={jest.fn()} onOpenMore={jest.fn()} />);
        expect(screen.getAllByRole('button')).toHaveLength(5);
        expect(container.querySelector('[aria-current]')).toBeNull();
    });

    it('sem telas permitidas não mostra nada', () => {
        const { container } = render(<ManagementShortcuts items={[]} activeId={null} onSelect={jest.fn()} onOpenMore={jest.fn()} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('tocar abre a tela; "Mais" abre a folha', () => {
        const onSelect = jest.fn();
        const onOpenMore = jest.fn();
        render(<ManagementShortcuts items={items} activeId="orders" onSelect={onSelect} onOpenMore={onOpenMore} />);
        fireEvent.click(screen.getByRole('button', { name: 'Orçamentos' }));
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'budgets' }));
        fireEvent.click(screen.getByRole('button', { name: 'Mais telas de Gestão' }));
        expect(onOpenMore).toHaveBeenCalledTimes(1);
        expect(onSelect).toHaveBeenCalledTimes(1);
    });
});

describe('ManagementScreensSheet', () => {
    it('separa as 13 telas em 3 grupos; tocar fecha antes de abrir a tela', () => {
        const calls: string[] = [];
        render(<ManagementScreensSheet isOpen onClose={() => calls.push('close')} items={items} activeId="orders"
            onSelect={i => calls.push(i.id)} />);
        expect(screen.getByRole('dialog', { name: 'Telas de Gestão' })).toBeInTheDocument();
        const groups = ['Atendimento', 'Recursos', 'Contratos'].map(name => screen.getByRole('region', { name }));
        expect(groups.map(g => within(g).getAllByRole('button').length)).toEqual([6, 4, 3]);
        expect(screen.getByRole('button', { name: "OS's" })).toHaveAttribute('aria-current', 'page');
        fireEvent.click(screen.getByRole('button', { name: 'Avaliações' }));
        expect(calls).toEqual(['close', 'evaluations']);
    });

    it('não mostra grupo vazio', () => {
        render(<ManagementScreensSheet isOpen onClose={jest.fn()} items={items.slice(0, 1)} activeId={null} onSelect={jest.fn()} />);
        expect(screen.getAllByRole('region').map(r => r.getAttribute('aria-label'))).toEqual(['Atendimento']);
    });
});
