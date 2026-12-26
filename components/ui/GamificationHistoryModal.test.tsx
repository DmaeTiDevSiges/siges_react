import React from 'react';
import { render, screen } from '@testing-library/react';

const getTeamRanking = jest.fn();
jest.mock('../../services/dataService', () => ({
    dataService: {
        getTeamRanking: (...a: unknown[]) => getTeamRanking(...a),
        getVisitScores: async () => [],
    },
}));

import { GamificationHistoryModal } from './GamificationHistoryModal';

describe('GamificationHistoryModal', () => {
    it('escreve o título e o aviso de lista vazia com acento', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        getTeamRanking.mockRejectedValue(new Error('sem rede'));
        render(<GamificationHistoryModal isOpen onClose={() => undefined} departmentId="D1" teamId="T1" />);

        expect(await screen.findByText('Nenhum dado encontrado nos últimos 6 meses')).toBeInTheDocument();
        expect(screen.getByText('Histórico da Equipe')).toBeInTheDocument();
        logged.mockRestore();
    });
});
