import React from 'react';
import { act, render, screen } from '@testing-library/react';

const mockFlag = { on: true };
const mockAuth: { user: { isAdminSuper?: boolean } | null | 'sem-provider' } = { user: null };
jest.mock('../features', () => ({ isUiV2Available: () => mockFlag.on }));
jest.mock('@capacitor/preferences', () => ({ Preferences: { get: jest.fn().mockResolvedValue({ value: null }), set: jest.fn().mockResolvedValue(undefined) } }));
jest.mock('./AuthContext', () => ({
    useOptionalAuth: () => (mockAuth.user === 'sem-provider' ? undefined : { currentUser: mockAuth.user }),
}));

import { UiVersionProvider, useUiVersion } from './UiVersionContext';

let api: ReturnType<typeof useUiVersion>;
const Probe = () => {
    api = useUiVersion();
    return <div data-testid="probe">{`${api.available}|${api.isV2}|${api.uiVersion}`}</div>;
};
const mount = () => render(<UiVersionProvider><Probe /></UiVersionProvider>);
const state = () => screen.getByTestId('probe').textContent;

beforeEach(() => {
    mockFlag.on = true;
    mockAuth.user = null;
    localStorage.clear();
    document.documentElement.classList.remove('ui-v2');
});

describe('UiVersionContext — visual novo para todos os perfis, atual como padrão', () => {
    it('super admin com a chave ligada antes: usa o visual novo e a classe ui-v2 fica no <html>', () => {
        localStorage.setItem('app_ui_version', 'v2');
        mockAuth.user = { isAdminSuper: true };
        mount();
        expect(state()).toBe('true|true|v2');
        expect(document.documentElement.classList.contains('ui-v2')).toBe(true);
    });

    it.each([[{ isAdminSuper: true }], [{ isAdminSuper: false }], [{}]])('sem escolha guardada abre no visual atual, com a opção disponível (%j)', user => {
        mockAuth.user = user;
        mount();
        expect(state()).toBe('true|false|v1');
        expect(document.documentElement.classList.contains('ui-v2')).toBe(false);
    });

    it.each([[{ isAdminSuper: false }], [{}]])('usuário comum que já tinha ligado a chave usa o visual novo (%j)', user => {
        localStorage.setItem('app_ui_version', 'v2');
        mockAuth.user = user;
        mount();
        expect(state()).toBe('true|true|v2');
        expect(document.documentElement.classList.contains('ui-v2')).toBe(true);
    });

    it('sem usuário logado (ou fora do provider de autenticação): visual atual', () => {
        localStorage.setItem('app_ui_version', 'v2');
        mount();
        expect(state()).toBe('false|false|v1');
        mockAuth.user = 'sem-provider';
        mount();
        expect(screen.getAllByTestId('probe')[1].textContent).toBe('false|false|v1');
    });

    it('com a flag de build desligada ninguém (nem o super admin) vê a chave ou o visual novo', () => {
        mockFlag.on = false;
        localStorage.setItem('app_ui_version', 'v2');
        mockAuth.user = { isAdminSuper: true };
        mount();
        expect(state()).toBe('false|false|v1');
    });

    it.each([[true], [false]])('liga e desliga pela chave e a escolha é guardada (super admin: %s)', isAdminSuper => {
        mockAuth.user = { isAdminSuper };
        mount();
        expect(state()).toBe('true|false|v1');
        act(() => api.setUiVersion('v2'));
        expect(state()).toBe('true|true|v2');
        expect(localStorage.getItem('app_ui_version')).toBe('v2');
        act(() => api.setUiVersion('v1'));
        expect(state()).toBe('true|false|v1');
        expect(localStorage.getItem('app_ui_version')).toBe('v1');
    });

    it('sem usuário logado não liga nem por código: setUiVersion não faz nada', () => {
        mockAuth.user = null;
        mount();
        act(() => api.setUiVersion('v2'));
        expect(state()).toBe('false|false|v1');
        expect(localStorage.getItem('app_ui_version')).toBeNull();
    });

    it('a escolha é do aparelho: volta no próximo login e vale para outro usuário; no logout fica o visual atual', () => {
        localStorage.setItem('app_ui_version', 'v2');
        mockAuth.user = null;
        const { rerender } = mount();
        const loginAs = (user: typeof mockAuth.user) => {
            mockAuth.user = user;
            rerender(<UiVersionProvider><Probe /></UiVersionProvider>);
        };
        expect(state()).toBe('false|false|v1');
        loginAs({ isAdminSuper: true });
        expect(state()).toBe('true|true|v2');
        loginAs(null);
        expect(state()).toBe('false|false|v1');
        expect(document.documentElement.classList.contains('ui-v2')).toBe(false);
        loginAs({ isAdminSuper: false });
        expect(state()).toBe('true|true|v2');
    });
});
