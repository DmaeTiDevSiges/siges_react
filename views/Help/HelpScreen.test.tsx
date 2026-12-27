import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HELP_GUIDES_FIXTURE as GUIDES } from '../../utils/helpGuides.fixture';

let mockNative = false;
jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mockNative } }));
let mockCanCreate = (_key: string) => false;
jest.mock('../../contexts/PermissionsContext', () => ({ usePermissions: () => ({ canCreate: (k: string) => mockCanCreate(k) }) }));
const mockRefetch = jest.fn();
let mockQuery: Record<string, unknown> = {};
jest.mock('../../hooks/useHelpGuides', () => ({ useHelpGuides: () => mockQuery }));
const mockOpen = jest.fn((_g: { id: string }) => Promise.resolve());
jest.mock('../../utils/openHelpGuide', () => ({ openHelpGuide: (g: { id: string }) => mockOpen(g) }));
let mockSaved: string[] = [];
const mockDownload = jest.fn();
jest.mock('../../services/help/helpGuideFiles', () => ({ listSavedGuides: async () => mockSaved, downloadMissingGuides: (g: unknown) => mockDownload(g) }));
const mockToastError = jest.fn();
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));
jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false }) }));

import { HelpScreen } from './HelpScreen';

const show = () => render(<QueryClientProvider client={new QueryClient()}><HelpScreen /></QueryClientProvider>);
const search = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
const guideButton = (name: RegExp) => screen.queryByRole('button', { name });

beforeEach(() => {
    jest.clearAllMocks();
    mockNative = false;
    mockSaved = [];
    mockCanCreate = () => false;
    mockQuery = { data: GUIDES, isPending: false, isError: false, refetch: mockRefetch };
    mockOpen.mockResolvedValue(undefined);
});

it('lista os manuais por assunto, sem os ocultos nem os restritos', () => {
    show();
    const visits = screen.getByRole('region', { name: 'Visitas' });
    expect(within(visits).getByRole('button', { name: /Iniciar e encerrar a visita/ })).toBeInTheDocument();
    expect(within(visits).queryByRole('button', { name: /Orçamentos/ })).toBeNull();
    expect(guideButton(/Em preparo/)).toBeNull();
    expect(guideButton(/Criar setor e posição/)).toBeNull();
});

it('a busca filtra; sem resultado, avisa e permite limpar', () => {
    show();
    search('orcamentos');
    expect(guideButton(/Orçamentos/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Visitas' })).toBeNull();
    search('xyz');
    expect(screen.getByText('Nenhum manual encontrado para “xyz”.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(screen.getByRole('region', { name: 'Visitas' })).toBeInTheDocument();
});

it('tocar abre o manual; enquanto abre, outro toque não repete', async () => {
    let finish = () => {};
    mockOpen.mockReturnValue(new Promise<void>(r => { finish = r; }));
    show();
    fireEvent.click(guideButton(/Orçamentos/)!);
    fireEvent.click(guideButton(/Da SS à OS/)!);
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({ id: '2' }));
    await act(async () => { finish(); });
});

it('erro ao carregar permite tentar de novo', () => {
    mockQuery = { data: undefined, isPending: false, isError: true, refetch: mockRefetch };
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(mockRefetch).toHaveBeenCalled();
});

it('sem nenhum manual cadastrado, avisa', () => {
    mockQuery = { ...mockQuery, data: [] };
    show();
    expect(screen.getByText('Nenhum manual cadastrado.')).toBeInTheDocument();
});

describe('cópia no celular', () => {
    it('no navegador não aparece', () => {
        show();
        expect(screen.queryByText(/sem internet/)).toBeNull();
    });

    it('mostra quantos já estão no aparelho e baixa o resto', async () => {
        mockNative = true;
        mockSaved = ['1.pdf'];
        mockDownload.mockImplementation(async () => { mockSaved = ['1.pdf', '2.pdf', '3.pdf']; return 0; });
        show();
        expect(await screen.findByText('1 de 3 manuais disponíveis sem internet')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Baixar todos' }));
        expect(await screen.findByText('3 de 3 manuais disponíveis sem internet')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Baixar todos' })).toBeNull();
    });

    it('avisa quando algum não baixou', async () => {
        mockNative = true;
        mockDownload.mockResolvedValue(2);
        show();
        fireEvent.click(await screen.findByRole('button', { name: 'Baixar todos' }));
        await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('2 manuais não foram baixados. Confira a internet e tente de novo.'));
    });
});
