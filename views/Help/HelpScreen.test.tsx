import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

let mockCanCreate = (_key: string) => false;
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: (k: string) => mockCanCreate(k) }) }));
const mockOpen = jest.fn((_g: { id: string }) => Promise.resolve());
jest.mock('../../utils/openHelpGuide', () => ({ openHelpGuide: (g: { id: string }) => mockOpen(g) }));

import { HelpScreen } from './HelpScreen';

const search = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
const guideButton = (name: RegExp) => screen.queryByRole('button', { name });

beforeEach(() => { mockCanCreate = () => false; mockOpen.mockReset().mockResolvedValue(undefined); });

it('lista os manuais separados por assunto', () => {
    render(<HelpScreen />);
    const visits = screen.getByRole('region', { name: 'Visitas' });
    expect(within(visits).getByRole('button', { name: /Iniciar e encerrar a visita/ })).toBeInTheDocument();
    expect(within(visits).queryByRole('button', { name: /Orçamentos/ })).toBeNull();
});

it('setor e posição só para quem pode cadastrar', () => {
    const { unmount } = render(<HelpScreen />);
    expect(guideButton(/Criar setor e posição/)).toBeNull();
    unmount();
    mockCanCreate = key => key === 'units_assets_tags';
    render(<HelpScreen />);
    expect(guideButton(/Criar setor e posição/)).toBeInTheDocument();
});

it('a busca filtra e esconde os assuntos vazios', () => {
    render(<HelpScreen />);
    search('orcamentos');
    expect(guideButton(/Orçamentos/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Visitas' })).toBeNull();
});

it('sem resultado, avisa e permite limpar', () => {
    render(<HelpScreen />);
    search('xyz');
    expect(screen.getByText('Nenhum manual encontrado para “xyz”.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(screen.getByRole('region', { name: 'Visitas' })).toBeInTheDocument();
});

it('tocar abre o manual; enquanto abre, outro toque não repete', async () => {
    let finish = () => {};
    mockOpen.mockReturnValue(new Promise<void>(r => { finish = r; }));
    render(<HelpScreen />);
    fireEvent.click(guideButton(/Orçamentos/)!);
    fireEvent.click(guideButton(/Cronograma/)!);
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'budgets' }));
    await act(async () => { finish(); });
    fireEvent.click(guideButton(/Cronograma/)!);
    expect(mockOpen).toHaveBeenCalledTimes(2);
    await act(async () => { finish(); });
});
