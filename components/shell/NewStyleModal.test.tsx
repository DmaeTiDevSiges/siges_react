import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const mockAuth: { user: object | null } = { user: { id: '1' } };
const mockGet = jest.fn();
const mockSet = jest.fn();
jest.mock('../../features', () => ({ isUiV2Available: () => true }));
jest.mock('@capacitor/preferences', () => ({
    Preferences: { get: (...a: unknown[]) => mockGet(...a), set: (...a: unknown[]) => mockSet(...a) },
}));
jest.mock('../../contexts/AuthContext', () => ({ useOptionalAuth: () => ({ currentUser: mockAuth.user }) }));

import { UiVersionProvider } from '../../contexts/UiVersionContext';
import { NewStyleModal } from './NewStyleModal';

const tree = (blocked = false) => <UiVersionProvider><NewStyleModal blocked={blocked} /></UiVersionProvider>;
const open = async (blocked = false) => {
    const view = render(tree(blocked));
    await act(async () => {});
    return view;
};
const dialog = () => screen.queryByRole('dialog', { name: 'O SIGES tem um novo estilo' });
const isV2 = () => document.documentElement.classList.contains('ui-v2');

beforeEach(() => {
    mockAuth.user = { id: '1' };
    mockGet.mockReset().mockResolvedValue({ value: null });
    mockSet.mockReset().mockResolvedValue(undefined);
    localStorage.clear();
    document.documentElement.classList.remove('ui-v2');
});

it('sem escolha no aparelho: avisa, diz que dá para trocar no Perfil e segue no atual', async () => {
    await open();
    expect(dialog()).toBeTruthy();
    expect(screen.getByText('Perfil › Estilo do app')).toBeTruthy();
    expect(isV2()).toBe(false);
});

it.each([['Ir para o novo', 'v2'], ['Manter o atual', 'v1']])('"%s" guarda %s, fecha e não pergunta de novo', async (label, version) => {
    const { unmount } = await open();
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(dialog()).toBeNull();
    expect(isV2()).toBe(version === 'v2');
    expect(localStorage.getItem('app_ui_version')).toBe(version);
    expect(mockSet).toHaveBeenCalledWith({ key: 'app_ui_version', value: version });
    unmount();
    await open();
    expect(dialog()).toBeNull();
});

it('Esc só adia: nada é guardado e o aviso volta na próxima abertura', async () => {
    const { unmount } = await open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(localStorage.getItem('app_ui_version')).toBeNull();
    unmount();
    await open();
    expect(dialog()).toBeTruthy();
});

it.each([['v1', 'Ir para o novo', 'Manter o atual'], ['v2', 'Continuar no novo', 'Voltar para o atual']])('quem já tinha %s guardado também vê o aviso, uma vez', async (saved, goNew, goCurrent) => {
    localStorage.setItem('app_ui_version', saved);
    const { unmount } = await open();
    expect(isV2()).toBe(saved === 'v2');
    expect(screen.getByRole('button', { name: goCurrent })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: goNew }));
    expect(isV2()).toBe(true);
    expect(dialog()).toBeNull();
    unmount();
    await open();
    expect(dialog()).toBeNull();
});

it('resposta guardada só no Preferences nativo: não pergunta', async () => {
    mockGet.mockImplementation(({ key }: { key: string }) => Promise.resolve({ value: key === 'app_ui_notice' ? 'seen' : null }));
    await open();
    expect(dialog()).toBeNull();
});

it('não aparece enquanto o Preferences nativo não responde; se ele falhar, pergunta', async () => {
    let fail: (e: Error) => void = () => {};
    mockGet.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    await open();
    expect(dialog()).toBeNull();
    await act(async () => fail(new Error('sem plugin')));
    expect(dialog()).toBeTruthy();
});

it('sem usuário logado não aparece; bloqueado espera a vez', async () => {
    mockAuth.user = null;
    const { unmount } = await open();
    expect(dialog()).toBeNull();
    unmount();
    mockAuth.user = { id: '1' };
    const { rerender } = await open(true);
    expect(dialog()).toBeNull();
    rerender(tree(false));
    expect(dialog()).toBeTruthy();
});
