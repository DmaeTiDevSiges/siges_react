import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { DailyCell, DailySummary } from '../../utils/dailyAvailability';
import { formatDateInBrazil } from '../../utils/formatters';

const COLORS = {
    primary: '#003B71', white: '#FFFFFF', border: '#D1D5DB', text: '#1F2937', muted: '#6B7280', total: '#EBF5FB',
    good: '#DCFCE7', warning: '#FEF3C7', bad: '#FEE2E2',
};

const styles = StyleSheet.create({
    page: { paddingTop: 24, paddingBottom: 40, paddingHorizontal: 24, fontFamily: 'Helvetica', color: COLORS.text, backgroundColor: COLORS.white },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: COLORS.primary },
    title: { fontSize: 14, fontWeight: 'bold', color: COLORS.primary },
    subtitle: { marginTop: 3, fontSize: 8, color: COLORS.muted },
    logo: { width: 30, height: 30 },
    summary: { marginBottom: 8, fontSize: 9 },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 18, paddingHorizontal: 3, borderBottomWidth: 0.5, borderBottomColor: COLORS.border },
    head: { backgroundColor: COLORS.primary, color: COLORS.white, fontWeight: 'bold' },
    total: { backgroundColor: COLORS.total, fontWeight: 'bold' },
    unit: { width: '17%', paddingVertical: 3, paddingRight: 4, fontSize: 7 },
    day: { textAlign: 'center', fontSize: 6, paddingVertical: 4 },
    average: { width: '5%', textAlign: 'right', fontSize: 7, fontWeight: 'bold' },
    legend: { marginTop: 8, fontSize: 7, color: COLORS.muted, lineHeight: 1.4 },
    footer: { position: 'absolute', bottom: 16, left: 24, right: 24, flexDirection: 'row', justifyContent: 'space-between', paddingTop: 5, borderTopWidth: 1, borderTopColor: COLORS.border, fontSize: 6, color: COLORS.muted },
});

const toneOf = (percentage: number) => (percentage <= 50 ? COLORS.bad : percentage < 85 ? COLORS.warning : COLORS.good);
const cellText = (cell: DailyCell) => (cell.percentage === null
    ? '-'
    : `${cell.isEstimated ? '~' : ''}${cell.percentage}${cell.isCarried ? "'" : ''}${cell.isPartial ? '*' : ''}`);

interface DailyAvailabilityDocumentProps {
    summary: DailySummary;
    sectorName: string;
    /** "12/2026" */
    monthLabel: string;
    /** Filtro ativo ('' = setor inteiro). */
    scopeLabel?: string;
    logoBase64?: string;
}

export const DailyAvailabilityDocument = ({ summary, sectorName, monthLabel, scopeLabel, logoBase64 }: DailyAvailabilityDocumentProps) => {
    const dayWidth = `${78 / Math.max(summary.days.length, 1)}%`;
    const row = (key: string, description: string, cells: DailyCell[], average: number | null, isTotal = false) => (
        <View key={key} style={isTotal ? [styles.row, styles.total] : styles.row} wrap={false}>
            <Text style={styles.unit}>{description}</Text>
            {cells.map(cell => (
                <Text key={cell.day} style={[styles.day, { width: dayWidth }, cell.percentage === null ? {} : { backgroundColor: toneOf(cell.percentage) }]}>
                    {cellText(cell)}
                </Text>
            ))}
            <Text style={styles.average}>{average === null ? '-' : `${average}%`}</Text>
        </View>
    );

    return (
        <Document title={`Disponibilidade diária - ${sectorName} - ${monthLabel}`}>
            <Page size="A4" orientation="landscape" style={styles.page}>
                <View style={styles.header} fixed>
                    <View>
                        <Text style={styles.title}>Histórico diário de disponibilidade</Text>
                        <Text style={styles.subtitle}>{sectorName} · {monthLabel}{scopeLabel ? ` · ${scopeLabel}` : ''}</Text>
                    </View>
                    {logoBase64 ? <Image src={logoBase64} style={styles.logo} /> : null}
                </View>
                <Text style={styles.summary}>
                    Média do mês: {summary.average ?? '-'}%
                    {summary.best ? `   |   Melhor dia: ${formatDateInBrazil(summary.best.day, 'date')} (${summary.best.percentage}%)` : ''}
                    {summary.worst ? `   |   Pior dia: ${formatDateInBrazil(summary.worst.day, 'date')} (${summary.worst.percentage}%)` : ''}
                </Text>
                <View style={[styles.row, styles.head]} fixed>
                    <Text style={styles.unit}>Unidade</Text>
                    {summary.days.map(d => <Text key={d.day} style={[styles.day, { width: dayWidth }]}>{d.day.slice(8, 10)}</Text>)}
                    <Text style={styles.average}>Média</Text>
                </View>
                {row('sector', 'Unidades', summary.days, summary.average, true)}
                {summary.units.map(u => row(u.unitId, u.description, u.cells, u.average))}
                <Text style={styles.legend} wrap={false}>
                    Valores em %.  ' sem informe novo no dia, vale a última situação   |   ~ estimado com o primeiro peso registrado   |   * parcial, dia em andamento   |   - sem dados.
                    {'\n'}Percentual pelo peso de cada ativo no fim do dia; pode diferir do cartão do painel.
                </Text>
                <View style={styles.footer} fixed>
                    <Text>Gerado em {formatDateInBrazil(new Date(), 'dateTime', 'pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</Text>
                    <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
                </View>
            </Page>
        </Document>
    );
};
