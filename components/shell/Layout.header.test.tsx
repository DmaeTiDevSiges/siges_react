import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

(globalThis as any).__BUILD_ID__ = 'teste';
let mockV2 = true;
jest.mock('../../contexts/UiVersionContext', () => ({
    useUiVersion: () => ({ isV2: mockV2, hideValues: false, toggleHideValues: () => {} }),
}));
jest.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true, isLoading: false }) }));
jest.mock('../../hooks/useNotificationArrival', () => ({ useNotificationArrival: () => null }));
jest.mock('../offline/ConnectionStrip', () => ({ ConnectionStrip: () => null }));
jest.mock('../notifications/NotificationArrivalToast', () => ({ NotificationArrivalToast: () => null }));
jest.mock('../appNotices/AppNoticeTicker', () => ({ AppNoticeTicker: () => null }));
jest.mock('../appTips/AppTipBanner', () => ({ AppTipBanner: () => null }));
jest.mock('../ai/AIAssistantBubble', () => ({ AIAssistantBubble: () => null }));
jest.mock('../ui/UserJobCode', () => ({ UserJobCode: () => null }));

import { Layout } from './Layout';
import { getManagementItems } from './managementNav';
import { HeaderFilterContext } from '../../contexts/HeaderFilterContext';

const user = { id: '1', nameFull: 'Ana Souza', notificationsAmount: 2 };
const items = getManagementItems(() => true, true);

type Props = Partial<React.ComponentProps<typeof Layout>>;
const layout = (props: Props) => <Layout title="Unidades" currentUser={user} {...props}>conteúdo</Layout>;
const management = (activeId: string | null, onSelect = jest.fn()) => ({ items, activeId, onSelect });
const screensMenu = () => screen.queryByRole('button', { name: /trocar de tela$/ });

const scrollMain = (scrollTop: number) => {
    const main = screen.getByRole('main');
    Object.defineProperty(main, 'clientHeight', { value: 600, configurable: true });
    Object.defineProperty(main, 'scrollHeight', { value: 3000, configurable: true });
    act(() => { fireEvent.scroll(main, { target: { scrollTop } }); });
    return main;
};

beforeEach(() => { mockV2 = true; });

describe('visual atual (chave desligada)', () => {
    beforeEach(() => { mockV2 = false; });

    it('tela interna: versão no topo e sem o sino novo', () => {
        render(layout({ currentScreen: 'units-search' }));
        expect(screen.getByText('SIGES vteste')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Notificações/ })).toBeNull();
    });

    it('título só encolhe no celular quando há ação ao lado', () => {
        const { rerender } = render(layout({ title: 'Meu Painel' }));
        expect(screen.getByRole('heading', { level: 1 })).not.toHaveClass('max-[429px]:text-lg');
        rerender(layout({ title: 'Meu Painel', rightAction: <button>Ajuda</button> }));
        expect(screen.getByRole('heading', { level: 1 })).toHaveClass('max-[429px]:text-lg');
        expect(screen.getByRole('button', { name: 'Ajuda' })).toBeInTheDocument();
    });

    it('Gestão: continua com as abas', () => {
        render(layout({ title: '', currentScreen: 'visits-dashboard', tabNavigation: <span>abas atuais</span>, management: management('visits') }));
        expect(screen.getByText('abas atuais')).toBeInTheDocument();
        expect(screensMenu()).toBeNull();
    });
});

describe('visual novo', () => {
    it('Início: título "Meu Painel" e ranking da equipe, sem saudação, olho nem menu de telas', () => {
        render(layout({ title: 'Meu Painel', currentScreen: 'dashboard', userLeftElement: <span>1º lugar</span> }));
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Meu Painel$/);
        expect(screen.getByText('1º lugar')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Ocultar valores' })).toBeNull();
        expect(screensMenu()).toBeNull();
    });

    it('tela interna: título e sino, sem versão', () => {
        render(layout({ currentScreen: 'units-search' }));
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Unidades');
        expect(screen.getByRole('button', { name: /^Notificações/ })).toBeInTheDocument();
        expect(screen.queryByText(/SIGES v/)).toBeNull();
    });

    it('Gestão: menu de telas no lugar das abas, sem fileira de atalhos', () => {
        render(layout({ title: '', currentScreen: 'visits-dashboard', tabNavigation: <span>abas atuais</span>, management: management('visits') }));
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^more_vert\s*engineering\s*Visitas$/);
        expect(screen.getByAltText('Gestão')).toBeInTheDocument();
        expect(screensMenu()).toBeInTheDocument();
        expect(screen.queryByRole('navigation')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Visitas' })).toBeNull();
        expect(screen.queryByText('abas atuais')).toBeNull();
    });

    it('o menu do título abre a folha; escolher fecha e abre a tela', async () => {
        const onSelect = jest.fn();
        render(layout({ title: '', currentScreen: 'visits-dashboard', management: management('visits', onSelect) }));
        fireEvent.click(screen.getByRole('button', { name: 'Gestão, Visitas, trocar de tela' }));
        fireEvent.click(screen.getByRole('button', { name: 'Avaliações' }));
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'evaluations' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('encolhe ao rolar e abre, no início, ao trocar para outra tela de mesmo título', () => {
        const { rerender } = render(layout({ title: '', currentScreen: 'visits-dashboard', management: management('visits') }));
        const main = scrollMain(300);
        expect(screen.queryByAltText('Gestão')).toBeNull();
        rerender(layout({ title: '', currentScreen: 'orders-dashboard', management: management('orders') }));
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^more_vert\s*assignment\s*OS's$/);
        expect(screen.getByAltText('Gestão')).toBeInTheDocument();
        expect(main.scrollTop).toBe(0);
    });

    it('título encolhido abre a lista de telas', () => {
        render(layout({ title: '', currentScreen: 'visits-dashboard', management: management('visits') }));
        scrollMain(300);
        fireEvent.click(screen.getByRole('button', { name: 'Gestão, Visitas, trocar de tela' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('tela de Gestão sem atalho próprio: só o logo, aberto e encolhido', () => {
        render(layout({ title: 'Siges', currentScreen: 'dashboard-units-power-electric', management: management(null) }));
        expect(screen.getByRole('button', { name: 'Gestão, trocar de tela' })).toBeInTheDocument();
        scrollMain(300);
        expect(screen.getByRole('button', { name: 'Gestão, trocar de tela' })).toBeInTheDocument();
    });

    it.each([
        ['Gestão', { title: '', currentScreen: 'visits-dashboard', management: management('visits') }],
        ['tela interna', { currentScreen: 'units-search' }],
    ])('%s: o logo só sai do topo onde o menu lateral aparece', (_name, props) => {
        const logo = () => screen.getByRole('banner').querySelector('img[src="/siges_logo.png"]')!.closest('.bg-white');
        const { rerender } = render(layout({ ...props, sidebar: <aside>menu</aside> }));
        expect(logo()).toHaveClass('md:hidden');
        rerender(layout(props));
        expect(logo()).not.toHaveClass('md:hidden');
    });

    it('sair de Gestão com a folha aberta não a reabre na volta', async () => {
        const visits = () => layout({ title: '', currentScreen: 'visits-dashboard', management: management('visits') });
        const { rerender } = render(visits());
        fireEvent.click(screen.getByRole('button', { name: 'Gestão, Visitas, trocar de tela' }));
        rerender(layout({ title: 'Notificações', currentScreen: 'notifications' }));
        rerender(visits());
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
});

describe('filtro no topo encolhido', () => {
    const openFilters = jest.fn();
    const FilteredScreen: React.FC<{ count: number }> = ({ count }) => {
        const { collapsed, setEntry } = React.useContext(HeaderFilterContext);
        React.useEffect(() => { setEntry({ count, open: openFilters }); }, [count, setEntry]);
        React.useEffect(() => () => setEntry(null), [setEntry]);
        return <p>{collapsed ? 'linha recolhida' : 'linha aberta'}</p>;
    };
    const screenWith = (children: React.ReactNode, props: Props = {}) => (
        <Layout title="" currentUser={user} currentScreen="visits-dashboard" management={management('visits')} {...props}>{children}</Layout>
    );
    const filterButton = () => screen.queryByRole('button', { name: /^Filtros/ });

    it('só aparece com o topo encolhido, antes do sino, e abre o painel', () => {
        render(screenWith(<FilteredScreen count={2} />));
        expect(filterButton()).toBeNull();
        expect(screen.getByText('linha aberta')).toBeInTheDocument();
        scrollMain(300);
        expect(filterButton()).toHaveAccessibleName('Filtros, 2 em uso');
        expect(screen.getByText('linha recolhida')).toBeInTheDocument();
        const bell = screen.getByRole('button', { name: /^Notificações/ });
        expect(filterButton()!.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        fireEvent.click(filterButton()!);
        expect(openFilters).toHaveBeenCalledTimes(1);
    });

    it('acompanha o número e some ao sair da tela', () => {
        const { rerender } = render(screenWith(<FilteredScreen count={2} />));
        scrollMain(300);
        rerender(screenWith(<FilteredScreen count={0} />));
        expect(filterButton()).toHaveAccessibleName('Filtros');
        rerender(screenWith('sem filtros'));
        expect(filterButton()).toBeNull();
    });

    it('tela sem o topo de Gestão: a linha nunca se recolhe', () => {
        render(screenWith(<FilteredScreen count={1} />, { management: undefined, currentScreen: 'units-search' }));
        scrollMain(300);
        expect(screen.getByText('linha aberta')).toBeInTheDocument();
        expect(filterButton()).toBeNull();
    });
});
