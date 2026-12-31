import React from 'react';
import { formatDateInBrazil } from '../../utils/formatters';
import type { ReportChatMessage } from '../../utils/visitReportChat';
import { nameWithCode } from '../../utils/companyJobs';

import { Document, Page, Text, View, StyleSheet, Image, Font } from '@react-pdf/renderer';

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const C = {
    black: '#000000',
    gray: '#333333',
    lightGray: '#999991',
    white: '#FFFFFF',
    border: '#000000',
    divider: '#000000',
    primary: '#003B71', // Blue from Image 1
    footerText: '#A0B4CC', // Light blue-gray from footer image
};

const fmtReading = (v?: number | null) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));

/** Leituras do registrador do ativo (antes, depois e diferença). */
const fmtRecorderLine = (before?: number | null, after?: number | null) => {
    const diff = before != null && after != null ? Number(after) - Number(before) : null;
    return `Antes: ${fmtReading(before)}  |  Depois: ${fmtReading(after)}${diff != null ? `  |  Dif.: ${fmtReading(diff)}` : ''}`;
};

const styles = StyleSheet.create({
    page: {
        paddingTop: 82,
        paddingBottom: 260, // Increased to fit signatures + approval + footer at the bottom
        paddingHorizontal: 40,
        fontSize: 8,
        fontType: 'Helvetica',
        color: C.black,
        backgroundColor: C.white,
    },

    // ── Header ──────────────────────────────────────────────────────────────
    headerContainer: {
        marginBottom: 2,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 3,
    },
    title: {
        fontSize: 16,
        fontWeight: 'bold',
        color: C.primary,
    },
    subtitle: {
        fontSize: 8,
        color: '#666666',
        marginTop: 2,
    },
    headerLine: {
        borderBottomWidth: 2,
        borderBottomColor: C.primary,
        width: '100%',
        marginTop: 2,
    },
    logo: { width: 35, height: 35 },

    // ── Metadata Section ────────────────────────────────────────────────────
    metaSection: {
        flexDirection: 'row',
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: C.primary,
        paddingVertical: 6,
        marginBottom: 8,
        gap: 20
    },
    metaCol: {
        flex: 1,
    },
    metaRow: {
        flexDirection: 'row',
        marginBottom: 3,
    },
    metaLabel: {
        width: 75,
        fontWeight: 'bold',
        fontSize: 7.5,
        color: C.primary,
    },
    metaValue: {
        flex: 1,
        fontSize: 8,
        color: '#444444',
    },

    // ── Section ──────────────────────────────────────────────────────────────
    section: { marginTop: 5 },
    sectionHeader: {
        borderBottomWidth: 1.5,
        borderBottomColor: C.primary,
        marginBottom: 5,
        paddingBottom: 2,
    },
    sectionTitle: {
        fontSize: 10,
        fontWeight: 'bold',
        color: C.primary,
        backgroundColor: '#F7FAFC',
        paddingVertical: 3,
        paddingHorizontal: 6,
        borderRadius: 2,
        marginBottom: 2,
        borderLeftWidth: 3,
        borderLeftColor: C.primary,
    },

    // ── Tables ───────────────────────────────────────────────────────────────
    table: {
        marginBottom: 10
    },
    tableRowHead: {
        flexDirection: 'row',
        borderBottomWidth: 1.5,
        borderBottomColor: C.primary,
        paddingVertical: 3
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 0.5,
        borderBottomColor: '#AAAAAA',
        borderStyle: 'dashed' as any,
        paddingVertical: 4
    },
    tableRowLast: {
        flexDirection: 'row',
        paddingVertical: 4
    },
    thCell: {
        fontSize: 8,
        fontWeight: 'bold',
        color: C.primary
    },
    tdCell: {
        fontSize: 8
    },
    tdCellRight: {
        fontSize: 8,
        textAlign: 'right'
    },
    tdOrigin: {
        fontSize: 6.5,
        color: '#718096',
        marginTop: 1
    },
    tdNote: {
        fontSize: 7,
        fontStyle: 'italic',
        marginTop: 1
    },

    // ── Asset Section (Atividades Realizadas) ───────────────────────────────
    assetHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderBottomWidth: 1,
        borderBottomColor: C.black,
        paddingVertical: 2,
        marginBottom: 2,
    },
    assetTitle: { fontSize: 9, fontWeight: 'bold' },
    assetId: { fontSize: 9, fontWeight: 'bold' },

    assetCompareRow: {
        flexDirection: 'row',
        gap: 0,
    },
    compareCol: {
        flex: 1,
    },
    compareTitle: {
        fontSize: 8.5,
        fontWeight: 'bold',
        borderBottomWidth: 1,
        borderBottomColor: C.primary,
        marginBottom: 4,
        marginRight: 10
    },

    // ── Photos In-Cell ───────────────────────────────────────────────────────
    photoGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 5,
        marginTop: 5,
        flexShrink: 0,
    },
    photoWrapper: {
        alignItems: 'center',
        width: 80,
        height: 85,
        flexShrink: 0,
    },
    photo: {
        width: 75,
        height: 75,
        borderRadius: 4,
        flexShrink: 0,
    },
    compareComments: {
        fontSize: 8.5,
        marginTop: 6,
        color: '#333333',
        fontStyle: 'italic',
        lineHeight: 1.3,
        paddingRight: 10
    },
    photoCaption: {
        fontSize: 6,
        marginTop: 2,
        color: '#666666',
        fontWeight: 'bold',
        textAlign: 'center',
    },

    // ── Approval Section (Fixed at bottom) ──────────────────────────────────
    approvalSection: {
        position: 'absolute',
        bottom: 55,
        left: 40,
        right: 40,
        flexDirection: 'row',
        borderTopWidth: 1,
        borderTopColor: C.border,
    },
    approvalCol: {
        flex: 1,
        paddingVertical: 4,
        paddingHorizontal: 6,
    },
    approvalLabel: {
        fontSize: 7.5,
        fontWeight: 'bold',
    },
    approvalValue: {
        fontSize: 7,
        color: C.gray,
    },

    // ── Footer ───────────────────────────────────────────────────────────────
    footer: {
        position: 'absolute',
        bottom: 30,
        left: 40,
        right: 40,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderTopWidth: 2.5,
        borderTopColor: C.primary,
        paddingTop: 8,
    },
    footerText: {
        fontSize: 7,
        color: C.footerText,
        fontFamily: 'Helvetica',
    },

    // ── Checklist Section ──────────────────────────────────────────────────
    checklistContainer: {
        marginTop: 5,
        borderWidth: 1,
        borderColor: '#EEEEEE',
        borderRadius: 4,
        overflow: 'hidden',
    },
    checklistRowHead: {
        flexDirection: 'row',
        backgroundColor: '#F8FAFC',
        borderBottomWidth: 1,
        borderBottomColor: '#EEEEEE',
        paddingVertical: 4,
        paddingHorizontal: 6,
    },
    checklistSectionRow: {
        backgroundColor: '#F1F5F9',
        paddingVertical: 3,
        paddingHorizontal: 6,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    checklistSectionText: {
        fontSize: 7,
        fontWeight: 'bold',
        color: '#475569',
        textTransform: 'uppercase',
    },
    checklistRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: '#EEEEEE',
        paddingVertical: 4,
        paddingHorizontal: 6,
        alignItems: 'center',
    },
    checklistCellDesc: { flex: 1, fontSize: 7, color: '#334155' },
    checklistCellStatus: { width: 40, textAlign: 'center' },
    checklistCellComment: { width: 100, fontSize: 6, color: '#64748b', fontStyle: 'italic', marginLeft: 10 },
    
    // ── Checklist Layout (Cards) ──────────────────────────────────────────
    checklistHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginTop: 10,
        marginBottom: 4,
        paddingHorizontal: 4,
    },
    planTitle: { fontSize: 9, fontWeight: 'bold', color: C.primary },
    planCode: { fontSize: 7, color: '#64748B', marginTop: 1 },
    planProgress: { fontSize: 8, fontWeight: 'bold', color: C.primary },

    activityCard: {
        marginBottom: 6,
        padding: 6,
        backgroundColor: '#FFFFFF',
        borderRadius: 4,
        borderWidth: 1,
        borderColor: '#EEEEEE',
    },
    activityHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 4,
    },
    activityDesc: { flex: 1, fontSize: 8, fontWeight: 'bold', color: '#1E293B' },
    activityStatus: { fontSize: 7, fontWeight: 'bold', marginLeft: 10 },
    
    activityComment: {
        fontSize: 7,
        color: '#475569',
        backgroundColor: '#F8FAFC',
        padding: 4,
        borderRadius: 2,
        marginTop: 4,
        borderLeftWidth: 2,
        borderLeftColor: '#E2E8F0',
    },
    activityImages: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 6,
        gap: 4,
    },
    activityImage: {
        width: 80,
        height: 60,
        borderRadius: 2,
    },
    
    badgeOk: {
        fontSize: 6,
        fontWeight: 'black',
        color: '#059669',
        backgroundColor: '#ECFDF5',
        paddingHorizontal: 4,
        paddingVertical: 1,
        borderRadius: 2,
        textAlign: 'center',
    },
    badgeNotOk: {
        fontSize: 6,
        fontWeight: 'black',
        color: '#DC2626',
        backgroundColor: '#FEF2F2',
        paddingHorizontal: 4,
        paddingVertical: 1,
        borderRadius: 2,
        textAlign: 'center',
    },
    badgeNull: {
        fontSize: 6,
        fontWeight: 'black',
        color: '#94A3B8',
        backgroundColor: '#F1F5F9',
        paddingHorizontal: 4,
        paddingVertical: 1,
        borderRadius: 2,
        textAlign: 'center',
    },
    signatureSection: {
        marginTop: 30,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: C.border,
        flexDirection: 'row',
        justifyContent: 'space-around',
    },
    signatureBlock: {
        width: '40%',
        alignItems: 'center',
    },
    signatureImage: {
        width: 140,
        height: 50,
        marginBottom: 5,
    },
    signatureName: {
        fontSize: 9,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    signatureLabel: {
        fontSize: 8,
        color: C.gray,
        marginTop: 2,
        textAlign: 'center',
    },
    signatureDate: {
        fontSize: 7,
        color: C.gray,
        marginTop: 2,
        textAlign: 'center',
    },
    fixedHeaderContainer: {
        position: 'absolute',
        top: 30,
        left: 40,
        right: 40,
    },
});


// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface VisitReportData {
    /** Chat da visita; a seção só aparece quando há mensagens. */
    chatMessages?: ReportChatMessage[];
    // Visit details
    visit: {
        id: string;
        ovMask?: string;
        orderMask?: string;
        ovStatusId?: number;
        statusDescription?: string;
        processingDescription?: string;
        ovStartedAt?: string;
        ovEndedAt?: string;
        ovDurationHours?: number;
        ovComments?: string;
        teamLeaderName?: string;
        priority?: string;
        requesterName?: string;
        contactPhone?: string;
        sectorDescription?: string;
        // Order fields
        unitDescription?: string;
        systemDescription?: string;
        clientName?: string;
        assetTagDescription?: string;
        assetTagSubDescription?: string;
        requestedServices?: string;
        contractDescription?: string;
        object?: string;
        planDescription?: string;
        teamCode?: string;
        reason?: string;
        cause?: string;
        observation?: string;
        // Values
        servicesValue?: number;
        materialsValue?: number;
        vehiclesValue?: number;
        totalValue?: number;
        // Counts
        ovAssetsAmount?: number;
        // Approval audit trail
        reportedAt?: string;
        reportedUserNameShort?: string;
        revisedAt?: string;
        revisedUserNameShort?: string;
        disapprovedAt?: string;
        disapprovedUserNameShort?: string;
        approvedAt?: string;
        approvedUserNameShort?: string;
        approvedFiledAt?: string;
        approvedFiledUserNameShort?: string;
        // Aprovação financeira (custos)
        costsApprovedAt?: string;
        costsApprovedUserNameShort?: string;
        // Descrição do cargo registrado em cada etapa
        reportedUserJob?: string;
        revisedUserJob?: string;
        disapprovedUserJob?: string;
        approvedUserJob?: string;
        approvedFiledUserJob?: string;
        /** Líder da equipe, impresso no bloco da assinatura. */
        leaderName?: string;
        leaderJobCode?: string;
        // Signatures
        signatureLeaderUrl?: string;
        signatureLeaderName?: string;
        signatureLeaderAt?: string;
        signatureRequesterUrl?: string;
        signatureRequesterName?: string;
        signatureRequesterAt?: string;
    };
    // Team members
    team: Array<{
        id: string;
        userName?: string;
        /** Código do cargo registrado na visita. */
        jobCode?: string;
        isLeader?: boolean;
        userAvatarUrl?: string;
    }>;
    // Services
    services: Array<{
        id: string;
        serviceDescription?: string;
        serviceCode?: string;
        amount?: number;
        serviceUnit?: string;
        valueUnit?: number;
        discount?: number;
        valueTotal?: number;
        comments?: string;
        /** Número da NF de serviço associada (só o número). */
        invoiceNumber?: string;
    }>;
    // Vehicles
    vehicles: Array<{
        id: string;
        description?: string;
        plates?: string;
        recorderStart?: number;
        recorderEnd?: number;
        amount?: number;
        unit?: string;
        valueTotal?: number;
        // 'odometer' (Km) | 'rental' (rateio de aluguel mensal) | 'variable'
        // | 'rate' (linha de Km convertida p/ o componente R$/km — PDF
        //   continua exibindo a placa, como uma linha de Km normal)
        costType?: string;
    }>;
    // Assets with their interventions, activities and photos
    assets: Array<{
        id: string;
        assetId?: string;
        code?: string;
        description?: string;
        brand?: string;
        model?: string;
        serial?: string;
        location?: string;
        beforeUnitDescription?: string;
        afterUnitDescription?: string;
        beforeStatusDescription?: string;
        afterStatusDescription?: string;
        beforeTagDescription?: string;
        afterTagDescription?: string;
        beforeTagSubDescription?: string;
        afterTagSubDescription?: string;
        beforeTagSubLocationCode?: string;
        afterTagSubLocationCode?: string;
        beforeComments?: string;
        afterComments?: string;
        isMoved?: boolean;
        movedComments?: string;
        processingId?: number;
        maintenancePlanId?: string;
        maintenancePlanName?: string;
        maintenancePlanCode?: string;
        maintenancePlanProgress?: number;
        activitiesDescription?: string;
        initialPhotoUrls?: (string | undefined)[];
        finalPhotoUrls?: (string | undefined)[];
        activities?: Array<{ 
            activityDescription?: string; 
            activityCode?: string;
            status?: 'OK' | 'NOK' | 'NA' | null;
            comments?: string;
            imgFilesNames?: string[];
            photosBase64?: string[];
            sectionDescription?: string;
            sectionOrder?: number;
            activityOrder?: number;
        }>;
        hasRecorder?: boolean;
        beforeRecorder?: number | null;
        afterRecorder?: number | null;
        completedAlerts?: Array<{ id: string; description?: string; orderTypeName?: string; priorityName?: string }>;
        materials?: Array<{ description?: string; code?: string; amount?: number; unit?: string; valueUnit?: number; discount?: number; valueTotal?: number; comments?: string; originLines?: string[] }>;
    }>;
    // Additional visit-level photos (optional, from order)
    orderPhotoUrls?: (string | undefined)[];
    // Logo pré-convertido para base64 (necessário no APK/Capacitor)
    logoBase64?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const fmt = (val: any, fallback = '—') => {
    if (val === undefined || val === null || val === '') return fallback;
    const s = String(val).trim();
    return s || fallback;
};

const fmtFullDate = (val: string | undefined | null) => {
    if (!val) return '—';
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return val;
        return formatDateInBrazil(d, 'dateTime', 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
        return val;
    }
};

const fmtDate = (val: string | undefined | null) => {
    if (!val) return '—';
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return val;
        return formatDateInBrazil(d, 'date', 'pt-BR');
    } catch {
        return val;
    }
};

const fmtTime = (val: string | undefined | null) => {
    if (!val) return '—';
    try {
        const d = new Date(val);
        if (isNaN(d.getTime())) return '—';
        return formatDateInBrazil(d, 'time', 'pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch {
        return '—';
    }
};

const fmtDuration = (hours: any): string => {
    const n = parseFloat(hours);
    if (isNaN(n)) return '—';
    const h = Math.floor(n);
    const m = Math.round((n - h) * 60);
    if (h === 0 && m === 0) return '0min';
    let res = h > 0 ? `${h}h ` : '';
    if (m > 0 || h === 0) res += `${m}min`;
    return res.trim();
};

/** Duração seguida do equivalente em horas decimais, ex.: "2h 30min (2,50h)". */
const fmtDurationWithDecimal = (hours: any): string => {
    const n = parseFloat(hours);
    if (isNaN(n)) return '—';
    return `${fmtDuration(n)} (${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}h)`;
};

const fmtCurrency = (val: any) => {
    const n = parseFloat(val);
    if (isNaN(n)) return 'R$ 0,00';
    return `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// Reusable Meta Row
const MetaRow = ({ label, value, boldValue = false }: { label: string; value: any; boldValue?: boolean }) => (
    <View style={styles.metaRow}>
        <Text style={styles.metaLabel}>{label}:</Text>
        <Text style={[styles.metaValue, boldValue ? { fontWeight: 'bold' } : {}]}>{fmt(value)}</Text>
    </View>
);

// ---------------------------------------------------------------------------
// Main Document
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Reusable Report Pages Component
// ---------------------------------------------------------------------------
/** Mensagem acima disto pode quebrar de página; as menores ficam inteiras. */
const LONG_CHAT_MESSAGE = 600;
/** A 1ª mensagem vai junto do título num bloco que não quebra: se for enorme, é cortada em partes. */
const splitLongMessage = (m: ReportChatMessage): ReportChatMessage[] => {
    if (m.message.length <= LONG_CHAT_MESSAGE) return [m];
    const cut = m.message.lastIndexOf(' ', LONG_CHAT_MESSAGE);
    const at = cut > LONG_CHAT_MESSAGE / 2 ? cut : LONG_CHAT_MESSAGE;
    return [
        { ...m, message: m.message.slice(0, at) },
        ...splitLongMessage({ ...m, id: `${m.id}+`, userName: '', createdAt: '', tag: '', message: m.message.slice(at).trim() }),
    ];
};

const renderChatMessage = (m: ReportChatMessage) => (
    <View
        key={m.id}
        style={{ flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: C.lightGray, paddingVertical: 3 }}
        wrap={false}
    >
        <View style={{ width: '22%', paddingRight: 6 }}>
            {m.userName ? <Text style={{ fontSize: 7, fontWeight: 'bold' }}>{m.userName}</Text> : null}
            {m.createdAt ? <Text style={{ fontSize: 6.5, color: '#6B7280' }}>{fmtFullDate(m.createdAt)}</Text> : null}
        </View>
        <View style={{ width: '78%' }}>
            {m.tag ? <Text style={{ fontSize: 6.5, fontWeight: 'bold', color: C.primary, marginBottom: 1 }}>{m.tag.toUpperCase()}</Text> : null}
            <Text style={{ fontSize: 8 }}>{m.message}</Text>
        </View>
    </View>
);

export const VisitReportPages = ({ data }: { data: VisitReportData }) => {
    const { visit, team = [], vehicles = [], services = [], assets = [], chatMessages = [] } = data;

    // Safe date for footer
    const now = new Date();
    const generatedAt = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    // Format team string safely
    const teamString = (team || []).filter(m => m.userName).map(m => nameWithCode(m.userName!, m.jobCode)).join(', ');
    const chatParts = chatMessages.flatMap(splitLongMessage);

    return (
        <Page size="A4" style={styles.page}>

                {/* ── FIXED HEADER ─────────────────────────────────────────── */}
                <View style={styles.fixedHeaderContainer} fixed>
                    {/* ── HEADER ──────────────────────────────────────────────── */}
                    <View style={styles.headerContainer}>
                        <View style={styles.header}>
                            <View>
                                <Text style={styles.title}>Relatório de Visita Técnica</Text>
                            </View>
                            {data.logoBase64 ? <Image src={data.logoBase64} style={styles.logo} /> : null}
                        </View>
                        <View style={styles.headerLine} />
                    </View>
                </View>

                {/* ── DADOS DA ORDEM DE SERVIÇO ───────────────────────────── */}
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Dados da Ordem de Serviço</Text>
                    <View style={{ flexDirection: 'row', gap: 20 }}>
                        <View style={styles.metaCol}>
                            <MetaRow label="OS" value={visit.orderMask} boldValue />
                            <MetaRow label="UNIDADE" value={visit.unitDescription} />
                            <MetaRow label="SOLICITANTE" value={visit.requesterName} />
                            <MetaRow label="PRIORIDADE" value={visit.priority || "NORMAL"} />
                            <MetaRow label="CONTRATO" value={visit.contractDescription} />
                        </View>
                        <View style={styles.metaCol}>
                            <MetaRow label="CLIENTE" value={visit.clientName} />
                            <MetaRow 
                                label="SETOR/POSIÇAO" 
                                value={`${visit.sectorDescription || visit.systemDescription}${visit.assetTagSubDescription ? ` / ${visit.assetTagSubDescription}` : ''}`} 
                            />
                            <MetaRow label="FONE" value={visit.contactPhone} />
                            <MetaRow label="PLANO" value={visit.planDescription} />
                        </View>
                    </View>
                    <MetaRow label="OBJETO" value={visit.object} />
                    <MetaRow label="OS SERVIÇOS" value={visit.requestedServices} />
                </View>

                {/* ── DADOS DA VISITA ─────────────────────────────────────── */}
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Dados da Visita</Text>
                    <View style={{ flexDirection: 'row', gap: 20 }}>
                        <View style={styles.metaCol}>
                            <MetaRow label="VISITA" value={visit.ovMask || visit.id} />
                            <MetaRow label="INÍCIO" value={`${fmtDate(visit.ovStartedAt)} ${fmtTime(visit.ovStartedAt)}h`} />
                            <MetaRow label="FIM" value={`${fmtDate(visit.ovEndedAt)} ${fmtTime(visit.ovEndedAt)}h`} />
                            <MetaRow label="DURAÇÃO" value={fmtDurationWithDecimal(visit.ovDurationHours)} />
                        </View>
                        <View style={styles.metaCol}>
                            <MetaRow label="SITUAÇÃO" value={visit.statusDescription} />
                            <MetaRow label="RESPONSÁVEL" value={teamString} />
                            <MetaRow label="MOTIVO" value={visit.reason} />
                            <MetaRow label="CAUSA" value={visit.cause} />
                        </View>
                    </View>
                    <View style={{ marginTop: 5 }}>
                        <MetaRow label="OBSERVAÇÕES" value={visit.observation || visit.ovComments} />
                    </View>
                </View>

                {/* ── CUSTOS SUMMARY ─────────────────────────────────────── */}
                <View style={[styles.section, { marginTop: 5 }]}>
                    <Text style={[styles.sectionTitle, { marginBottom: 2 }]}>Custos:</Text>
                    <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.primary, paddingBottom: 2 }}>
                        <Text style={[styles.thCell, { width: '25%', textAlign: 'center' }]}>R$ Materiais</Text>
                        <Text style={[styles.thCell, { width: '25%', textAlign: 'center' }]}>R$ Serviços</Text>
                        <Text style={[styles.thCell, { width: '25%', textAlign: 'center' }]}>R$ Transporte</Text>
                        <Text style={[styles.thCell, { width: '25%', textAlign: 'center' }]}>R$ Total</Text>
                    </View>
                    <View style={{ flexDirection: 'row', paddingTop: 2 }}>
                        <Text style={[styles.tdCell, { width: '25%', textAlign: 'center' }]}>{fmtCurrency(visit.materialsValue)}</Text>
                        <Text style={[styles.tdCell, { width: '25%', textAlign: 'center' }]}>{fmtCurrency(visit.servicesValue)}</Text>
                        <Text style={[styles.tdCell, { width: '25%', textAlign: 'center' }]}>{fmtCurrency(visit.vehiclesValue)}</Text>
                        <Text style={[styles.tdCell, { width: '25%', textAlign: 'center' }]}>{fmtCurrency(visit.totalValue)}</Text>
                    </View>
                </View>

                {/* ── SERVIÇOS EXECUTADOS TABLE ───────────────────────────── */}
                {services && services.length > 0 ? (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Serviços</Text>
                        <View style={styles.table}>
                            <View style={styles.tableRowHead}>
                                <Text style={[styles.thCell, { width: '40%' }]}>DESCRIÇÃO</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>QTE</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>R$ UNIT</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>A/D</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>R$ ITEM</Text>
                            </View>
                            {services.map((s, idx) => (
                                <View key={s.id} style={styles.tableRow}>
                                    <View style={{ width: '40%' }}>
                                        <Text style={styles.tdCell}>{fmt(s.serviceDescription)}</Text>
                                        {s.invoiceNumber ? <Text style={styles.tdNote}>NF {s.invoiceNumber}</Text> : null}
                                        {s.comments ? <Text style={styles.tdNote}>{s.comments}</Text> : null}
                                    </View>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{s.amount?.toFixed(2)} {s.serviceUnit}</Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{fmtCurrency(s.valueUnit)}</Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{s.discount?.toFixed(4) || '1.0000'}</Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{fmtCurrency(s.valueTotal)}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                ) : null}

                {/* ── TRANSPORTE TABLE ───────────────────────────────────── */}
                {vehicles && vehicles.length > 0 ? (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Transporte</Text>
                        <View style={styles.table}>
                            <View style={styles.tableRowHead}>
                                <Text style={[styles.thCell, { width: '40%' }]}>VEÍCULO / PLACA</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>QTE</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>R$ UNIT</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>A/D</Text>
                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>R$ ITEM</Text>
                            </View>
                            {vehicles.map((v, idx) => (
                                <View key={v.id} style={styles.tableRow}>
                                    <Text style={[styles.tdCell, { width: '40%' }]}>
                                        {v.costType === 'rental'
                                            ? `Rateio Aluguel · ${fmt(v.plates || v.description)}`
                                            : v.costType === 'variable'
                                                ? `Rateio Despesas · ${fmt(v.plates || v.description)}`
                                                : v.costType === 'idle'
                                                ? `Ociosidade · ${fmt(v.plates || v.description)}`
                                                : fmt(v.plates || v.description)}
                                        {v.costType !== 'rental' && v.costType !== 'variable' && v.costType !== 'idle' && (v.recorderStart != null || v.recorderEnd != null)
                                            ? ` (Km ${fmtReading(v.recorderStart)} a ${fmtReading(v.recorderEnd)})`
                                            : ''}
                                    </Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{v.amount?.toFixed(2)} {v.costType === 'idle' ? 'Mês' : v.unit || 'Km'}</Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{fmtCurrency(v.valueTotal ? (v.valueTotal / (v.amount || 1)) : 0)}</Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>1.0000</Text>
                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{fmtCurrency(v.valueTotal)}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                ) : null}

                {/* ── ATIVIDADES REALIZADAS (ASSETS) ──────────────────────── */}
                {assets && assets.length > 0 ? (
                    <View style={styles.section} break>
                        <Text style={styles.sectionTitle}>Atividades Realizadas</Text>
                        {assets.map((asset, assetIdx) => {
                            const activities = asset.activitiesDescription || (asset.activities ?? []).map(act => act.activityDescription).join(', ');
                            const assetMaterialsValue = (asset.materials ?? []).reduce((acc, m) => acc + (m.valueTotal || 0), 0);
                            const assetsAmount = visit.ovAssetsAmount || 1;
                            const servicesRateio = (visit.servicesValue || 0) / assetsAmount;
                            const vehiclesRateio = (visit.vehiclesValue || 0) / assetsAmount;
                            const assetTotalValue = assetMaterialsValue + servicesRateio + vehiclesRateio;

                            return (
                                <View key={asset.id} style={{ marginTop: assetIdx === 0 ? 0 : 10 }} break={assetIdx > 0}>
                                    <View style={styles.assetHeader}>
                                        <Text style={styles.assetTitle}>{fmt(asset.description)}</Text>
                                        <Text style={styles.assetId}>{fmt(asset.code || asset.id)}</Text>
                                    </View>

                                    <View style={styles.assetCompareRow}>
                                        <View style={styles.compareCol}>
                                            <Text style={styles.compareTitle}>CONDIÇÃO INICIAL</Text>
                                            <Text style={styles.tdCell}>{fmt(asset.beforeUnitDescription)}</Text>
                                            <View style={{ flexDirection: 'row', gap: 2 }}>
                                                <Text style={styles.tdCell}>{fmt(asset.beforeTagDescription)}</Text>
                                                <Text style={styles.tdCell}>({fmt(asset.beforeTagSubDescription, 'SEM POSICAO')})</Text>
                                                {asset.beforeTagSubLocationCode ? <Text style={styles.tdCell}>/ {fmt(asset.beforeTagSubLocationCode)}</Text> : null}
                                            </View>
                                            <View style={{ flexDirection: 'row', gap: 5 }}>
                                                <Text style={styles.tdCell}>{fmt(asset.beforeStatusDescription)}</Text>
                                            </View>
                                            {asset.beforeComments ? (
                                                <Text style={styles.compareComments}>{asset.beforeComments}</Text>
                                            ) : null}
                                        </View>

                                        <View style={styles.compareCol}>
                                            <Text style={styles.compareTitle}>CONDIÇÃO FINAL</Text>
                                            <Text style={styles.tdCell}>{fmt(asset.afterUnitDescription)}</Text>
                                            <View style={{ flexDirection: 'row', gap: 2 }}>
                                                <Text style={styles.tdCell}>{fmt(asset.afterTagDescription)}</Text>
                                                <Text style={styles.tdCell}>({fmt(asset.afterTagSubDescription, 'SEM POSICAO')})</Text>
                                                {asset.afterTagSubLocationCode ? <Text style={styles.tdCell}>/ {fmt(asset.afterTagSubLocationCode)}</Text> : null}
                                            </View>
                                            <View style={{ flexDirection: 'row', gap: 5 }}>
                                                <Text style={styles.tdCell}>{fmt(asset.afterStatusDescription)}</Text>
                                            </View>
                                            {asset.afterComments ? (
                                                <Text style={styles.compareComments}>{asset.afterComments}</Text>
                                            ) : null}
                                        </View>
                                    </View>

                                    {/* ── FOTOS ANTES / DEPOIS POR ATIVO ──────────────── */}
                                    {(() => {
                                        const beforePhotos = (asset.initialPhotoUrls ?? []).filter(Boolean);
                                        const afterPhotos = (asset.finalPhotoUrls ?? []).filter(Boolean);
                                        if (beforePhotos.length === 0 && afterPhotos.length === 0) return null;
                                        return (
                                            <View style={[styles.assetCompareRow, { marginTop: 6 }]}>
                                                <View style={styles.compareCol}>
                                                    <View style={styles.photoGrid}>
                                                        {beforePhotos.slice(0, 6).map((url, pi) => (
                                                            <View key={pi} style={styles.photoWrapper}>
                                                                <Image src={url as string} style={styles.photo} />
                                                            </View>
                                                        ))}
                                                    </View>
                                                </View>
                                                <View style={styles.compareCol}>
                                                    <View style={styles.photoGrid}>
                                                        {afterPhotos.slice(0, 6).map((url, pi) => (
                                                            <View key={pi} style={styles.photoWrapper}>
                                                                <Image src={url as string} style={styles.photo} />
                                                            </View>
                                                        ))}
                                                    </View>
                                                </View>
                                            </View>
                                        );
                                    })()}

                                    {asset.hasRecorder && (asset.beforeRecorder != null || asset.afterRecorder != null) ? (
                                        <View style={{ marginTop: 5, flexDirection: 'row', gap: 4 }}>
                                            <Text style={styles.thCell}>Registrador:</Text>
                                            <Text style={styles.tdCell}>{fmtRecorderLine(asset.beforeRecorder, asset.afterRecorder)}</Text>
                                        </View>
                                    ) : null}

                                    {asset.completedAlerts && asset.completedAlerts.length > 0 ? (
                                        <View style={{ marginTop: 5 }}>
                                            <Text style={styles.thCell}>Alertas concluídos</Text>
                                            {asset.completedAlerts.map(alert => {
                                                const detail = [alert.orderTypeName, alert.priorityName].filter(Boolean).join(' · ');
                                                return (
                                                    <Text key={alert.id} style={styles.tdCell}>
                                                        {`• ${fmt(alert.description)}${detail ? ` (${detail})` : ''}`}
                                                    </Text>
                                                );
                                            })}
                                        </View>
                                    ) : null}

                                    <View style={{ marginTop: 5 }}>
                                        <Text style={styles.tdCell}>
                                            <Text style={{ fontWeight: 'bold' }}>Intervenções: </Text>
                                            {activities || 'LIGADO EQUIPAMENTO'}
                                        </Text>
                                    </View>

                                    {/* Maintenance Plan Checklist */}
                                    {!!asset.maintenancePlanId && 
                                     asset.maintenancePlanId.trim() !== '' && 
                                     asset.maintenancePlanId.trim() !== '0' && 
                                     asset.maintenancePlanId.trim() !== 'null' && 
                                     asset.activities && asset.activities.length > 0 && (
                                        <View style={{ marginTop: 10 }}>
                                            {/* Plan Header */}
                                            <View style={styles.checklistHeader}>
                                                <View>
                                                    <Text style={styles.planTitle}>{asset.maintenancePlanName || 'PLANO DE MANUTENÇÃO'}</Text>
                                                    {asset.maintenancePlanCode && (
                                                        <Text style={styles.planCode}>Código: {asset.maintenancePlanCode}</Text>
                                                    )}
                                                </View>
                                                <Text style={styles.planProgress}>Progresso: {asset.maintenancePlanProgress || 0}%</Text>
                                            </View>

                                            {(asset.activities || []).map((act, actIdx) => {
                                                const showSection = actIdx === 0 || act.sectionDescription !== (asset.activities || [])[actIdx - 1]?.sectionDescription;
                                                return (
                                                    <React.Fragment key={actIdx}>
                                                        {showSection && (
                                                            <View style={styles.checklistSectionRow}>
                                                                <Text style={styles.checklistSectionText}>{act.sectionDescription || 'ATIVIDADES'}</Text>
                                                            </View>
                                                        )}
                                                        
                                                        <View style={styles.activityCard}>
                                                            <View style={styles.activityHeader}>
                                                                <Text style={styles.activityDesc}>{actIdx + 1}. {act.activityDescription}</Text>
                                                                <Text style={[
                                                                    styles.activityStatus, 
                                                                    { color: act.status === 'OK' ? '#10B981' : (act.status === 'NOK' ? '#EF4444' : '#64748B') }
                                                                ]}>
                                                                    {act.status === 'OK' ? '● OK' : act.status === 'NOK' ? '● NAO OK' : act.status === 'NA' ? '● N/A' : '● ---'}
                                                                </Text>
                                                            </View>

                                                            {act.comments && (
                                                                <Text style={styles.activityComment}>{act.comments}</Text>
                                                            )}

                                                            {act.photosBase64 && act.photosBase64.length > 0 && (
                                                                <View style={styles.activityImages}>
                                                                    {act.photosBase64.map((img, imgIdx) => (
                                                                         <Image key={imgIdx} src={img} style={styles.activityImage} />
                                                                    ))}
                                                                </View>
                                                            )}
                                                        </View>
                                                    </React.Fragment>
                                                );
                                            })}
                                        </View>
                                    )}

                                    {asset.materials && asset.materials.length > 0 ? (
                                        <View style={{ marginTop: 8 }}>
                                            <View style={styles.tableRowHead}>
                                                <Text style={[styles.thCell, { width: '40%' }]}>MATERIAIS</Text>
                                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>QTE</Text>
                                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>R$ UNIT</Text>
                                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>A/D</Text>
                                                <Text style={[styles.thCell, { width: '15%', textAlign: 'right' }]}>R$ ITEM</Text>
                                            </View>
                                            {asset.materials.map((m, mIdx) => (
                                                <View key={mIdx} style={styles.tableRow}>
                                                    <View style={{ width: '40%' }}>
                                                        <Text style={styles.tdCell}>{m.description}</Text>
                                                        {(m.originLines ?? []).map(line => <Text key={line} style={styles.tdOrigin}>{line}</Text>)}
                                                        {m.comments ? <Text style={styles.tdNote}>{m.comments}</Text> : null}
                                                    </View>
                                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{m.amount?.toFixed(2)} {m.unit}</Text>
                                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{fmtCurrency(m.valueUnit)}</Text>
                                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{m.discount?.toFixed(4) || '1.0000'}</Text>
                                                    <Text style={[styles.tdCellRight, { width: '15%' }]}>{fmtCurrency(m.valueTotal)}</Text>
                                                </View>
                                            ))}
                                        </View>
                                    ) : null}

                                    <View style={{ marginTop: 15 }}>
                                        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.black, borderStyle: 'dashed' as any, paddingBottom: 2 }}>
                                            <Text style={[styles.thCell, { width: '25%', fontSize: 7 }]}>Custo por Ativo:</Text>
                                            <Text style={[styles.thCell, { width: '20%', textAlign: 'right', fontSize: 7 }]}>R$ Materiais</Text>
                                            <Text style={[styles.thCell, { width: '20%', textAlign: 'right', fontSize: 7 }]}>R$ Serviços (Rateio)</Text>
                                            <Text style={[styles.thCell, { width: '20%', textAlign: 'right', fontSize: 7 }]}>R$ Transporte (Rateio)</Text>
                                            <Text style={[styles.thCell, { width: '15%', textAlign: 'right', fontSize: 7 }]}>R$ Total</Text>
                                        </View>
                                        <View style={{ flexDirection: 'row', paddingTop: 2 }}>
                                            <Text style={[styles.tdCell, { width: '25%' }]}></Text>
                                            <Text style={[styles.tdCellRight, { width: '20%', fontSize: 7 }]}>{fmtCurrency(assetMaterialsValue)}</Text>
                                            <Text style={[styles.tdCellRight, { width: '20%', fontSize: 7 }]}>{fmtCurrency(servicesRateio)}</Text>
                                            <Text style={[styles.tdCellRight, { width: '20%', fontSize: 7 }]}>{fmtCurrency(vehiclesRateio)}</Text>
                                            <Text style={[styles.tdCellRight, { width: '15%', fontSize: 7 }]}>{fmtCurrency(assetTotalValue)}</Text>
                                        </View>
                                    </View>
                                </View>
                            );
                        })}


                    </View>
                ) : null}

                {/* ── CHAT DA VISITA (só quando existir) ───────────────────── */}
                {chatParts.length > 0 && (
                    <View style={{ marginTop: 10 }}>
                        {/* Título + 1ª mensagem num bloco só: o título nunca fica sozinho no pé da página. */}
                        <View wrap={false}>
                            <Text style={styles.sectionTitle}>Chat da Visita ({chatMessages.length})</Text>
                            {renderChatMessage(chatParts[0])}
                        </View>
                        {chatParts.slice(1).map(renderChatMessage)}
                    </View>
                )}

                {/* ── ASSINATURAS (FOOTER - LAST PAGE ONLY) ────────────────── */}
                <View 
                    style={{ position: 'absolute', bottom: 150, left: 40, right: 40, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-around' }} 
                    fixed
                    render={({ pageNumber, totalPages }: any) => (
                        pageNumber === totalPages ? (
                            <>
                                {/* Leader Signature */}
                                <View style={styles.signatureBlock}>
                                    {visit.signatureLeaderUrl ? (
                                        <Image src={visit.signatureLeaderUrl} style={styles.signatureImage} />
                                    ) : (
                                        <View style={[styles.signatureImage, { borderBottomWidth: 1, borderBottomColor: C.lightGray }]} />
                                    )}
                                    {visit.leaderName ? <Text style={styles.signatureName}>{visit.leaderName}</Text> : null}
                                    {visit.leaderJobCode ? <Text style={styles.signatureName}>{visit.leaderJobCode}</Text> : null}
                                    <Text style={styles.signatureLabel}>Líder da Equipe / Técnico</Text>
                                    {visit.signatureLeaderAt && (
                                        <Text style={styles.signatureDate}>Assinado em: {fmtDate(visit.signatureLeaderAt)} {fmtTime(visit.signatureLeaderAt)}</Text>
                                    )}
                                </View>

                                {/* Requester Signature */}
                                <View style={styles.signatureBlock}>
                                    {visit.signatureRequesterUrl ? (
                                        <Image src={visit.signatureRequesterUrl} style={styles.signatureImage} />
                                    ) : (
                                        <View style={[styles.signatureImage, { borderBottomWidth: 1, borderBottomColor: C.lightGray }]} />
                                    )}
                                    <Text style={styles.signatureLabel}>Requisitante / Cliente / Contratado</Text>
                                    {visit.signatureRequesterAt && (
                                        <Text style={styles.signatureDate}>Assinado em: {fmtDate(visit.signatureRequesterAt)} {fmtTime(visit.signatureRequesterAt)}</Text>
                                    )}
                                </View>
                            </>
                        ) : null
                    )}
                />

                {/* ── QUADRO DE APROVAÇÕES ──────────────────────────────────── */}
                <View style={styles.approvalSection} fixed>
                    <View style={styles.approvalCol}>
                        <Text style={styles.approvalLabel}>Reportado</Text>
                        <Text style={styles.approvalValue}>{fmtFullDate(visit.reportedAt)}</Text>
                        <Text style={styles.approvalValue}>{fmt(visit.reportedUserNameShort, '')}</Text>
                        {visit.reportedUserJob ? <Text style={styles.approvalValue}>{visit.reportedUserJob}</Text> : null}
                    </View>
                    <View style={styles.approvalCol}>
                        <Text style={styles.approvalLabel}>Revisado</Text>
                        <Text style={styles.approvalValue}>{fmtFullDate(visit.revisedAt)}</Text>
                        <Text style={styles.approvalValue}>{fmt(visit.revisedUserNameShort, '')}</Text>
                        {visit.revisedUserJob ? <Text style={styles.approvalValue}>{visit.revisedUserJob}</Text> : null}
                    </View>
                    <View style={styles.approvalCol}>
                        <Text style={styles.approvalLabel}>Rejeitado</Text>
                        <Text style={styles.approvalValue}>{fmtFullDate(visit.disapprovedAt)}</Text>
                        <Text style={styles.approvalValue}>{fmt(visit.disapprovedUserNameShort, '')}</Text>
                        {visit.disapprovedUserJob ? <Text style={styles.approvalValue}>{visit.disapprovedUserJob}</Text> : null}
                    </View>
                    <View style={styles.approvalCol}>
                        <Text style={styles.approvalLabel}>Aprovado</Text>
                        <Text style={styles.approvalValue}>{fmtFullDate(visit.approvedAt)}</Text>
                        <Text style={styles.approvalValue}>{fmt(visit.approvedUserNameShort, '')}</Text>
                        {visit.approvedUserJob ? <Text style={styles.approvalValue}>{visit.approvedUserJob}</Text> : null}
                    </View>
                    <View style={styles.approvalCol}>
                        <Text style={styles.approvalLabel}>Aprov. Financeira</Text>
                        <Text style={styles.approvalValue}>{fmtFullDate(visit.costsApprovedAt)}</Text>
                        <Text style={styles.approvalValue}>{fmt(visit.costsApprovedUserNameShort, '')}</Text>
                    </View>
                    <View style={styles.approvalCol}>
                        <Text style={styles.approvalLabel}>Arquivado</Text>
                        <Text style={styles.approvalValue}>{fmtFullDate(visit.approvedFiledAt)}</Text>
                        <Text style={styles.approvalValue}>{fmt(visit.approvedFiledUserNameShort, '')}</Text>
                        {visit.approvedFiledUserJob ? <Text style={styles.approvalValue}>{visit.approvedFiledUserJob}</Text> : null}
                    </View>
                </View>

                {/* ── FOOTER ──────────────────────────────────────────────── */}
                <View style={styles.footer} fixed>
                    <Text style={styles.footerText}>Gerado em {generatedAt}</Text>
                    <Text
                        style={styles.footerText}
                        render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`}
                    />
                </View>
        </Page>
    );
};

// ---------------------------------------------------------------------------
// Main Documents
// ---------------------------------------------------------------------------
export const VisitReportDocument = ({ data }: { data: VisitReportData }) => (
    <Document title={`Relatório de Visita ${data.visit.ovMask || data.visit.id}`}>
        <VisitReportPages data={data} />
    </Document>
);

export const BatchVisitReportDocument = ({ reportsData, title }: { reportsData: VisitReportData[], title?: string }) => (
    <Document title={title || "Relatórios de Visitas"}>
        {reportsData.map((data, idx) => (
            <VisitReportPages key={idx} data={data} />
        ))}
    </Document>
);
