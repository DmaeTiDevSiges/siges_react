import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { dataQualityService, type DataQualityStatus } from '../../services/core/dataQualityService';

let mockConnected = true;
jest.mock('../../hooks/useNetworkStatus', () => ({
    useNetworkStatus: () => ({ isConnected: mockConnected, isLoading: false }),
}));
jest.mock('../../contexts/UiVersionContext', () => ({
    useUiVersion: () => ({ isV2: true, hideValues: false, toggleHideValues: () => {} }),
}));
jest.mock('../offline/ConnectionStrip', () => ({ ConnectionStrip: () => null }));
jest.mock('../ui/UserJobCode', () => ({ UserJobCode: () => null }));

import { HeroHeader } from './HeroHeader';
import { InnerHeader } from './InnerHeader';
import { NotificationBell, QualityWarning, hasQualityProblem } from './headerParts';

const user = { id: '1', nameFull: 'Ana Souza', isAvailable: true, notificationsAmount: 0 };
const quality = (overallScore: number, latency = 50) =>
    ({ overallScore, currentMetrics: { latency, bandwidth: latency ? 5 : 0 } }) as DataQualityStatus;

beforeEach(() => { mockConnected = true; });

it.each([
    ['sem conexão', false, quality(90), true],
    ['ainda não medida', true, quality(0, 0), false],
    ['abaixo de 67', true, quality(66), true],
    ['67 ou mais', true, quality(67), false],
])('sinal de qualidade: %s', (_name, connected, status, expected) => {
    expect(hasQualityProblem(connected, status)).toBe(expected);
});

it('conexão fraca tem nome para leitor de tela, com a nota', () => {
    const spy = jest.spyOn(dataQualityService, 'getStatus').mockReturnValue({ ...dataQualityService.getStatus(), ...quality(45) });
    render(<QualityWarning isConnected />);
    expect(screen.getByRole('img', { name: 'Conexão fraca, qualidade 45 de 100' })).toBeInTheDocument();
    spy.mockRestore();
});

describe('sino', () => {
    it.each([[0, ''], [7, '7'], [120, '99+']])('com %i avisos mostra "%s"', (count, text) => {
        render(<NotificationBell count={count} />);
        const bell = screen.getByRole('button', { name: /^Notificações/ });
        expect((bell.textContent ?? '').replace('notifications', '')).toBe(text);
    });

    it('tocar abre as notificações', () => {
        const onClick = jest.fn();
        render(<NotificationBell count={0} onClick={onClick} />);
        fireEvent.click(screen.getByRole('button', { name: /^Notificações/ }));
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});

describe('HeroHeader', () => {
    it('Início: saudação com o primeiro nome e a situação, sem versão', () => {
        render(<HeroHeader currentUser={user} collapsedTitle="Meu Painel" />);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Ana$/);
        expect(screen.getByText('Disponível')).toBeInTheDocument();
        expect(screen.queryByText(/SIGES v/)).toBeNull();
    });

    it('Início encolhido: uma linha com o nome da tela, sem troca de tela', () => {
        render(<HeroHeader currentUser={user} collapsedTitle="Meu Painel" collapsed />);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Meu Painel');
        expect(screen.queryByRole('button', { name: /trocar de tela/ })).toBeNull();
    });

    it.each([
        ['aberta, com a tela atual ao lado', 'Visitas', false, /Gestão\s*Visitas$/, 'Gestão, Visitas, trocar de tela'],
        ['aberta, em tela sem atalho próprio', undefined, false, /Gestão$/, 'Gestão, trocar de tela'],
        ['encolhida, só a tela atual', 'Visitas', true, /^more_vert\s*Visitas$/, 'Gestão, Visitas, trocar de tela'],
        ['encolhida, em tela sem atalho próprio', undefined, true, /Gestão$/, 'Gestão, trocar de tela'],
    ])('Gestão %s: menu à esquerda abre a lista de telas', (_name, screenLabel, collapsed, text, name) => {
        const onOpenScreens = jest.fn();
        render(<HeroHeader currentUser={user} title="Gestão" screenLabel={screenLabel} collapsedTitle="" collapsed={collapsed} onOpenScreens={onOpenScreens} />);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(text);
        const menu = screen.getByRole('button', { name });
        expect(menu).toHaveTextContent(/^more_vert/);
        expect(screen.getAllByRole('button')[0]).toBe(menu);
        fireEvent.click(menu);
        expect(onOpenScreens).toHaveBeenCalledTimes(1);
    });

    it('nome da tela com a mesma fonte de "Gestão"', () => {
        render(<HeroHeader currentUser={user} title="Gestão" screenLabel="Visitas" collapsedTitle="" onOpenScreens={jest.fn()} />);
        for (const el of [screen.getByText('Gestão'), screen.getByText('Visitas')]) expect(el.className).not.toMatch(/text-|font-/);
    });

    it('Gestão sem telas permitidas: só o título, sem menu', () => {
        render(<HeroHeader currentUser={user} title="Gestão" collapsedTitle="" />);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Gestão$/);
        expect(screen.queryByRole('button', { name: /trocar de tela/ })).toBeNull();
    });

    it('foto à direita, depois do sino', () => {
        const lastButton = () => screen.getAllByRole('button').at(-1);
        const { rerender } = render(<HeroHeader currentUser={user} title="Gestão" collapsedTitle="Visitas" />);
        expect(lastButton()).toHaveAccessibleName('Abrir perfil');
        rerender(<HeroHeader currentUser={user} title="Gestão" collapsedTitle="Visitas" collapsed />);
        expect(lastButton()).toHaveAccessibleName('Abrir perfil');
        rerender(<HeroHeader currentUser={user} collapsedTitle="Meu Painel" />);
        expect(lastButton()).toHaveAccessibleName('Abrir perfil');
        rerender(<InnerHeader title="Unidades" collapsed={false} currentUser={user} />);
        expect(lastButton()).toHaveAccessibleName('Abrir perfil');
    });

    it('"Ocultar valores" só no Início, onde há valores para ocultar', () => {
        const eye = () => screen.queryByRole('button', { name: 'Ocultar valores' });
        const { rerender } = render(<HeroHeader currentUser={user} title="Gestão" collapsedTitle="Visitas" />);
        expect(eye()).toBeNull();
        rerender(<HeroHeader currentUser={user} collapsedTitle="Meu Painel" />);
        expect(eye()).toBeInTheDocument();
    });

    it('mostra o sinal só quando há problema de conexão', () => {
        const { rerender } = render(<HeroHeader currentUser={user} collapsedTitle="Meu Painel" />);
        expect(screen.queryByTitle('Sem conexão de internet')).toBeNull();
        mockConnected = false;
        rerender(<HeroHeader currentUser={{ ...user }} collapsedTitle="Meu Painel" />);
        expect(screen.getByTitle('Sem conexão de internet')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Sem conexão' })).toBeInTheDocument();
    });
});

describe('InnerHeader', () => {
    it('mesmo padrão de Gestão: na cor da marca, com voltar à esquerda e sino e foto à direita', () => {
        const onBackClick = jest.fn();
        render(<InnerHeader title="Ordem" collapsed={false} currentUser={user} showBackButton onBackClick={onBackClick} />);
        expect(screen.getByRole('banner')).toHaveClass('bg-hero', 'text-on-hero');
        expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Voltar', 'Notificações', 'Abrir perfil']);
        fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
        expect(onBackClick).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ordem');
    });

    it('título longo ocupa até duas linhas em vez de ser cortado', () => {
        const title = () => screen.getByRole('heading', { level: 1 });
        const { rerender } = render(<InnerHeader title="Requisitos para Avaliações" collapsed={false} currentUser={user} />);
        expect(title()).toHaveClass('text-headline', 'line-clamp-2');
        rerender(<InnerHeader title="Unidades" collapsed={false} currentUser={user} />);
        expect(title()).toHaveClass('text-title', 'truncate');
    });

    it('sem voltar: foto que abre o perfil', () => {
        const onProfileClick = jest.fn();
        render(<InnerHeader title="Unidades" collapsed={false} currentUser={user} onProfileClick={onProfileClick} />);
        fireEvent.click(screen.getByRole('button', { name: 'Abrir perfil' }));
        expect(onProfileClick).toHaveBeenCalledTimes(1);
    });

    it('a foto cabe no topo (tamanho padrão do UserAvatar é maior)', () => {
        const photo = () => screen.getByRole('button', { name: 'Abrir perfil' }).firstElementChild!;
        const { rerender } = render(<InnerHeader title="Unidades" collapsed={false} currentUser={user} />);
        expect(photo()).toHaveClass('w-[44px]', 'h-[44px]');
        expect(photo()).not.toHaveClass('w-14');
        rerender(<InnerHeader title="Unidades" collapsed currentUser={user} />);
        expect(photo()).toHaveClass('w-[36px]', 'h-[36px]');
    });

    it('sem usuário (Ajustes, Perfil): sem foto e sem sino, com as ações da tela', () => {
        render(<InnerHeader title="Ajustes" collapsed={false} currentUser={null} rightAction={<button>Ação</button>} />);
        expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Ação']);
    });

    it('encolher mantém o complemento do título montado (tem modal aberto dentro)', () => {
        const extra = <input aria-label="complemento" />;
        const { rerender } = render(<InnerHeader title="Ativos" collapsed={false} titleRightElement={extra} />);
        const before = screen.getByLabelText('complemento');
        rerender(<InnerHeader title="Ativos" collapsed titleRightElement={extra} />);
        expect(screen.getByLabelText('complemento')).toBe(before);
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    });
});
