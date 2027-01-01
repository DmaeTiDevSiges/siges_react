import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockData: Record<string, jest.Mock> = {
    createCommunityPost: jest.fn(), searchCommunityPeople: jest.fn(), getCommunityRulesAccepted: jest.fn(), acceptCommunityRules: jest.fn(),
    getCommunityGroups: jest.fn(),
};
const mockUpload = jest.fn();
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('../../services/dataService', () => ({
    dataService: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => mockData[name](...a) }),
}));
jest.mock('../../services/community/communityPhotos', () => ({ uploadCommunityPhoto: (...a: unknown[]) => mockUpload(...a) }));
jest.mock('sonner', () => ({
    toast: {
        success: (...a: unknown[]) => mockToast.success(...a), error: (...a: unknown[]) => mockToast.error(...a),
        info: (...a: unknown[]) => mockToast.info(...a),
    },
}));

import { CommunityComposer } from './CommunityComposer';
import { person } from '../../tests/communityFixtures';
import type { User } from '../../types';

const USER = { id: '7', companyId: '1', teamId: '2' } as User;
const onClose = jest.fn();
const open = (user = USER) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CommunityComposer currentUser={user} isOpen onClose={onClose} />
    </QueryClientProvider>,
);
const button = (name: RegExp | string) => screen.getByRole('button', { name });
const body = () => screen.getByLabelText('Texto da publicação') as HTMLTextAreaElement;
const write = (value: string) => fireEvent.change(body(), { target: { value, selectionStart: value.length, selectionEnd: value.length } });
const pick = (...names: string[]) => fireEvent.change(screen.getByLabelText('Escolher fotos da galeria'), {
    target: { files: names.map(name => new File(['x'], name, { type: 'image/jpeg' })) },
});
const publish = () => fireEvent.click(button(/^(publicar|enviando)/i));
const lastInput = () => mockData.createCommunityPost.mock.lastCall![0];
const mention = async (query: string, name: RegExp) => {
    write(`${body().value}@${query}`);
    fireEvent.click(await screen.findByRole('option', { name }));
};

beforeEach(() => {
    jest.clearAllMocks();
    mockData.getCommunityRulesAccepted.mockReset().mockResolvedValue(true);
    mockData.acceptCommunityRules.mockReset().mockResolvedValue(undefined);
    mockData.createCommunityPost.mockReset().mockResolvedValue('10');
    mockData.searchCommunityPeople.mockReset().mockResolvedValue([person('3', 'Bruno Lima')]);
    mockData.getCommunityGroups.mockReset().mockResolvedValue([{
        id: '6', name: 'Obras', people: [{ ...person('3', 'Bruno Lima'), alwaysSees: false }, { ...person('4', 'Caio'), alwaysSees: false }],
    }]);
    mockUpload.mockReset().mockImplementation(async (file: File) => `community/7/${file.name}`);
    let n = 0;
    (URL as any).createObjectURL = jest.fn(() => `blob:${++n}`);
    (URL as any).revokeObjectURL = jest.fn();
});

it('começa em "Minha empresa" e publica', async () => {
    open();
    expect(button('Minha empresa')).toHaveAttribute('aria-pressed', 'true');
    write('Olá');
    publish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastInput()).toMatchObject({ kind: 'POST', audience: 'COMPANY', body: 'Olá', photos: [], praisedUserId: null, mentionIds: [] });
});

it('sem equipe e sem empresa, só oferece Todos', () => {
    open({ id: '7' } as User);
    expect(screen.queryByRole('button', { name: 'Minha empresa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Minha equipe' })).toBeNull();
    expect(button('Todos')).toHaveAttribute('aria-pressed', 'true');
});

it('vazio não publica e explica', () => {
    open();
    publish();
    expect(screen.getByText('Escreva algo ou adicione uma foto.')).toBeTruthy();
    expect(mockData.createCommunityPost).not.toHaveBeenCalled();
});

it('toque duplo cria uma só publicação', async () => {
    open();
    write('Olá');
    const publishButton = button('Publicar');
    fireEvent.click(publishButton);
    fireEvent.click(publishButton);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mockData.createCommunityPost).toHaveBeenCalledTimes(1);
});

it('erro em uma foto mantém tudo; a nova tentativa não reenvia a que já foi', async () => {
    mockUpload.mockImplementationOnce(async () => 'community/7/a.jpg').mockRejectedValueOnce(new Error('Falha na foto.'));
    open();
    write('Obra pronta');
    pick('a.jpg', 'b.jpg');
    publish();
    expect(await screen.findByText('Falha na foto.')).toBeTruthy();
    expect(body().value).toBe('Obra pronta');
    expect(screen.getAllByRole('button', { name: /remover foto/i })).toHaveLength(2);
    expect(mockData.createCommunityPost).not.toHaveBeenCalled();
    publish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockUpload.mock.calls.map(([file]) => file.name)).toEqual(['a.jpg', 'b.jpg', 'b.jpg']);
    expect(lastInput().photos).toEqual(['community/7/a.jpg', 'community/7/b.jpg']);
});

it('erro ao publicar mantém tudo e repete com o mesmo identificador, sem reenviar fotos', async () => {
    mockData.createCommunityPost.mockRejectedValueOnce(new Error('Sem conexão.'));
    open();
    write('Obra pronta');
    pick('a.jpg');
    publish();
    expect(await screen.findByText('Sem conexão.')).toBeTruthy();
    expect(body().value).toBe('Obra pronta');
    publish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [first, second] = mockData.createCommunityPost.mock.calls.map(([input]) => input);
    expect(first.clientUuid).toBeTruthy();
    expect(second.clientUuid).toBe(first.clientUuid);
    expect(mockUpload).toHaveBeenCalledTimes(1);
});

it('depois de publicar, o formulário volta vazio e com outro identificador', async () => {
    open();
    write('Uma');
    publish();
    await waitFor(() => expect(body().value).toBe(''));
    write('Duas');
    publish();
    await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledTimes(2));
    const [first, second] = mockData.createCommunityPost.mock.calls.map(([input]) => input);
    expect(second.clientUuid).not.toBe(first.clientUuid);
});

it('aceita até 4 fotos e deixa remover', () => {
    open();
    pick('1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg');
    expect(screen.getAllByRole('button', { name: /remover foto/i })).toHaveLength(4);
    expect(mockToast.info).toHaveBeenCalledWith('Adicione até 4 fotos.');
    fireEvent.click(button('Remover foto 1'));
    expect(screen.getAllByRole('button', { name: /remover foto/i })).toHaveLength(3);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
});

it('menção escolhida vai em mentionIds; apagada do texto, não vai', async () => {
    mockData.createCommunityPost.mockRejectedValueOnce(new Error('x'));
    open();
    await mention('bru', /Bruno Lima/);
    expect(body().value).toBe('@Bruno Lima ');
    expect(mockData.searchCommunityPeople).toHaveBeenCalledWith('bru', { audience: 'COMPANY' });
    publish();
    await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledTimes(1));
    expect(lastInput().mentionIds).toEqual(['3']);
    await screen.findByText('x');
    write('sem ninguém');
    publish();
    await waitFor(() => expect(mockData.createCommunityPost).toHaveBeenCalledTimes(2));
    expect(lastInput().mentionIds).toEqual([]);
});

const choosePraised = async () => {
    fireEvent.click(button('Elogio'));
    fireEvent.change(screen.getByLabelText('Quem você quer elogiar?'), { target: { value: 'bru' } });
    fireEvent.click(await screen.findByRole('option', { name: /Bruno Lima/ }));
};

it('elogio exige a pessoa e envia quem foi escolhido', async () => {
    open();
    write('Mandou bem');
    fireEvent.click(button('Elogio'));
    publish();
    expect(screen.getByText('Escolha quem você quer elogiar.')).toBeTruthy();
    await choosePraised();
    publish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastInput()).toMatchObject({ kind: 'PRAISE', praisedUserId: '3' });
});

it('trocar o público tira o elogiado que não pode ver', async () => {
    open();
    await choosePraised();
    mockData.searchCommunityPeople.mockResolvedValue([]);
    fireEvent.click(button('Minha equipe'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Trocar Bruno Lima' })).toBeNull());
    expect(screen.getByText(/Bruno Lima não vê publicações/)).toBeTruthy();
});

it('trocar o público mantém o elogiado que pode ver', async () => {
    open();
    await choosePraised();
    mockData.searchCommunityPeople.mockClear();
    fireEvent.click(button('Minha equipe'));
    await waitFor(() => expect(mockData.searchCommunityPeople).toHaveBeenCalledWith('Bruno Lima', { audience: 'TEAM' }));
    expect(button('Trocar Bruno Lima')).toBeTruthy();
});

it('sem aceite das regras: fechar mantém texto e fotos sem enviar; aceitar publica uma vez', async () => {
    mockData.getCommunityRulesAccepted.mockResolvedValue(false);
    open();
    write('Obra pronta');
    pick('a.jpg');
    publish();
    fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }));
    expect(body().value).toBe('Obra pronta');
    expect(button('Remover foto 1')).toBeTruthy();
    expect(mockUpload).not.toHaveBeenCalled();
    publish();
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar e continuar' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mockData.createCommunityPost).toHaveBeenCalledTimes(1);
});

const chooseGroup = async () => {
    fireEvent.click(button('Grupo'));
    fireEvent.click(await screen.findByText('Escolha um grupo'));
    fireEvent.click(await screen.findByRole('option', { name: 'Obras' }));
};

it('grupo: só quem está marcado vê, e a busca do @ usa a mesma lista', async () => {
    open();
    expect(mockData.getCommunityGroups).not.toHaveBeenCalled();
    fireEvent.click(button('Grupo'));
    write('Olá ');
    publish();
    expect(screen.getByText('Escolha um grupo.')).toBeTruthy();
    expect(mockData.createCommunityPost).not.toHaveBeenCalled();
    await chooseGroup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Caio' }));
    await mention('bru', /Bruno Lima/);
    expect(mockData.searchCommunityPeople).toHaveBeenCalledWith('bru', { audience: 'GROUP', visibleUserIds: ['3'] });
    publish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(lastInput()).toMatchObject({ audience: 'GROUP', visibleUserIds: ['3'], mentionIds: ['3'] });
});

it('grupo: elogio a quem foi desmarcado não é publicado', async () => {
    open();
    write('Mandou bem');
    await choosePraised();
    await chooseGroup();
    expect(button('Trocar Bruno Lima')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bruno Lima' }));
    publish();
    expect(screen.getByText(/Bruno Lima não vê publicações para esse público/)).toBeTruthy();
    expect(mockData.createCommunityPost).not.toHaveBeenCalled();
});
