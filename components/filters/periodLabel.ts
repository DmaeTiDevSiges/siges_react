import { getBrazilDateInputValue } from '../../utils/formatters';

/** Período (datas AAAA-MM-DD) em texto curto; o ano só aparece quando não é o atual. */
export function formatPeriodLabel(start: string, end: string, currentYear = Number(getBrazilDateInputValue().slice(0, 4))): string {
    if (!start || !end) return 'Escolher';
    const showYear = [start, end].some(date => Number(date.slice(0, 4)) !== currentYear);
    const format = (date: string) => {
        const [year, month, day] = date.split('-');
        return `${day}/${month}${showYear ? `/${year.slice(2)}` : ''}`;
    };
    return start === end ? format(start) : `${format(start)} a ${format(end)}`;
}
