import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HELP_GUIDES_FIXTURE as GUIDES } from '../../../utils/helpGuides.fixture';

const mockData = { getHelpGuides: jest.fn(), createHelpGuide: jest.fn(), updateHelpGuide: jest.fn(), deleteHelpGuide: jest.fn(), getAllRoutes: jest.fn() };
let mockAllowed: string[] = [];
const mockToastError = jest.fn();
jest.mock('../../../services/dataService', () => ({ dataService: mockData }));
jest.mock('../../../services/media/r2Service', () => ({ getMaxUploadBytes: () => 25 * 1024 * 1024 }));
jest.mock('../../../utils/openHelpGuide', () => ({ openHelpGuide: jest.fn() }));
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: false }) }));
jest.mock('../../../contexts/PermissionsContext', () => ({
    usePermissions: () => ({ canView: () => mockAllowed.includes('view'), canCreate: () => mockAllowed.includes('create'), canEdit: () => mockAllowed.includes('edit'), canDelete: () => mockAllowed.includes('delete') }),
}));
jest.mock('sonner', () => ({ toast: { error: (m: string) => mockToastError(m), success: jest.fn() } }));

import { HelpGuidesList } from './HelpGuidesList';

const open = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><HelpGuidesList /></QueryClientProvider>,
);
const pdf = new File(['x'], 'Novo_manual.pdf', { type: 'application/pdf' });
const pick = (file: File) => fireEvent.change(screen.getByLabelText(/PDF/), { target: { files: [file] } });
const choose = (field: RegExp, option: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: field }));
    fireEvent.click(screen.getByRole('option', { name: option }));
};
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    mockAllowed = ['view', 'create', 'edit', 'delete'];
    mockData.getHelpGuides.mockResolvedValue(GUIDES);
    mockData.getAllRoutes.mockResolvedValue([{ id: '1', routeKey: 'units_assets_tags', description: 'Setores da unidade' }]);
    for (const k of ['createHelpGuide', 'updateHelpGuide', 'deleteHelpGuide'] as const) mockData[k].mockResolvedValue(undefined);
});

it('quem só vê não tem botões de alteração', async () => {
    mockAllowed = ['view'];
    open();
    expect(await screen.findByText('Orçamentos')).toBeInTheDocument();
    for (const name of ['Novo manual', /^Editar/, /^Excluir/]) expect(screen.queryByRole('button', { name })).toBeNull();
});

it('sem permissão de ver, avisa', () => {
    mockAllowed = [];
    open();
    expect(screen.getByText('Sem permissão para ver os manuais de uso.')).toBeInTheDocument();
});

it('mostra o que está oculto na Ajuda', async () => {
    open();
    const item = (await screen.findByText('Em preparo')).closest('li')!;
    expect(within(item).getByText(/Oculto/)).toBeInTheDocument();
});

it('novo: exige PDF, título e assunto', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Novo manual' }));
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha o arquivo PDF.');
    pick(new File(['x'], 'foto.png', { type: 'image/png' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Envie um arquivo PDF.');
    pick(pdf);
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Preencha título e assunto.');
    expect(mockData.createHelpGuide).not.toHaveBeenCalled();
});

it('novo: grava com o título sugerido pelo arquivo, a tela e quem vê', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Novo manual' }));
    pick(pdf);
    choose(/Assunto/, 'Visitas');
    choose(/Telas/, 'Ferramentas');
    await waitFor(() => expect(mockData.getAllRoutes).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('combobox', { name: /Quem vê/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Quem pode cadastrar em: Setores da unidade' }));
    save();
    await waitFor(() => expect(mockData.createHelpGuide).toHaveBeenCalledWith(
        { title: 'Novo manual', description: '', topic: 'Visitas', screens: ['tools'], permissionKey: 'units_assets_tags', isAvailable: true },
        pdf, expect.any(Function),
    ));
});

it('editar: sem escolher PDF, mantém o atual', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Orçamentos' }));
    fireEvent.change(screen.getByLabelText(/Título/), { target: { value: 'Orçamentos da OS' } });
    save();
    await waitFor(() => expect(mockData.updateHelpGuide).toHaveBeenCalledWith(GUIDES[1], expect.objectContaining({ title: 'Orçamentos da OS', permissionKey: null }), undefined, expect.any(Function)));
});

it('editar: com PDF novo, troca o arquivo', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Orçamentos' }));
    pick(pdf);
    save();
    await waitFor(() => expect(mockData.updateHelpGuide).toHaveBeenCalledWith(GUIDES[1], expect.objectContaining({ title: 'Orçamentos' }), pdf, expect.any(Function)));
});

it('erro ao gravar mantém o formulário aberto', async () => {
    mockData.updateHelpGuide.mockRejectedValue(new Error('Falhou'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Orçamentos' }));
    save();
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('Falhou'));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
});

it('excluir pede confirmação', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir Orçamentos' }));
    expect(mockData.deleteHelpGuide).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /excluir/i }));
    await waitFor(() => expect(mockData.deleteHelpGuide).toHaveBeenCalledWith(GUIDES[1]));
});
