import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VisitSetupWizard } from './VisitSetupWizard';
import { dataService } from '../../services/dataService';

jest.mock('../../services/dataService', () => ({
    dataService: {
        getOrderVisitTeam: jest.fn(),
        addTeamMember: jest.fn(),
        removeTeamMember: jest.fn(),
        getOrderVisitVehicles: jest.fn(),
        confirmVisitSetup: jest.fn(),
        getUsers: jest.fn(),
        getOpenVisitConflicts: jest.fn(),
    },
}));
jest.mock('../../views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList', () => ({
    OrderVisitVehiclesList: () => <div>lista-de-veiculos</div>,
}));
jest.mock('../ui/UserJobCode', () => ({
    UserJobCode: ({ member }: any) => <span>{`cargo-${member.userId}`}</span>,
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const svc = dataService as unknown as Record<string, jest.Mock>;
const visit = { id: '70', ovTeamLeadId: '3', providerCompanyId: '1', providerDepartmentId: '4' } as any;

const renderWizard = (onConfirmed = jest.fn()) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={client}>
            <VisitSetupWizard visit={visit} currentUserId="3" onConfirmed={onConfirmed} />
        </QueryClientProvider>,
    );
    return onConfirmed;
};

beforeEach(() => {
    jest.clearAllMocks();
    svc.getOrderVisitTeam.mockResolvedValue([
        { id: '1', userId: '3', isLeader: true, userName: 'Lider Silva' },
        { id: '2', userId: '12', isLeader: false, userName: 'Messias Souza' },
    ]);
    svc.getOrderVisitVehicles.mockResolvedValue([]);
    svc.getUsers.mockResolvedValue([]);
    svc.getOpenVisitConflicts.mockResolvedValue({});
    svc.removeTeamMember.mockResolvedValue(undefined);
    svc.confirmVisitSetup.mockResolvedValue(undefined);
});

describe('VisitSetupWizard — passo 1 (equipe)', () => {
    it('mostra o cargo de cada membro abaixo do nome', async () => {
        renderWizard();
        await screen.findByText('Messias');
        expect(screen.getByText('cargo-3')).toBeTruthy();
        expect(screen.getByText('cargo-12')).toBeTruthy();
    });

    it('mostra a equipe; o líder não tem botão de remover e o outro membro tem', async () => {
        renderWizard();
        await screen.findByText('Messias');
        expect(screen.getAllByRole('button', { name: 'Remover membro da equipe' })).toHaveLength(1);
    });

    it('remover o membro chama removeTeamMember(visita, usuário)', async () => {
        renderWizard();
        await screen.findByText('Messias');
        fireEvent.click(screen.getByRole('button', { name: 'Remover membro da equipe' }));
        expect(svc.removeTeamMember).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
        await waitFor(() => expect(svc.removeTeamMember).toHaveBeenCalledWith('70', '12'));
    });

    it('o conteúdo fica direto no modal, sem um cartão interno (borda/sombra)', async () => {
        renderWizard();
        await screen.findByText('Messias');
        let el: HTMLElement | null = screen.getByText('Confirme a equipe da visita', { selector: 'h3' });
        const dialog = screen.getByRole('dialog');
        while (el && el !== dialog) {
            // o contêiner do próprio modal usa shadow-2xl; cartão interno usaria shadow-xl + borda
            expect(el.className).not.toMatch(/(^|\s)shadow-xl(\s|$)/);
            el = el.parentElement;
        }
    });

    it('não mostra o texto de instrução no passo da equipe', async () => {
        renderWizard();
        await screen.findByText('Messias');
        expect(screen.queryByText(/Remova quem não está na visita/)).toBeNull();
    });

    it('não fica recarregando os usuários disponíveis em laço', async () => {
        renderWizard();
        await screen.findByText('Messias');
        await new Promise(r => setTimeout(r, 150));
        expect(svc.getUsers.mock.calls.length).toBeLessThanOrEqual(2);
    });

    it('o membro excluído some na hora, sem esperar o servidor', async () => {
        svc.removeTeamMember.mockReturnValue(new Promise(() => {}));
        renderWizard();
        await screen.findByText('Messias');
        fireEvent.click(screen.getByRole('button', { name: 'Remover membro da equipe' }));
        expect(svc.removeTeamMember).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
        expect(screen.queryByText('Messias')).toBeNull();
    });

    it('se a exclusão falhar, o membro volta para a lista', async () => {
        svc.removeTeamMember.mockRejectedValue(new Error('falhou'));
        renderWizard();
        await screen.findByText('Messias');
        fireEvent.click(screen.getByRole('button', { name: 'Remover membro da equipe' }));
        expect(svc.removeTeamMember).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
        await screen.findByText('Messias');
    });

    it('mostra na hora a equipe que a tela já carregou', () => {
        svc.getOrderVisitTeam.mockReturnValue(new Promise(() => {}));
        const client = new QueryClient();
        render(
            <QueryClientProvider client={client}>
                <VisitSetupWizard visit={visit} currentUserId="3" onConfirmed={jest.fn()}
                    initialTeam={[{ id: '2', userId: '12', isLeader: false, userName: 'Messias Souza' } as any]} />
            </QueryClientProvider>,
        );
        expect(screen.getByText('Messias')).toBeTruthy();
    });

    it('é um modal que não fecha: sem Fechar/Cancelar/Sair, e Esc ou clique fora não saem', async () => {
        renderWizard();
        await screen.findByText('Messias');
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /fechar|cancelar|sair/i })).toBeNull();
        fireEvent.keyDown(document, { key: 'Escape' });
        fireEvent.click(document.querySelector('.backdrop-blur-sm') as Element);
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(screen.getByText('Messias')).toBeTruthy();
    });
});

describe('VisitSetupWizard — passo 2 (transporte)', () => {
    const goToStep2 = async () => {
        await screen.findByText('Messias');
        fireEvent.click(screen.getByRole('button', { name: 'Próximo' }));
        await screen.findByText('lista-de-veiculos');
    };

    it('sem nenhum veículo informado já pode confirmar', async () => {
        renderWizard();
        await goToStep2();
        const btn = screen.getByRole('button', { name: 'Confirmar e entrar' }) as HTMLButtonElement;
        await waitFor(() => expect(btn.disabled).toBe(false));
        expect(screen.queryByLabelText('Não usei veículo')).toBeNull();
    });

    it('não mostra o texto de instrução no passo do transporte', async () => {
        renderWizard();
        await goToStep2();
        expect(screen.queryByText(/Informe o veículo usado/)).toBeNull();
    });

    it('não mostra o título "Confirme o transporte"', async () => {
        renderWizard();
        await goToStep2();
        expect(screen.queryByRole('heading', { name: 'Confirme o transporte' })).toBeNull();
    });

    it('veículo sem km inicial não impede confirmar', async () => {
        svc.getOrderVisitVehicles.mockResolvedValue([{ id: '9', vehicleId: '5', recorderStart: undefined }]);
        const onConfirmed = renderWizard();
        await goToStep2();
        await new Promise(r => setTimeout(r, 50));
        const btn = screen.getByRole('button', { name: 'Confirmar e entrar' }) as HTMLButtonElement;
        expect(btn.disabled).toBe(false);
        fireEvent.click(btn);
        await waitFor(() => expect(onConfirmed).toHaveBeenCalled());
    });

    it('veículo com km inicial confirma: grava e avisa', async () => {
        svc.getOrderVisitVehicles.mockResolvedValue([{ id: '9', vehicleId: '5', recorderStart: 1000 }]);
        const onConfirmed = renderWizard();
        await goToStep2();
        const btn = screen.getByRole('button', { name: 'Confirmar e entrar' }) as HTMLButtonElement;
        await waitFor(() => expect(btn.disabled).toBe(false));
        fireEvent.click(btn);
        await waitFor(() => expect(svc.confirmVisitSetup).toHaveBeenCalledWith('70', '3'));
        await waitFor(() => expect(onConfirmed).toHaveBeenCalled());
    });

    it('toque duplo em confirmar grava uma vez só', async () => {
        svc.getOrderVisitVehicles.mockResolvedValue([{ id: '9', vehicleId: '5', recorderStart: 1000 }]);
        renderWizard();
        await goToStep2();
        const btn = screen.getByRole('button', { name: 'Confirmar e entrar' }) as HTMLButtonElement;
        await waitFor(() => expect(btn.disabled).toBe(false));
        fireEvent.click(btn);
        fireEvent.click(btn);
        await waitFor(() => expect(svc.confirmVisitSetup).toHaveBeenCalledTimes(1));
    });

    it('"Voltar" retorna ao passo da equipe', async () => {
        renderWizard();
        await goToStep2();
        fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
        await screen.findByText('Messias');
    });
});
