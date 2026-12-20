import React from 'react';
import { render, screen } from '@testing-library/react';
import { LoginScreen } from './LoginScreen';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getCompanies: jest.fn().mockResolvedValue([]),
        signIn: jest.fn(),
    },
}));

const renderLogin = () => render(<LoginScreen onLoginSuccess={jest.fn()} onForgotPassword={jest.fn()} />);

describe('LoginScreen — link para a landing', () => {
    afterEach(() => {
        delete (window as any).electronAPI;
    });

    it('mostra o link "Conheça o SIGES" apontando para /about.html', async () => {
        renderLogin();
        const link = await screen.findByRole('link', { name: 'Conheça o SIGES' });
        expect(link).toHaveAttribute('href', '/about.html');
    });

    it('não mostra o link no app desktop (Electron), onde /about.html não existe', async () => {
        (window as any).electronAPI = { isElectron: true };
        renderLogin();
        await screen.findByRole('button', { name: 'Entrar' });
        expect(screen.queryByRole('link', { name: 'Conheça o SIGES' })).not.toBeInTheDocument();
    });
});
