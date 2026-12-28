import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../../hooks/useTeamConflicts', () => ({ useTeamConflicts: () => () => undefined }));
jest.mock('../../reports/VisitReportPDFButton', () => ({ VisitReportPDFButton: () => <span>pdf</span> }));
jest.mock('../../ordersVisits/VisitCostsDetails', () => ({
    VisitCostsDetails: ({ kind, onItemClick }: { kind: string; onItemClick?: (ovaId?: string) => void }) => (
        <div data-testid="costs-details">{kind}<button onClick={() => onItemClick?.('44')}>item</button></div>
    ),
}));
jest.mock('../../ordersVisits/FinancialDecisionMenu', () => ({
    FinancialDecisionMenu: () => <button>Aprovar ou rejeitar custos</button>,
}));
jest.mock('../../ordersVisits/RevertFinancialApprovalButton', () => ({
    RevertFinancialApprovalButton: () => <button>Estornar aprovação</button>,
}));
jest.mock('../../ordersVisits/SubmitCostsButton', () => ({
    SubmitCostsButton: () => <button>Enviar para análise</button>,
}));
jest.mock('../../../hooks/useJobDirectory', () => ({
    useJobDirectory: () => ({
        jobs: [{ id: '3', code: 'ELT', description: 'Eletricista' }],
        userJobs: {},
    }),
}));

let mockV2 = false;
jest.mock('../../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: mockV2, hideValues: false }) }));

import DashboardOrdersVisitsAdminListItem from './DashboardOrdersVisitsAdminListItem';

describe('DashboardOrdersVisitsAdminListItem', () => {
    it('mostra o código do cargo registrado na visita abaixo do apelido', () => {
        render(
            <DashboardOrdersVisitsAdminListItem
                visit={{ id: '1', ovMask: '1.1' } as any}
                teamMembers={[{ id: '10', ovId: '1', userId: '5', userName: 'Leandro', companyJobId: '3' } as any]}
            />,
        );
        expect(screen.getByText('Leandro')).toBeInTheDocument();
        expect(screen.getByText('ELT')).toBeInTheDocument();
    });

    it('mostra tipo/subtipo/finalidade abaixo do código, no lugar da situação do processamento', () => {
        render(
            <DashboardOrdersVisitsAdminListItem
                visit={{ id: '1', ovMask: '1.1', processingDescription: 'Aprovada', typeCode: 'ELE', typeSubCode: 'COR', objectCode: 'SRV' } as any}
            />,
        );
        expect(screen.getByText('ELE/COR/SRV')).toBeInTheDocument();
        expect(screen.queryByText('Aprovada')).not.toBeInTheDocument();
    });

    it('omite os códigos ausentes, sem barra sobrando', () => {
        render(<DashboardOrdersVisitsAdminListItem visit={{ id: '1', ovMask: '1.1', typeCode: 'ELE', objectCode: 'SRV' } as any} />);
        expect(screen.getByText('ELE/SRV')).toBeInTheDocument();
    });

    it.each([
        ['no mesmo dia', '2026-11-19T09:32:00', '2026-11-19T14:41:00', 5.15, '19/11/2026 · 09:32 às 14:41 · 5,2 h'],
        ['em dias diferentes', '2026-11-19T22:00:00', '2026-11-20T02:00:00', 4, '19/11/2026 22:00 · até 20/11/2026 02:00 · 4,0 h'],
        ['em andamento', '2026-11-19T09:32:00', null, 0, '19/11/2026 · início às 09:32'],
        ['não iniciada', null, null, 0, 'Não iniciada'],
    ])('período da visita %s', (_label, ovStartedAt, ovEndedAt, ovDurationHours, text) => {
        const { container } = render(<DashboardOrdersVisitsAdminListItem visit={{ id: '1', ovMask: '1.1', ovStartedAt, ovEndedAt, ovDurationHours } as any} />);
        expect(container).toHaveTextContent(text);
    });

    it('visual atual: situação da OS legível também no tema claro', () => {
        render(<DashboardOrdersVisitsAdminListItem visit={{ id: '1', ovMask: '1.1', ovOStatusId: 6, ovOStatusDescription: 'SUSPENSA', ovOSuspendedReasonDescription: 'AGUARDANDO MATERIAL' } as any} />);
        for (const text of ['SUSPENSA', 'AGUARDANDO MATERIAL']) expect(screen.getByText(text).className.split(' ')).not.toContain('text-white');
    });

    describe('topo no visual novo', () => {
        const visit = {
            id: '1', ovMask: '2546.0.2026.1', typeCode: 'MEC', typeSubCode: 'COR', priorityCode: 'MD', ovOStatusId: 6, ovOStatusDescription: 'SUSPENSA',
            ovOSuspendedReasonDescription: 'AGUARDANDO MATERIAL', ovProcessingId: 5, processingDescription: 'APROVADA',
        } as any;
        const situations = () => screen.getAllByRole('listitem').map(li => li.lastElementChild!.textContent);
        beforeEach(() => { mockV2 = true; });
        afterEach(() => { mockV2 = false; });

        it('número, tipo, prioridade e situações por extenso, com o motivo da suspensão', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} />);
            expect(screen.getByText('2546.0.2026.1')).toBeInTheDocument();
            expect(screen.getByText('MEC/COR')).toBeInTheDocument();
            expect(screen.getByText('Prioridade Média')).toBeInTheDocument();
            expect(situations()).toEqual(['OS: Suspensa · Aguardando material', 'Visita: Aprovada']);
            expect(screen.getByText('Visita:')).toHaveClass('sr-only');
            expect(screen.getByText('OS:')).not.toHaveClass('sr-only');
        });

        it('sem descrição do banco usa o nome padrão; motivo só com a OS suspensa', () => {
            // O motivo antigo continua no registro: fora da suspensão, não aparece.
            render(<DashboardOrdersVisitsAdminListItem visit={{ ...visit, ovOStatusId: 5, ovOStatusDescription: undefined, ovProcessingId: 2, processingDescription: undefined }} />);
            expect(situations()).toEqual(['OS: Execução', 'Visita: Reportada']);
        });

        it('chat com mensagens aparece junto das situações; encerrado é avisado', () => {
            const { rerender } = render(<DashboardOrdersVisitsAdminListItem visit={visit} chat={{ messages: 1 }} />);
            expect(situations()).toContain('Chat: 1 mensagem');
            rerender(<DashboardOrdersVisitsAdminListItem visit={{ ...visit, chatStatus: 'closed' }} chat={{ messages: 3 }} />);
            expect(situations()).toContain('Chat: 3 mensagens · Encerrado');
        });

        it('tocar no PDF não abre a visita', () => {
            const onClick = jest.fn();
            render(<DashboardOrdersVisitsAdminListItem visit={visit} onClick={onClick} />);
            fireEvent.click(screen.getByText('pdf'));
            expect(onClick).not.toHaveBeenCalled();
            fireEvent.click(screen.getByText('2546.0.2026.1'));
            expect(onClick).toHaveBeenCalledTimes(1);
        });
    });

    describe('botão de estorno', () => {
        const approved = { id: '1', ovMask: '1.1', ovProcessingId: 5, ovCostsStatus: 'approved' } as any;
        const revertButton = () => screen.queryByRole('button', { name: 'Estornar aprovação' });

        it('aparece para quem pode estornar uma visita com custos aprovados', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={approved} canRevertFinancial />);
            expect(revertButton()).toBeInTheDocument();
        });

        it('fica dentro da caixa do total, no lugar do ícone de aprovado', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={approved} canRevertFinancial />);
            expect(screen.getByTestId('visit-costs-total')).toContainElement(revertButton());
            expect(screen.queryByTestId('visit-costs-total-icon')).toBeNull();
        });

        it('sem permissão de estorno mantém o ícone de aprovado', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={approved} />);
            expect(screen.getByTestId('visit-costs-total-icon')).toHaveTextContent('check_circle');
        });

        it.each([
            ['sem permissão', approved, false],
            ['custos rejeitados', { ...approved, ovCostsStatus: 'rejected' }, true],
            ['visita arquivada', { ...approved, isFiled: true }, true],
        ])('não aparece: %s', (_label, visit, can) => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} canRevertFinancial={can} />);
            expect(revertButton()).toBeNull();
        });
    });

    describe.each([['Novo', true], ['Atual', false]])('avaliação da visita (estilo %s)', (_style, v2) => {
        beforeEach(() => { mockV2 = v2; });
        afterEach(() => { mockV2 = false; });
        const visit = { id: '1', ovMask: '1.1', ovProcessingId: 5 } as any;
        const chip = () => screen.queryByText('Avaliação:')?.closest('li');

        it('sem avaliação, nada aparece', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} />);
            expect(chip()).toBeUndefined();
        });

        it('com requisitos não cumpridos: quantidade e pontos', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} evaluation={{ total: 5, failed: 2, points: 3 }} />);
            expect(chip()).toHaveTextContent('Avaliação: 2 de 5 não cumpridos');
            expect(chip()).toHaveAttribute('title', 'Pontuação total: 3 pontos');
        });

        it('avaliada e com tudo cumprido', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} evaluation={{ total: 5, failed: 0, points: 0 }} />);
            expect(chip()).toHaveTextContent('Avaliação: Tudo cumprido');
        });
    });

    describe('envio dos custos para análise', () => {
        const pending = { id: '1', ovMask: '1.1', ovProcessingId: 5, ovCostsStatus: 'pending' } as any;

        it.each([
            ['a enviar', pending, true, true],
            ['a enviar, sem situação gravada', { ...pending, ovCostsStatus: null }, true, true],
            ['sem permissão', pending, false, false],
            ['fora da etapa financeira', { ...pending, ovProcessingId: 3 }, true, false],
            ['já em análise', { ...pending, ovCostsStatus: 'waiting' }, true, false],
            ['custos rejeitados', { ...pending, ovCostsStatus: 'rejected' }, true, false],
            ['visita arquivada', { ...pending, isFiled: true }, true, false],
        ])('%s', (_label, visit, can, shown) => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} canSubmitCosts={can} currentUserId="3" />);
            expect(!!screen.queryByRole('button', { name: 'Enviar para análise' })).toBe(shown);
            // Com o botão, o ícone da situação sai.
            if (shown) expect(screen.queryByTestId('visit-costs-total-icon')).toBeNull();
        });
    });

    describe('detalhes de serviços e transporte', () => {
        const visit = { id: '1', ovMask: '1.1', servicesValue: 10, materialsValue: 3, vehiclesValue: 5 } as any;
        const details = () => screen.queryByTestId('costs-details');

        it('clicar em Serviços abre e recolhe, sem abrir a visita', () => {
            const onClick = jest.fn();
            render(<DashboardOrdersVisitsAdminListItem visit={visit} onClick={onClick} showCostsDetails />);
            fireEvent.click(screen.getByRole('button', { name: /serviços/i }));
            expect(details()).toHaveTextContent('services');
            fireEvent.click(screen.getByRole('button', { name: /serviços/i }));
            expect(details()).toBeNull();
            expect(onClick).not.toHaveBeenCalled();
        });

        it('abrir Transporte troca o detalhe aberto', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} showCostsDetails />);
            fireEvent.click(screen.getByRole('button', { name: /serviços/i }));
            fireEvent.click(screen.getByRole('button', { name: /transporte/i }));
            expect(details()).toHaveTextContent('vehicles');
        });

        it('clique dentro do detalhe não abre a visita', () => {
            const onClick = jest.fn();
            render(<DashboardOrdersVisitsAdminListItem visit={visit} onClick={onClick} showCostsDetails />);
            fireEvent.click(screen.getByRole('button', { name: /serviços/i }));
            fireEvent.click(details()!);
            expect(onClick).not.toHaveBeenCalled();
        });

        it.each([
            [/serviços/i, 'services'],
            [/transporte/i, 'transport'],
        ])('clicar no item abre a visita na aba certa (%s)', (box, tab) => {
            const onClick = jest.fn();
            const onOpenVisitTab = jest.fn();
            render(<DashboardOrdersVisitsAdminListItem visit={visit} onClick={onClick} showCostsDetails onOpenVisitTab={onOpenVisitTab} />);
            fireEvent.click(screen.getByRole('button', { name: box }));
            fireEvent.click(screen.getByRole('button', { name: 'item' }));
            expect(onOpenVisitTab).toHaveBeenCalledWith(tab);
            expect(onClick).not.toHaveBeenCalled();
        });

        it('reabre com o detalhe que estava aberto', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} showCostsDetails initialOpenDetails="vehicles" />);
            expect(details()).toHaveTextContent('vehicles');
        });

        it('avisa a tela quando o detalhe abre, troca ou fecha', () => {
            const onOpenDetailsChange = jest.fn();
            render(<DashboardOrdersVisitsAdminListItem visit={visit} showCostsDetails onOpenDetailsChange={onOpenDetailsChange} />);
            fireEvent.click(screen.getByRole('button', { name: /serviços/i }));
            fireEvent.click(screen.getByRole('button', { name: /transporte/i }));
            fireEvent.click(screen.getByRole('button', { name: /transporte/i }));
            expect(onOpenDetailsChange.mock.calls).toEqual([['services'], ['vehicles'], [null]]);
        });

        it('item de material abre o relatório do ativo', () => {
            const onClick = jest.fn();
            const onOpenAssetReport = jest.fn();
            render(<DashboardOrdersVisitsAdminListItem visit={visit} onClick={onClick} showCostsDetails onOpenAssetReport={onOpenAssetReport} />);
            fireEvent.click(screen.getByRole('button', { name: /materiais/i }));
            expect(details()).toHaveTextContent('materials');
            fireEvent.click(screen.getByRole('button', { name: 'item' }));
            expect(onOpenAssetReport).toHaveBeenCalledWith('44');
            expect(onClick).not.toHaveBeenCalled();
        });

        it('sem showCostsDetails as caixas não são clicáveis', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} />);
            expect(screen.queryByRole('button', { name: /serviços/i })).toBeNull();
        });
    });

    describe('aprovar ou rejeitar no total em análise', () => {
        const waiting = { id: '1', ovMask: '1.1', ovProcessingId: 5, ovCostsStatus: 'waiting' } as any;
        const menu = () => screen.queryByRole('button', { name: 'Aprovar ou rejeitar custos' });

        it('quem aprova vê o menu no lugar do ícone de análise', () => {
            render(<DashboardOrdersVisitsAdminListItem visit={waiting} canDecideFinancial currentUserId="3" />);
            expect(screen.getByTestId('visit-costs-total')).toContainElement(menu());
            expect(screen.queryByTestId('visit-costs-total-icon')).toBeNull();
        });

        it.each([
            ['sem permissão', waiting, false],
            ['custos aprovados', { ...waiting, ovCostsStatus: 'approved' }, true],
            ['visita arquivada', { ...waiting, isFiled: true }, true],
        ])('não aparece: %s', (_label, visit, can) => {
            render(<DashboardOrdersVisitsAdminListItem visit={visit} canDecideFinancial={can} currentUserId="3" />);
            expect(menu()).toBeNull();
        });
    });

    describe('destaque do card aberto', () => {
        const visit = { id: '1', ovMask: '1.1' } as any;
        const card = (container: HTMLElement) => container.querySelector('#visit-admin-item-1') as HTMLElement;

        it('card da visita aberta fica com a borda destacada', () => {
            const { container } = render(<DashboardOrdersVisitsAdminListItem visit={visit} isHighlighted />);
            expect(card(container)).toHaveAttribute('data-highlighted', 'true');
            expect(card(container).className).toMatch(/\bring-2\b/);
        });

        it('sem destaque, sem borda', () => {
            const { container } = render(<DashboardOrdersVisitsAdminListItem visit={visit} />);
            expect(card(container)).not.toHaveAttribute('data-highlighted');
            expect(card(container).className).not.toMatch(/(^|\s)ring-2\b/);
        });
    });
});

