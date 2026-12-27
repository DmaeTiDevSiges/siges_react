import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

let mockCanCreate = (_key: string) => false;
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: (k: string) => mockCanCreate(k) }) }));
const mockOpen = jest.fn((_g: { id: string }) => Promise.resolve());
jest.mock('../../utils/openHelpGuide', () => ({ openHelpGuide: (g: { id: string }) => mockOpen(g) }));

import { HelpButton } from './HelpButton';

beforeEach(() => { mockCanCreate = () => false; mockOpen.mockClear(); });

it('abre o manual da tela', async () => {
    render(<HelpButton screen="service-request-create" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajuda: Da SS à OS' })); });
    expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'service-request-to-order' }));
});

it('não aparece em tela sem manual', () => {
    const { container } = render(<HelpButton screen="settings" />);
    expect(container).toBeEmptyDOMElement();
});

it('na Unidade, só para quem pode cadastrar setor e posição', () => {
    const { container, rerender } = render(<HelpButton screen="unit-details" />);
    expect(container).toBeEmptyDOMElement();
    mockCanCreate = key => key === 'units_assets_tags';
    rerender(<HelpButton screen="unit-details" />);
    expect(screen.getByRole('button', { name: 'Ajuda: Criar setor e posição' })).toBeInTheDocument();
});
