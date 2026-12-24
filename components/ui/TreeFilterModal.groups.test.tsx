import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { TreeFilterModal, type TreeFilterOption } from './TreeFilterModal';

const options: TreeFilterOption[] = [
    { value: 'company:1', label: 'DMAE', isGroup: true },
    { value: '10', label: 'Equipe 10', parentId: 'company:1' },
    { value: '11', label: 'Equipe 11', parentId: 'company:1' },
    { value: 'company:5', label: 'Prestadora', isGroup: true },
    { value: '50', label: 'Equipe 50', parentId: 'company:5' }
];

const checkboxOf = (label: string) => screen.getByText(label).closest('label')!.querySelector('input') as HTMLInputElement;

const renderModal = (value: string[], onConfirm = jest.fn()) => {
    render(<TreeFilterModal isOpen onClose={jest.fn()} label="EQ.RESPONSAVEL" options={options} value={value} onConfirm={onConfirm} />);
    return onConfirm;
};

const confirm = () => {
    jest.useFakeTimers();
    fireEvent.click(screen.getByText('CONFIRMAR'));
    act(() => { jest.advanceTimersByTime(500); });
    jest.useRealTimers();
};

describe('TreeFilterModal — nós de grupo (empresa)', () => {
    it('marcar a empresa seleciona as equipes dela e o grupo não sai no valor', () => {
        const onConfirm = renderModal(['50']);
        expect(checkboxOf('Prestadora').checked).toBe(true);
        expect(checkboxOf('DMAE').checked).toBe(false);
        fireEvent.click(checkboxOf('DMAE'));
        expect(checkboxOf('Equipe 10').checked).toBe(true);
        expect(checkboxOf('Equipe 11').checked).toBe(true);
        confirm();
        expect(onConfirm).toHaveBeenCalledWith([]);
    });

    it('desmarcar uma equipe desmarca a empresa', () => {
        const onConfirm = renderModal(['10', '11']);
        expect(checkboxOf('DMAE').checked).toBe(true);
        fireEvent.click(checkboxOf('Equipe 11'));
        expect(checkboxOf('DMAE').checked).toBe(false);
        confirm();
        expect(onConfirm).toHaveBeenCalledWith(['10']);
    });
});
