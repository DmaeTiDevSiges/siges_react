import React from 'react';
import { render, screen } from '@testing-library/react';
import { UtilizationMismatchAlert } from './UtilizationMismatchAlert';

describe('UtilizationMismatchAlert', () => {
    it('explica a diferença de km e de valor e orienta estornar e apurar de novo', () => {
        render(<UtilizationMismatchAlert listedKm={47} apportionedKm={24} perKm={500} />);
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent('47 km');
        expect(alert).toHaveTextContent('24 km');
        expect(alert).toHaveTextContent('23 km a mais');
        expect(alert).toHaveTextContent('23.500,00');
        expect(alert).toHaveTextContent('12.000,00');
        expect(alert).toHaveTextContent(/estorn/i);
    });

    it('com menos km listados que o apurado diz "a menos"', () => {
        render(<UtilizationMismatchAlert listedKm={10} apportionedKm={24} perKm={100} />);
        expect(screen.getByRole('alert')).toHaveTextContent('14 km a menos');
    });
});
