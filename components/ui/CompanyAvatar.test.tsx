import React from 'react';
import { render, screen } from '@testing-library/react';
import { CompanyAvatar } from './CompanyAvatar';

it('a logo preenche o avatar inteiro, sem margem', () => {
    render(<CompanyAvatar src="https://exemplo/logo.png" name="Alfa Engenharia" />);
    const image = screen.getByRole('img', { name: 'Alfa Engenharia' });
    expect(image).toHaveClass('object-cover', 'w-full', 'h-full');
    expect(image.className).not.toMatch(/object-contain|\bp-\d/);
});
