import React from 'react';
import type { VisitEvaluationSummary } from '../../../types';
import { SituationChip, TONES } from '../../ui/RecordCardHeader';

/** Resultado da avaliação da visita no cartão: verde com tudo cumprido, vermelho com pendência. */
export const VisitEvaluationChip: React.FC<{ evaluation: VisitEvaluationSummary }> = ({ evaluation: { total, failed, points } }) => (
    <SituationChip
        subject="Avaliação"
        situation={{
            icon: 'rate_review',
            label: failed > 0 ? `${failed} de ${total} não ${failed === 1 ? 'cumprido' : 'cumpridos'}` : 'Tudo cumprido',
            ...(failed > 0 ? TONES.red : TONES.green),
        }}
        title={`Pontuação total: ${points} ${points === 1 ? 'ponto' : 'pontos'}`}
    />
);
