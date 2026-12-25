import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true }) }));

import { TreeFilterModal } from './TreeFilterModal';

const options = [
    { value: '1', label: 'Equipe Marcos' },
    { value: '10', label: 'Equipe Ederson', parentId: '1' },
    { value: '11', label: 'Equipe Felipe', parentId: '1' },
];
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

it('estilo Novo: seleção parcial aparece na equipe de cima e no "Selecionar todas", com a contagem', () => {
    render(<TreeFilterModal isOpen onClose={jest.fn()} label="Equipe" options={options} value={['10']} onConfirm={jest.fn()} />);
    const all = box('Selecionar ou desmarcar todas as opções');
    const parent = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1];
    expect(screen.getByText('1 de 3')).toBeInTheDocument();
    expect([all.indeterminate, parent.indeterminate, parent.checked]).toEqual([true, true, false]);
    fireEvent.click(all);
    expect(screen.getByText('3 de 3')).toBeInTheDocument();
    expect([all.checked, parent.indeterminate, parent.checked]).toEqual([true, false, true]);
});

it('estilo Novo: recolher esconde as equipes de baixo sem mexer na seleção', () => {
    render(<TreeFilterModal isOpen onClose={jest.fn()} label="Equipe" options={options} value={['10']} onConfirm={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher Equipe Marcos' }));
    expect(screen.queryByText('Equipe Ederson')).toBeNull();
    expect(screen.getByText('1 de 3')).toBeInTheDocument();
});
