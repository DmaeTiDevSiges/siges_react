import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData = { generateMarketingDraft: jest.fn(), saveMarketingPost: jest.fn(), getCompanyById: jest.fn() };
const mockToast = { success: jest.fn(), error: jest.fn() };
const mockCompose = jest.fn();
const mockShare = jest.fn();
const mockCopy = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockData as Record<string, jest.Mock>)[name](...a) }),
}));
jest.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a) } }));
jest.mock('../../utils/marketingImage', () => ({ composeMarketingImage: (...a: unknown[]) => mockCompose(...a) }));
jest.mock('../../utils/FileUtils', () => ({ FileUtils: { shareImage: (...a: unknown[]) => mockShare(...a) } }));
jest.mock('../../utils/clipboard', () => ({ copyText: (...a: unknown[]) => mockCopy(...a) }));

import { MarketingPostEditor } from './MarketingPostEditor';
import type { OrderVisitAssetView } from '../../types';

const ASSET = {
    id: '9', oCompanyId: '4', clientName: 'DMAE', beforeComments: 'Travada no DMAE', afterComments: 'Operando', activitiesDescription: 'Troca',
    initialPhotoUrls: ['a1.jpg', 'a2.jpg'], finalPhotoUrls: ['d1.jpg'],
} as unknown as OrderVisitAssetView;

const onClose = jest.fn();
const open = (asset = ASSET) => render(
    <QueryClientProvider client={new QueryClient()}><MarketingPostEditor asset={asset} onClose={onClose} /></QueryClientProvider>,
);
const body = () => screen.getByLabelText('Texto do post') as HTMLTextAreaElement;
const write = (value: string) => fireEvent.change(body(), { target: { value } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const check = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));
const checkAll = () => [/cliente autorizou/i, /equipe autorizou/i, /EPI/, /nada sensível/i].forEach(check);
const copyButton = () => screen.getByRole('button', { name: /copiar texto/i }) as HTMLButtonElement;
const imageButton = () => screen.getByRole('button', { name: /baixar ou compartilhar/i }) as HTMLButtonElement;

beforeEach(() => {
    jest.clearAllMocks();
    mockData.generateMarketingDraft.mockResolvedValue({ body: 'Texto da IA', questions: ['Qual foi o prazo?'] });
    mockData.saveMarketingPost.mockImplementation(async (input: object, id?: string) => ({ ...input, id: id ?? '3' }));
    mockData.getCompanyById.mockResolvedValue({ name: 'Executora', logoName: 'logo.png', logoUrl: 'logo.png' });
    mockCompose.mockResolvedValue('data:image/jpeg;base64,x');
    mockCopy.mockResolvedValue(true);
});

it('gera o texto sem enviar o nome do cliente e mostra as perguntas', async () => {
    open();
    click(/gerar texto/i);
    await waitFor(() => expect(body().value).toBe('Texto da IA'));
    expect(screen.getByText('Qual foi o prazo?')).toBeTruthy();
    expect(JSON.stringify(mockData.generateMarketingDraft.mock.calls[0][0])).not.toContain('DMAE');
});

it('IA fora do ar: mantém o digitado e deixa escrever à mão', async () => {
    mockData.generateMarketingDraft.mockRejectedValue(new Error('Não foi possível gerar o texto.'));
    open();
    fireEvent.change(screen.getByLabelText(/resultado/i), { target: { value: 'Vazão normal' } });
    click(/gerar texto/i);
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('Não foi possível gerar o texto.'));
    expect((screen.getByLabelText(/resultado/i) as HTMLInputElement).value).toBe('Vazão normal');
    write('Escrito à mão');
    expect(body().value).toBe('Escrito à mão');
});

it('gerar por cima de um texto pede confirmação', async () => {
    open();
    write('Meu texto');
    click(/gerar texto/i);
    expect(mockData.generateMarketingDraft).not.toHaveBeenCalled();
    click('Substituir');
    await waitFor(() => expect(body().value).toBe('Texto da IA'));
});

it('só libera depois da conferência completa', async () => {
    open();
    write('Texto pronto');
    expect(copyButton().disabled).toBe(true);
    expect(imageButton().disabled).toBe(true);
    expect(screen.getByText('Confirme que o cliente autorizou a divulgação.')).toBeTruthy();
    checkAll();
    expect(copyButton().disabled).toBe(false);
    fireEvent.click(copyButton());
    await waitFor(() => expect(mockCopy).toHaveBeenCalledWith('Texto pronto'));
    fireEvent.click(imageButton());
    await waitFor(() => expect(mockShare).toHaveBeenCalledWith('data:image/jpeg;base64,x', expect.stringMatching(/\.jpg$/), 'Texto pronto'));
    expect(mockCompose).toHaveBeenCalledWith({ channel: 'linkedin', beforeUrl: 'a1.jpg', afterUrl: 'd1.jpg', logoUrl: 'logo.png', companyName: 'Executora' });
});

it('nome do cliente digitado depois da conferência bloqueia de novo; autorizar a citação libera', () => {
    open();
    write('Texto pronto');
    checkAll();
    write('Serviço para o Dmae');
    expect(copyButton().disabled).toBe(true);
    expect(screen.getByText('Retire do texto: Dmae.')).toBeTruthy();
    check(/citar o nome do cliente/i);
    expect(copyButton().disabled).toBe(false);
});

it('marca de dado removido não sai no post', () => {
    open();
    checkAll();
    write('Serviço em [removido]');
    expect(copyButton().disabled).toBe(true);
});

it('trocar a foto desfaz a conferência das fotos', () => {
    open();
    write('Texto pronto');
    checkAll();
    click('Foto de antes 2');
    expect((screen.getByRole('checkbox', { name: /EPI/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: /nada sensível/i }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: /cliente autorizou/i }) as HTMLInputElement).checked).toBe(true);
    expect(copyButton().disabled).toBe(true);
});

it('relatório sem foto de depois explica e não libera', () => {
    open({ ...ASSET, finalPhotoUrls: [] } as OrderVisitAssetView);
    expect(screen.getByText('Este relatório não tem foto de depois.')).toBeTruthy();
    write('Texto pronto');
    checkAll();
    expect(imageButton().disabled).toBe(true);
});

it('salvar duas vezes atualiza o mesmo rascunho', async () => {
    open();
    write('Um');
    click(/salvar rascunho/i);
    await waitFor(() => expect(mockData.saveMarketingPost).toHaveBeenCalledWith(expect.objectContaining({ ovaId: '9', body: 'Um' }), undefined));
    await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
    write('Dois');
    click(/salvar rascunho/i);
    await waitFor(() => expect(mockData.saveMarketingPost).toHaveBeenLastCalledWith(expect.objectContaining({ body: 'Dois' }), '3'));
});

it('fechar com texto não salvo pede confirmação', () => {
    open();
    write('Não salvo');
    click('Fechar');
    expect(onClose).not.toHaveBeenCalled();
    click('Sair sem salvar');
    expect(onClose).toHaveBeenCalled();
});

it('o que foi digitado durante o salvamento continua pendente', async () => {
    let finish: (v: unknown) => void = () => undefined;
    mockData.saveMarketingPost.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    open();
    write('Um');
    click(/salvar rascunho/i);
    write('Um e mais');
    finish({ id: '3' });
    await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
    click('Fechar');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sair sem salvar' })).toBeTruthy();
});

it('código parecido com placa pode ser liberado; dado do relatório, não', () => {
    open();
    checkAll();
    write('Rolamento SKF-6205 trocado no DMAE');
    expect(screen.queryByRole('button', { name: 'DMAE não é dado sensível' })).toBeNull();
    click('SKF-6205 não é dado sensível');
    expect(screen.getByText('Retire do texto: DMAE.')).toBeTruthy();
    write('Rolamento SKF-6205 trocado');
    expect(copyButton().disabled).toBe(false);
});

it('empresa sem logo usa o nome, não a imagem genérica', async () => {
    mockData.getCompanyById.mockResolvedValue({ name: 'Executora', logoPath: '', logoName: '', logoUrl: 'https://via.placeholder.com/150' });
    open();
    write('Texto pronto');
    checkAll();
    fireEvent.click(imageButton());
    await waitFor(() => expect(mockCompose).toHaveBeenCalledWith(expect.objectContaining({ logoUrl: undefined, companyName: 'Executora' })));
});
