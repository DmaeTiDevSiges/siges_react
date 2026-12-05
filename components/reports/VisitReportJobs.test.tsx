import { render, screen } from '@testing-library/react';

jest.mock('@react-pdf/renderer', () => require('../../tests/reactPdfStub'));

import { VisitReportDocument, VisitReportData } from './VisitReportDocument';

const data = (visit: Partial<VisitReportData['visit']>, team: VisitReportData['team']): VisitReportData => ({
    visit: { id: '1', ...visit }, team, vehicles: [], services: [], assets: [],
});

describe('Relatório de visita — cargos', () => {
    it('equipe com o código entre parênteses, líder e aprovações com o cargo', () => {
        render(<VisitReportDocument data={data(
            { leaderName: 'João', leaderJobCode: 'LID', approvedUserNameShort: 'Marcos', approvedUserJob: 'Coordenador de Operações' },
            [{ id: '1', userName: 'João', jobCode: 'LID' }, { id: '2', userName: 'Maria', jobCode: 'TEC-II' }],
        )} />);
        expect(screen.getByText('João (LID), Maria (TEC-II)')).toBeInTheDocument();
        expect(screen.getByText('LID')).toBeInTheDocument();
        expect(screen.getByText('João')).toBeInTheDocument();
        expect(screen.getByText('Coordenador de Operações')).toBeInTheDocument();
    });

    it('sem cargos não há parênteses nem linhas vazias', () => {
        render(<VisitReportDocument data={data({ leaderName: 'João' }, [{ id: '1', userName: 'João' }, { id: '2', userName: 'Maria' }])} />);
        expect(screen.getByText('João, Maria')).toBeInTheDocument();
        expect(screen.getByText('João')).toBeInTheDocument();
    });
});

describe('Relatório de visita — observações', () => {
    it('mostra as observações dos serviços e dos materiais', () => {
        render(<VisitReportDocument data={{
            ...data({}, []),
            services: [{ id: '1', serviceDescription: 'Torno', comments: 'NF 77 - Prestador ACME' }],
            assets: [{ id: '2', materials: [{ description: 'Cabo', comments: 'NF 88 - Fornecedor Y' }] }],
        }} />);
        expect(screen.getByText('NF 77 - Prestador ACME')).toBeInTheDocument();
        expect(screen.getByText('NF 88 - Fornecedor Y')).toBeInTheDocument();
    });
});

describe('Relatório de visita — registrador e alertas', () => {
    const withAsset = (asset: Partial<VisitReportData['assets'][number]>) =>
        render(<VisitReportDocument data={{ ...data({}, []), assets: [{ id: '2', ...asset }] }} />);

    it('mostra as marcações do registrador e a diferença', () => {
        withAsset({ hasRecorder: true, beforeRecorder: 1000, afterRecorder: 1012.5 });
        expect(screen.getByText('Antes: 1.000 | Depois: 1.012,5 | Dif.: 12,5')).toBeInTheDocument();
    });

    it('ativo sem registrador não mostra o quadro', () => {
        withAsset({ hasRecorder: false, beforeRecorder: 5 });
        expect(screen.queryByText(/Registrador/)).not.toBeInTheDocument();
    });

    it('lista os alertas concluídos', () => {
        withAsset({ completedAlerts: [{ id: '1', description: 'Trocar correia', orderTypeName: 'Corretiva', priorityName: 'Alta' }] });
        expect(screen.getByText('Alertas concluídos')).toBeInTheDocument();
        expect(screen.getByText('• Trocar correia (Corretiva · Alta)')).toBeInTheDocument();
    });
});

describe('Relatório de visita — origem dos materiais', () => {
    it('mostra fornecedor e NF abaixo da descrição do material', () => {
        render(<VisitReportDocument data={{
            ...data({}, []),
            assets: [{ id: '2', materials: [{ description: 'Rolamento 6310', originLines: ['Ferramentas Gerais · NF 123456'] }] }],
        }} />);
        expect(screen.getByText('Ferramentas Gerais · NF 123456')).toBeInTheDocument();
    });
});
