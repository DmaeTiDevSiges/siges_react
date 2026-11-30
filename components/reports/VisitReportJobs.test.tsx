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
