import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LoginScreen } from './LoginScreen';
import { dataService } from '../../services/dataService';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getCompanies: jest.fn().mockResolvedValue([
            { id: '1', name: 'Alfa Engenharia', status: 'active', logoUrl: 'https://img.exemplo/alfa.png' },
            { id: '2', name: 'Beta Serviços', status: 'active', logoUrl: 'https://via.placeholder.com/150' },
            { id: '3', name: 'Gama Inativa', status: 'inactive', logoUrl: 'https://img.exemplo/gama.png' },
        ]),
        signIn: jest.fn(),
    },
}));

const renderLogin = () => render(<LoginScreen onLoginSuccess={jest.fn()} onForgotPassword={jest.fn()} />);

describe('LoginScreen — empresa com avatar', () => {
    beforeEach(() => localStorage.clear());

    it('lista as empresas ativas com o logo de cada uma', async () => {
        renderLogin();
        const combo = screen.getByRole('combobox', { name: /Empresa/ });
        await screen.findAllByText('Alfa Engenharia');
        fireEvent.click(combo);
        const list = screen.getByRole('listbox');
        expect(within(list).getByRole('option', { name: /Alfa Engenharia/ })).toBeInTheDocument();
        expect(within(list).queryByText('Gama Inativa')).not.toBeInTheDocument();
        const imgs = Array.from(list.querySelectorAll('img'));
        expect(imgs.some(i => i.getAttribute('src')?.startsWith('https://img.exemplo/alfa'))).toBe(true);
        // placeholder externo não é usado: sem logo, o avatar mostra as iniciais
        expect(imgs.some(i => i.getAttribute('src')?.includes('via.placeholder.com'))).toBe(false);
    });

    it('mostra o logo da empresa escolhida no campo', async () => {
        renderLogin();
        await screen.findAllByText('Alfa Engenharia');
        const combo = screen.getByRole('combobox', { name: /Empresa/ });
        fireEvent.click(combo);
        fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Alfa Engenharia/ }));
        expect(Array.from(combo.querySelectorAll('img')).some(i => i.getAttribute('src')?.startsWith('https://img.exemplo/alfa'))).toBe(true);
    });
});

describe('LoginScreen — entrada recusada', () => {
    beforeEach(() => { localStorage.clear(); localStorage.setItem('last_company_id', '1'); });

    it.each([
        ['user_banned', 'Seu acesso está suspenso. Fale com o administrador da sua empresa.'],
        ['invalid_credentials', 'Usuário ou senha inválidos.'],
    ])('%s', async (code, text) => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        (dataService.signIn as jest.Mock).mockRejectedValue(Object.assign(new Error('x'), { code }));
        renderLogin();
        await screen.findAllByText('Alfa Engenharia');
        fireEvent.change(screen.getByPlaceholderText('Nome de usuário'), { target: { value: 'ana' } });
        fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'segredo1' } });
        fireEvent.submit(screen.getByPlaceholderText('••••••••').closest('form')!);
        expect(await screen.findByText(text)).toBeInTheDocument();
    });
});
