import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { AppropriationTable } from './AppropriationSection';

it('mostra o código e o A/D com quatro casas', () => {
    render(<AppropriationTable items={[{ code: '123456', description: 'Rolamento 6310', unit: 'pc', value_unit: 55.9, discount: 1.2423, amount: 2, value_total: 138.89 }]} />);
    expect(screen.getByText('123456')).toBeInTheDocument();
    expect(screen.getByText('1,2423')).toBeInTheDocument();
});

it('sem ajuste mostra 1,0000', () => {
    render(<AppropriationTable items={[{ code: 'A', description: 'B' }]} />);
    expect(screen.getByText('1,0000')).toBeInTheDocument();
});

it('ao clicar no item expande o detalhamento por visita', () => {
    const item = {
        code: '1.1.2.3', description: 'AUXILIAR MECANICA - H', unit: 'H', value_unit: 47.49, discount: 1, amount: 3, value_total: 142.47,
        details: [
            { ov_id: 10, amount: 1, value_total: 47.49 },
            { ov_id: 10, amount: 1, value_total: 47.49 },
            { ov_id: 11, amount: 1, value_total: 47.49 },
        ],
    };
    const visitsById = {
        '10': { ovMask: 'V-0010', orderMask: 'OS-1', unitDescription: 'EBAP 09', ovStartedAt: '2026-12-05T08:00:00' },
        '11': { ovMask: 'V-0011', orderMask: 'OS-2', unitDescription: 'EBAP 10', ovStartedAt: '2026-12-10T08:00:00' },
    };
    render(<AppropriationTable items={[item]} visitsById={visitsById} />);
    expect(screen.queryByText('V-0010')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('AUXILIAR MECANICA - H'));
    expect(screen.getByText('V-0010')).toBeInTheDocument();
    expect(screen.getByText('V-0011')).toBeInTheDocument();
    expect(screen.getByText('2,00')).toBeInTheDocument(); // duas linhas da visita 10 somadas
    expect(screen.getAllByText('H').length).toBeGreaterThan(2); // unidade ao lado da Qtd

    fireEvent.click(screen.getByText('AUXILIAR MECANICA - H'));
    expect(screen.queryByText('V-0010')).not.toBeInTheDocument();
});

it('ao clicar na visita do detalhamento chama onVisitClick com o id', () => {
    const onVisitClick = jest.fn();
    const item = { code: 'X', description: 'ITEM X', unit: 'H', amount: 1, value_total: 10, details: [{ ov_id: 42, amount: 1, value_total: 10 }] };
    render(<AppropriationTable items={[item]} visitsById={{ '42': { ovMask: 'V-42', orderMask: '', unitDescription: '', ovStartedAt: null } }} onVisitClick={onVisitClick} />);
    fireEvent.click(screen.getByText('ITEM X'));
    fireEvent.click(screen.getByText('V-42'));
    expect(onVisitClick).toHaveBeenCalledWith('42');
    expect(screen.getByText('V-42')).toBeInTheDocument(); // o clique não fecha o item
});
