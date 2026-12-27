import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { FilterSelect } from './FilterSelect';
import { TreeFilterSelect } from './TreeFilterSelect';

const options = Array.from({ length: 15 }, (_, i) => ({ value: String(i + 1), label: `Opção ${i + 1}` }));
const hover = (label: string) => fireEvent.pointerEnter(screen.getByText(`${label}:`).closest('.relative')!);
const leave = (label: string) => fireEvent.pointerLeave(screen.getByText(`${label}:`).closest('.relative')!);

describe('FilterSelect — opções selecionadas ao passar o mouse', () => {
    it('mostra os nomes selecionados e some ao sair', () => {
        const getOptions = jest.fn(() => options);
        render(<FilterSelect label="SISTEMA" value={['2', '3']} options={getOptions} onClick={jest.fn()} />);
        expect(getOptions).not.toHaveBeenCalled();
        hover('SISTEMA');
        expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Opção 2', 'Opção 3']);
        leave('SISTEMA');
        expect(screen.queryByRole('tooltip')).toBeNull();
    });

    it('resume o que passa do limite', () => {
        render(<FilterSelect label="SISTEMA" value={options.slice(1).map(o => o.value)} options={options} onClick={jest.fn()} />);
        hover('SISTEMA');
        expect(screen.getAllByRole('listitem')).toHaveLength(12);
        expect(screen.getByText('e mais 2')).toBeTruthy();
    });

    it('com todas as opções selecionadas não mostra balão', () => {
        render(<FilterSelect label="SISTEMA" value={options.map(o => o.value)} options={options} onClick={jest.fn()} />);
        hover('SISTEMA');
        expect(screen.queryByRole('tooltip')).toBeNull();
    });

    it('com uma opção só, selecionada, mostra o nome dela', () => {
        render(<FilterSelect label="CONTRATO" value={['7']} options={[{ value: '7', label: 'Contrato A' }]} onClick={jest.fn()} />);
        hover('CONTRATO');
        expect(screen.getByRole('tooltip')).toHaveTextContent('Contrato A');
    });

    it('valor em texto aparece inteiro; sem seleção ou "Todos" não há balão', () => {
        const { rerender } = render(<FilterSelect label="CONTRATO" value="Contrato de nome longo" onClick={jest.fn()} />);
        hover('CONTRATO');
        expect(screen.getByRole('tooltip').textContent).toBe('Contrato de nome longo');
        for (const value of ['Todos', [] as string[]]) {
            leave('CONTRATO');
            rerender(<FilterSelect label="CONTRATO" value={value} options={options} onClick={jest.fn()} />);
            hover('CONTRATO');
            expect(screen.queryByRole('tooltip')).toBeNull();
        }
    });

    it('funciona no filtro em árvore (equipes)', () => {
        render(<TreeFilterSelect label="EQUIPE" value={['1']} options={options} onChange={jest.fn()} onClear={jest.fn()} />);
        hover('EQUIPE');
        expect(screen.getByRole('listitem').textContent).toBe('Opção 1');
    });
});
