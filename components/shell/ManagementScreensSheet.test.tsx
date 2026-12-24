import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { getManagementItems } from './managementNav';
import { ManagementScreensSheet } from './ManagementScreensSheet';

const items = getManagementItems(() => true, true);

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

    it('cabeçalho compacto: sem a dica de arrastar, ainda com o botão de fechar', () => {
        const onClose = jest.fn();
        render(<ManagementScreensSheet isOpen onClose={onClose} items={items} activeId="orders" onSelect={jest.fn()} />);
        expect(screen.queryByText('Arraste para baixo')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('não mostra grupo vazio', () => {
        render(<ManagementScreensSheet isOpen onClose={jest.fn()} items={items.slice(0, 1)} activeId={null} onSelect={jest.fn()} />);
        expect(screen.getAllByRole('region').map(r => r.getAttribute('aria-label'))).toEqual(['Atendimento']);
    });
});
