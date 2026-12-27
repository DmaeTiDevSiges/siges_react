import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { HELP_GUIDES_FIXTURE as GUIDES, helpGuide } from '../../utils/helpGuides.fixture';

let mockCanCreate = (_key: string) => false;
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: (k: string) => mockCanCreate(k) }) }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false }) }));
let mockGuides = GUIDES;
jest.mock('../../hooks/useHelpGuides', () => ({ useHelpGuides: () => ({ data: mockGuides }) }));
const mockOpen = jest.fn((_g: { id: string }) => Promise.resolve());
jest.mock('../../hooks/useOpenHelpGuide', () => ({ useOpenHelpGuide: () => ({ open: mockOpen, openingId: null }) }));

import { HelpButton } from './HelpButton';

beforeEach(() => { mockCanCreate = () => false; mockGuides = GUIDES; mockOpen.mockClear(); });

it('abre o manual da tela', async () => {
    render(<HelpButton screen="service-request-create" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajuda: Da SS à OS' })); });
    expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
});

it('não aparece em tela sem manual nem sem permissão', () => {
    const { container, rerender } = render(<HelpButton screen="settings" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<HelpButton screen="unit-details" />);
    expect(container).toBeEmptyDOMElement();
    mockCanCreate = key => key === 'units_assets_tags';
    rerender(<HelpButton screen="unit-details" />);
    expect(screen.getByRole('button', { name: 'Ajuda: Criar setor e posição' })).toBeInTheDocument();
});

it('com mais de um manual na tela, deixa escolher', async () => {
    mockGuides = [...GUIDES, helpGuide({ id: '8', title: 'Meu Painel', screens: ['dashboard'] })];
    render(<HelpButton screen="dashboard" />);
    fireEvent.click(screen.getByRole('button', { name: 'Ajuda desta tela' }));
    expect(mockOpen).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Meu Painel/ })); });
    expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({ id: '8' }));
    expect(screen.queryByRole('dialog')).toBeNull();
});
