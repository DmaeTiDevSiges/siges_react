import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('../../../hooks/useTeamConflicts', () => ({ useTeamConflicts: () => () => undefined }));
jest.mock('../../reports/VisitReportPDFButton', () => ({ VisitReportPDFButton: () => <span>pdf</span> }));
jest.mock('../../../hooks/useJobDirectory', () => ({
    useJobDirectory: () => ({
        jobs: [{ id: '3', code: 'ELT', description: 'Eletricista' }],
        userJobs: {},
    }),
}));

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
});
