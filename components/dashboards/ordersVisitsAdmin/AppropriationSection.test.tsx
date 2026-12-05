import React from 'react';
import { render, screen } from '@testing-library/react';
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
