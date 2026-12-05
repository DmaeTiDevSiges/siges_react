import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { formatDateInBrazil } from '../../utils/formatters';
import { entryTotal, invoiceValue, monthLabel } from '../../utils/invoiceReport';
import { STATUS_LABEL } from '../../views/Settings/Materials/Invoices/format';
import type { MaterialInvoice } from '../../types';

const styles = StyleSheet.create({
    page: { padding: 30, paddingBottom: 45, fontSize: 9, fontFamily: 'Helvetica' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, borderBottom: '2px solid #1A365D', paddingBottom: 5 },
    logo: { width: 50, height: 50 },
    title: { fontSize: 16, fontWeight: 'bold', color: '#1A365D' },
    subtitle: { fontSize: 10, color: '#666', marginTop: 4 },
    row: { flexDirection: 'row', borderBottom: '1px solid #E2E8F0', paddingVertical: 5, paddingHorizontal: 4 },
    head: { backgroundColor: '#F7FAFC', fontWeight: 'bold', color: '#2D3748' },
    cell: { fontSize: 8, color: '#4A5568', paddingRight: 4 },
    right: { textAlign: 'right' },
    item: { fontSize: 7, color: '#718096', marginTop: 2 },
    total: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#EBF5FB', padding: 6 },
    totalText: { fontSize: 10, fontWeight: 'bold', color: '#1A365D' },
    footer: { position: 'absolute', bottom: 20, left: 30, right: 30, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#A0AEC0', borderTop: '2px solid #1A365D', paddingTop: 8 },
});

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const widths = ['12%', '12%', '26%', '18%', '16%', '16%'];
const titles = ['NF', 'Emissão', 'Fornecedor', 'Almoxarifado', 'Situação', 'Valor'];

export const MaterialInvoicesDocument: React.FC<{ invoices: MaterialInvoice[]; month: string; logoBase64?: string }> = ({ invoices, month, logoBase64 }) => {
    const title = `NFs de entrada — ${monthLabel(month)}`;
    return (
        <Document title={title}>
            <Page size="A4" orientation="landscape" style={styles.page}>
                <View style={styles.header} fixed>
                    <View>
                        <Text style={styles.title}>{title}</Text>
                        <Text style={styles.subtitle}>{`${invoices.length} NF(s)`}</Text>
                    </View>
                    {logoBase64 ? <Image src={logoBase64} style={styles.logo} /> : null}
                </View>
                <View style={[styles.row, styles.head]} fixed>
                    {titles.map((t, i) => <Text key={t} style={[styles.cell, { width: widths[i] }, i === 5 ? styles.right : {}]}>{t}</Text>)}
                </View>
                {invoices.map(n => (
                    <View key={n.id} style={{ borderBottom: '1px solid #E2E8F0', paddingBottom: 4 }} wrap={false}>
                        <View style={{ flexDirection: 'row', paddingTop: 5, paddingHorizontal: 4 }}>
                            <Text style={[styles.cell, { width: widths[0] }]}>{n.number}</Text>
                            <Text style={[styles.cell, { width: widths[1] }]}>{formatDateInBrazil(n.issuedAt, 'date')}</Text>
                            <Text style={[styles.cell, { width: widths[2] }]}>{n.supplierName || '—'}</Text>
                            <Text style={[styles.cell, { width: widths[3] }]}>{n.warehouseName}</Text>
                            <Text style={[styles.cell, { width: widths[4] }]}>{STATUS_LABEL[n.status]}</Text>
                            <Text style={[styles.cell, styles.right, { width: widths[5] }]}>{money(invoiceValue(n))}</Text>
                        </View>
                        {n.items.map((i, index) => (
                            <View key={i.id || index} style={{ flexDirection: 'row', paddingHorizontal: 4 }}>
                                <Text style={[styles.item, { width: '84%', paddingLeft: '12%' }]}>{`${i.materialDescription || 'Material'} — ${i.quantity.toLocaleString('pt-BR')} × ${money(i.unitPrice)}`}</Text>
                                <Text style={[styles.item, styles.right, { width: '16%' }]}>{money(i.quantity * i.unitPrice)}</Text>
                            </View>
                        ))}
                    </View>
                ))}
                <View style={styles.total} wrap={false}>
                    <Text style={styles.totalText}>Total com entrada realizada</Text>
                    <Text style={styles.totalText}>{money(entryTotal(invoices))}</Text>
                </View>
                <View style={styles.footer} fixed>
                    <Text>Gerado em {formatDateInBrazil(new Date(), 'dateTime')}</Text>
                    <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
                </View>
            </Page>
        </Document>
    );
};
