import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { FilterSelectionContent } from './FilterSelectionContent';

const options = [
    { value: '1', label: 'Contrato A' },
    { value: '2', label: 'Contrato B' },
];

describe('FilterSelectionContent — confirmar com todas marcadas', () => {
    it('devolve [] por padrão ("nada = todos")', () => {
        const onConfirm = jest.fn();
        render(<FilterSelectionContent label="CONTRATO" options={options} initialValue={[]} onConfirm={onConfirm} />);
        fireEvent.click(screen.getByText('CONFIRMAR'));
        expect(onConfirm).toHaveBeenCalledWith([]);
    });

    it('com keepFullSelection devolve a lista completa de ids', () => {
        const onConfirm = jest.fn();
        render(<FilterSelectionContent label="CONTRATO" options={options} initialValue={[]} onConfirm={onConfirm} keepFullSelection />);
        fireEvent.click(screen.getByText('CONFIRMAR'));
        expect(onConfirm).toHaveBeenCalledWith(['1', '2']);
    });

    it('com keepFullSelection, desmarcar tudo continua devolvendo [] (validação do dashboard barra)', () => {
        const onConfirm = jest.fn();
        render(<FilterSelectionContent label="CONTRATO" options={options} initialValue={[]} onConfirm={onConfirm} keepFullSelection />);
        fireEvent.click(screen.getByLabelText(/Selecionar ou desmarcar todas/i));
        fireEvent.click(screen.getByText('CONFIRMAR'));
        expect(onConfirm).toHaveBeenCalledWith([]);
    });
});

describe('FilterSelectionContent — grupos', () => {
    it('mostra um cabeçalho por grupo e some com o grupo sem resultado na busca', () => {
        render(<FilterSelectionContent label="CONTRATO" onConfirm={jest.fn()} initialValue={[]} options={[
            { value: '1', label: 'Obras', group: 'Bonella' },
            { value: '2', label: 'Aluguel', group: 'Stark' },
            { value: '3', label: 'Zeladoria', group: 'Stark' },
        ]} />);
        expect(screen.getAllByText('Stark')).toHaveLength(1);
        fireEvent.change(screen.getByLabelText('Pesquisar CONTRATO'), { target: { value: 'zela' } });
        expect(screen.getByText('Stark')).toBeTruthy();
        expect(screen.queryByText('Bonella')).toBeNull();
    });
});

describe('FilterSelectionContent — avatar da empresa', () => {
    it('mostra a logo à esquerda do nome da empresa no cabeçalho, e não nos contratos; "Sem empresa" fica sem logo', () => {
        const { container } = render(<FilterSelectionContent label="CONTRATO" onConfirm={jest.fn()} initialValue={[]} options={[
            { value: '1', label: 'Contrato A', group: 'Bonella', avatar: { name: 'Bonella' } },
            { value: '2', label: 'Contrato B', group: 'Bonella', avatar: { src: 'https://x/logo.png', name: 'Bonella' } },
            { value: '3', label: 'Contrato C', group: 'Sem empresa', avatar: { name: 'Contrato C' } },
        ]} />);
        const header = screen.getByText('Bonella').parentElement!;
        expect(header.firstElementChild!.querySelector('img')).toBeTruthy();
        expect(container.querySelectorAll('img')).toHaveLength(1);
        expect(screen.getByText('Contrato B').closest('label')!.querySelector('img')).toBeNull();
        expect(screen.getByText('Sem empresa').parentElement!.children).toHaveLength(1);
    });
});
