import { buildNoticeWhatsAppMessage } from './appNoticeWhatsAppMessage';
import { buildNoticeMoExtraShifts } from '../../utils/appNoticeMoExtra';
import type { NoticeWorker, NoticeWorkerPeriod } from '../../types';

const notice = {
    title: ' CHUVAS INTENSAS ',
    message: 'Alerta de chuvas intensas.',
    startDate: '2026-12-18T18:00:00',
    endDate: '2026-12-19T13:00:00',
    categoryLabel: 'Meteorológico',
    severityLabel: 'Informativo',
};

const period: NoticeWorkerPeriod = {
    id: 11, noticeId: 1, label: '18/12/2026, 19:14 às 19/12/2026, 07:00',
    startDate: '2026-12-18T19:14:00', endDate: '2026-12-19T07:00:00',
    positionIndex: 0, createdAt: '', updatedAt: '',
};

const worker = (id: number, unit: string, amount: number, systemParentId = 7): NoticeWorker => ({
    id, noticeId: 1, companyId: 5, unitId: id, workersExtraAmount: amount, workersPeriodId: 11,
    unitSystemParentId: systemParentId, unitDescription: unit, companyName: 'Cootravipa',
    createdAt: '', updatedAt: '',
});

describe('buildNoticeWhatsAppMessage', () => {
    it('monta título, texto, etiquetas e vigência', () => {
        const text = buildNoticeWhatsAppMessage(notice);
        expect(text).toBe([
            '⚠️ *CHUVAS INTENSAS*',
            '',
            'Alerta de chuvas intensas.',
            '',
            '🏷️ Meteorológico · Informativo',
            '🗓️ Vigência: 18/12/2026, 18:00 a 19/12/2026, 13:00',
        ].join('\n'));
    });

    it('inclui as escalas de MO Extra com empresas e unidades (só do sistema do aviso)', () => {
        const shifts = buildNoticeMoExtraShifts(
            [period],
            [worker(1, 'EBAP 10', 1), worker(2, 'EBAP 05', 1), worker(3, 'Fora', 9, 99)],
            [7],
            new Date('2026-12-20T00:00:00-03:00').getTime()
        );
        const text = buildNoticeWhatsAppMessage(notice, shifts);
        expect(text).toContain([
            '👷 *Mão de obra extra*',
            '',
            '*18/12/2026, 19:14 às 19/12/2026, 07:00*',
            '*Cootravipa*: 2 MO Extra',
            '• EBAP 05: 1',
            '• EBAP 10: 1',
        ].join('\n'));
        expect(text).not.toContain('Fora');
    });
});
