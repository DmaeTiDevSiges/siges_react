// Texto do aviso para colar num grupo de WhatsApp (função pura, sem banco).
// Formatação do WhatsApp: *negrito*.
import type { SystemNotice } from '../../types';
import type { NoticeMoExtraShift } from '../../utils/appNoticeMoExtra';
import { formatDateInBrazil } from '../../utils/formatters';

const DATE_TIME: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
};

const formatDateTime = (value: string) => formatDateInBrazil(value, 'dateTime', 'pt-BR', DATE_TIME);

const clean = (value?: string) => (value || '').trim();

export const buildNoticeWhatsAppMessage = (
    notice: Pick<SystemNotice, 'title' | 'message' | 'startDate' | 'endDate' | 'categoryLabel' | 'severityLabel'>,
    shifts: NoticeMoExtraShift[] = []
): string => {
    const lines: string[] = [`⚠️ *${clean(notice.title)}*`];

    if (clean(notice.message)) lines.push('', clean(notice.message));

    const tags = [notice.categoryLabel, notice.severityLabel].map(clean).filter(Boolean).join(' · ');
    if (tags) lines.push('', `🏷️ ${tags}`);

    if (notice.startDate && notice.endDate) {
        lines.push(`🗓️ Vigência: ${formatDateTime(notice.startDate)} a ${formatDateTime(notice.endDate)}`);
    }

    if (shifts.length > 0) {
        lines.push('', '👷 *Mão de obra extra*');
        shifts.forEach((shift) => {
            lines.push('', `*${clean(shift.period.label) || 'Escala'}*${shift.isCurrent ? ' (vigente)' : ''}`);
            shift.companies.forEach((company) => {
                lines.push(`*${company.name}*: ${company.total} MO Extra`);
                company.units.forEach((unit) => lines.push(`• ${unit.name}: ${unit.amount}`));
            });
        });
    }

    return lines.join('\n');
};
