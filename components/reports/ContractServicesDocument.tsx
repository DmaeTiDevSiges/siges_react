import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { formatDateInBrazil } from '../../utils/formatters';
import { sortContractServicesByCode } from '../../utils/contractServiceSort';
import type { Contract, ContractService } from '../../types';

const styles = StyleSheet.create({
    page: { padding: 30, paddingBottom: 45, fontSize: 9, fontFamily: 'Helvetica' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, borderBottom: '2px solid #1A365D', paddingBottom: 5 },
    headerText: { flex: 1, paddingRight: 10 },
    logo: { width: 50, height: 50 },
    provider: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    providerLogo: { height: 36, maxWidth: 110, objectFit: 'contain', objectPosition: 'left', marginRight: 6 },
    title: { fontSize: 16, fontWeight: 'bold', color: '#1A365D' },
    subtitle: { fontSize: 10, color: '#666', marginTop: 4 },
    row: { flexDirection: 'row', borderBottom: '1px solid #E2E8F0', paddingVertical: 5, paddingHorizontal: 4 },
    head: { backgroundColor: '#F7FAFC', fontWeight: 'bold', color: '#2D3748' },
    cell: { fontSize: 8, color: '#4A5568', paddingRight: 4 },
    right: { textAlign: 'right' },
    total: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#EBF5FB', padding: 6 },
    totalText: { fontSize: 10, fontWeight: 'bold', color: '#1A365D' },
    footer: { position: 'absolute', bottom: 20, left: 30, right: 30, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#A0AEC0', borderTop: '2px solid #1A365D', paddingTop: 8 },
});

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const decimal = (value: number, digits: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const columns: { title: string; width: string; right?: boolean; value: (s: ContractService) => string }[] = [
    { title: 'Código', width: '11%', value: s => s.serviceCode || 'S/C' },
    { title: 'Serviço', width: '37%', value: s => s.serviceDescription || '—' },
    { title: 'Un.', width: '6%', value: s => s.serviceUnit || '—' },
    { title: 'Valor unit.', width: '12%', right: true, value: s => money(s.valueUnit) },
    { title: 'A/D', width: '8%', right: true, value: s => decimal(s.discount, 4) },
    { title: 'Qte prevista', width: '11%', right: true, value: s => decimal(s.amount, 2) },
    { title: 'Total previsto', width: '15%', right: true, value: s => money(s.valueTotal) },
];

interface ContractServicesDocumentProps {
    contract: Contract;
    services: ContractService[];
    logoBase64?: string;
    /** Logo da empresa prestadora, à esquerda abaixo do título. */
    providerLogoBase64?: string;
}

/** Serviços previstos do contrato, na ordem do código (1.1.2 antes de 1.1.10). */
export const ContractServicesDocument: React.FC<ContractServicesDocumentProps> = ({ contract, services, logoBase64, providerLogoBase64 }) => {
    const title = `Serviços do contrato ${contract.code || ''}`.trim();
    const subtitle = [contract.providerCompanyName, contract.rawDescription || contract.description].filter(Boolean).join(' — ');
    const sorted = sortContractServicesByCode(services);
    const total = services.reduce((sum, s) => sum + s.valueTotal, 0);

    return (
        <Document title={title}>
            <Page size="A4" orientation="landscape" style={styles.page}>
                <View style={styles.header} fixed>
                    <View style={styles.headerText}>
                        <Text style={styles.title}>{title}</Text>
                        <View style={styles.provider}>
                            {providerLogoBase64 ? <Image src={providerLogoBase64} style={styles.providerLogo} /> : null}
                            <View style={{ flex: 1 }}>
                                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                                <Text style={styles.subtitle}>{`${services.length} serviço(s)`}</Text>
                            </View>
                        </View>
                    </View>
                    {logoBase64 ? <Image src={logoBase64} style={styles.logo} /> : null}
                </View>
                <View style={[styles.row, styles.head]} fixed>
                    {columns.map(c => <Text key={c.title} style={[styles.cell, { width: c.width }, c.right ? styles.right : {}]}>{c.title}</Text>)}
                </View>
                {sorted.map(s => (
                    <View key={s.id} style={styles.row} wrap={false}>
                        {columns.map(c => <Text key={c.title} style={[styles.cell, { width: c.width }, c.right ? styles.right : {}]}>{c.value(s)}</Text>)}
                    </View>
                ))}
                <View style={styles.total} wrap={false}>
                    <Text style={styles.totalText}>Total previsto</Text>
                    <Text style={styles.totalText}>{money(total)}</Text>
                </View>
                <View style={styles.footer} fixed>
                    <Text>Gerado em {formatDateInBrazil(new Date(), 'dateTime')}</Text>
                    <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
                </View>
            </Page>
        </Document>
    );
};
