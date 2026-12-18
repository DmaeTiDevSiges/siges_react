import React, { useState } from 'react';
import { Loading } from '../../../components/ui/Loading';
import { formatCurrency, formatDateInBrazil } from '../../../utils/formatters';

export interface AppropriationVisitBrief {
    ovMask: string;
    orderMask: string;
    unitDescription: string;
    ovStartedAt: string | null;
}

const fmtQty = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Agrupa os lançamentos de um item por visita, somando quantidade e total; mais recente primeiro. */
export const groupDetailsByVisit = (details: any[], visitsById: Record<string, AppropriationVisitBrief>) => {
    const map = new Map<string, { ovId: string; amount: number; value_total: number; visit?: AppropriationVisitBrief }>();
    (details || []).forEach(d => {
        const ovId = String(d.ov_id ?? '');
        const row = map.get(ovId) || { ovId, amount: 0, value_total: 0, visit: visitsById[ovId] };
        row.amount += Number(d.amount || 0);
        row.value_total += Number(d.value_total || 0);
        map.set(ovId, row);
    });
    return Array.from(map.values()).sort((a, b) =>
        String(b.visit?.ovStartedAt || '').localeCompare(String(a.visit?.ovStartedAt || '')));
};

const AppropriationItemDetail: React.FC<{ item: any; visitsById: Record<string, AppropriationVisitBrief>; onVisitClick?: (ovId: string) => void }> = ({ item, visitsById, onVisitClick }) => {
    const rows = groupDetailsByVisit(item.details || [], visitsById);
    const unit = item.unit || item.material_unit || '';
    if (!rows.length) {
        return <p className="px-5 py-4 text-[11px] font-bold text-slate-400 dark:text-slate-500">Sem lançamentos detalhados.</p>;
    }
    return (
        <div className="px-5 py-3">
            <p className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2">
                Detalhamento por visita · {rows.length} {rows.length === 1 ? 'visita' : 'visitas'}
            </p>
            <table className="w-full border-collapse">
                <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700/50">
                        <th className="px-3 py-2 text-left text-[9px] font-black text-slate-500 uppercase tracking-widest">Visita</th>
                        <th className="px-3 py-2 text-left text-[9px] font-black text-slate-500 uppercase tracking-widest">Unidade</th>
                        <th className="px-3 py-2 text-center text-[9px] font-black text-slate-500 uppercase tracking-widest">Data</th>
                        <th className="px-3 py-2 text-center text-[9px] font-black text-slate-500 uppercase tracking-widest">Qtd</th>
                        <th className="px-3 py-2 text-right text-[9px] font-black text-slate-500 uppercase tracking-widest">Vlr Total</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
                    {rows.map(r => (
                        <tr key={r.ovId}>
                            <td className="px-3 py-2 text-[11px] font-black text-primary">
                                {onVisitClick && r.ovId ? (
                                    <button
                                        type="button"
                                        onClick={e => { e.stopPropagation(); onVisitClick(r.ovId); }}
                                        className="hover:underline"
                                        title="Abrir a visita"
                                    >
                                        {r.visit?.ovMask || r.ovId}
                                    </button>
                                ) : (r.visit?.ovMask || r.ovId || '-')}
                            </td>
                            <td className="px-3 py-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 line-clamp-1">{r.visit?.unitDescription || '-'}</td>
                            <td className="px-3 py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                {r.visit?.ovStartedAt ? formatDateInBrazil(r.visit.ovStartedAt, 'date') : '-'}
                            </td>
                            <td className="px-3 py-2 text-center text-[11px] font-black text-slate-700 dark:text-slate-200">
                                {fmtQty(r.amount)}
                                {unit && <span className="ml-1 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase">{unit}</span>}
                            </td>
                            <td className="px-3 py-2 text-right text-[12px] font-black text-emerald-600 dark:text-emerald-400 font-mono">{formatCurrency(r.value_total)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export const AppropriationTable: React.FC<{ items: any[]; visitsById?: Record<string, AppropriationVisitBrief>; onVisitClick?: (ovId: string) => void }> = ({ items, visitsById = {}, onVisitClick }) => {
    const [expandedKey, setExpandedKey] = useState<string | null>(null);

    if (!items.length) {
        return (
            <div className="p-12 text-center flex flex-col items-center gap-3">
                <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800/50 flex items-center justify-center border border-slate-200 dark:border-slate-700/50">
                    <span className="material-symbols-outlined text-slate-400 dark:text-slate-600 text-3xl">inbox</span>
                </div>
                <div>
                    <p className="text-slate-900 dark:text-white text-sm font-black uppercase tracking-widest">Sem Registros</p>
                    <p className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-tighter mt-1">Apropriação não disponível para estes filtros</p>
                </div>
            </div>
        );
    }

    return (
        <div className="overflow-x-auto no-scrollbar min-w-full">
            <table className="w-full border-collapse">
                <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800/50">
                        <th className="px-5 py-4 text-left text-[9px] font-black text-slate-500 uppercase tracking-widest">Código</th>
                        <th className="px-5 py-4 text-left text-[9px] font-black text-slate-500 uppercase tracking-widest">Descrição</th>
                        <th className="px-5 py-4 text-center text-[9px] font-black text-slate-500 uppercase tracking-widest">Unid</th>
                        <th className="px-5 py-4 text-right text-[9px] font-black text-slate-500 uppercase tracking-widest">Vlr Unit</th>
                        <th className="px-5 py-4 text-center text-[9px] font-black text-slate-500 uppercase tracking-widest">A/D</th>
                        <th className="px-5 py-4 text-center text-[9px] font-black text-slate-500 uppercase tracking-widest">Qtd</th>
                        <th className="px-5 py-4 text-right text-[9px] font-black text-slate-500 uppercase tracking-widest">Vlr Total</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/30">
                    {items.map((item, idx) => {
                        const key = `${item.code}_${item.description}_${item.value_unit}_${item.discount}_${idx}`;
                        const isOpen = expandedKey === key;
                        const toggle = () => setExpandedKey(isOpen ? null : key);
                        return (
                            <React.Fragment key={key}>
                                <tr
                                    onClick={toggle}
                                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
                                    tabIndex={0}
                                    aria-expanded={isOpen}
                                    className={`cursor-pointer transition-colors group ${isOpen ? 'bg-primary/10' : 'hover:bg-primary/5'}`}
                                >
                                    <td className="px-5 py-3.5">
                                        <div className="flex items-center gap-2">
                                            <span className={`material-symbols-outlined text-[16px] text-slate-400 transition-transform ${isOpen ? 'rotate-90 text-primary' : ''}`}>chevron_right</span>
                                            <span className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded text-[10px] font-black text-primary border border-slate-200 dark:border-slate-700/50">{item.code}</span>
                                        </div>
                                    </td>
                                    <td className="px-5 py-3.5">
                                        <p className="text-[12px] font-bold text-slate-600 dark:text-slate-200 group-hover:text-primary dark:group-hover:text-white transition-colors line-clamp-1">{item.description}</p>
                                    </td>
                                    <td className="px-5 py-3.5 text-center">
                                        <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase">{item.unit || item.material_unit || '-'}</span>
                                    </td>
                                    <td className="px-5 py-3.5 text-right">
                                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 font-mono">{formatCurrency(item.value_unit || 0)}</span>
                                    </td>
                                    <td className="px-5 py-3.5 text-center">
                                        <span className={`text-[10px] font-black ${item.discount < 1 ? 'text-red-500 dark:text-red-400' : 'text-slate-400 dark:text-slate-500'}`}>
                                            {Number(item.discount || 1).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}
                                        </span>
                                    </td>
                                    <td className="px-5 py-3.5 text-center">
                                        <span className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800/50 rounded-lg text-[11px] font-black text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700/50">
                                            {item.amount?.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0,00'}
                                        </span>
                                    </td>
                                    <td className="px-5 py-3.5 text-right">
                                        <span className="text-[14px] font-black text-emerald-600 dark:text-emerald-400 font-mono tracking-tight">{formatCurrency(item.value_total || 0)}</span>
                                    </td>
                                </tr>
                                {isOpen && (
                                    <tr className="bg-slate-50/70 dark:bg-slate-950/40">
                                        <td colSpan={7} className="p-0 border-l-2 border-primary">
                                            <AppropriationItemDetail item={item} visitsById={visitsById} onVisitClick={onVisitClick} />
                                        </td>
                                    </tr>
                                )}
                            </React.Fragment>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

export interface AppropriationSectionProps {
    title: string;
    icon: string;
    items: any[];
    isExpanded: boolean;
    onToggle: () => void;
    total: number;
    loading?: boolean;
    /** Visitas por id, para o detalhamento ao clicar num item. */
    visitsById?: Record<string, AppropriationVisitBrief>;
    /** Abre a visita ao clicar na máscara dela no detalhamento. */
    onVisitClick?: (ovId: string) => void;
}

export const AppropriationSection: React.FC<AppropriationSectionProps> = ({
    title,
    icon,
    items,
    isExpanded,
    onToggle,
    total,
    loading,
    visitsById,
    onVisitClick
}) => {
    return (
        <div className="flex flex-col bg-white dark:bg-slate-800/40 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-700/50 overflow-hidden shadow-sm dark:shadow-none transition-all duration-300">
            <div
                onClick={onToggle}
                className={`flex items-center justify-between p-4 cursor-pointer transition-all duration-300 hover:bg-slate-50 dark:hover:bg-white/5 active:scale-[0.99] group ${isExpanded ? 'bg-primary/10 dark:bg-primary/20 border-b border-primary/20' : 'bg-transparent'
                    }`}
            >
                <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${isExpanded ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 group-hover:text-primary'}`}>
                        <span className="material-symbols-outlined text-[20px]">{icon}</span>
                    </div>
                    <div>
                        <h3 className="text-[13px] font-black text-slate-900 dark:text-white uppercase tracking-widest leading-none mb-1">{title}</h3>
                        <div className="flex items-center gap-2">
                            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-tighter">Resumo Consolidado</span>
                            <div className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
                            <span className="text-[9px] font-bold text-primary">{items.length} itens</span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-5">
                    {loading && (
                        <div className="flex items-center mr-2">
                            <Loading size="xs" />
                        </div>
                    )}
                    <div className="flex flex-col items-end">
                        <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-tighter leading-none mb-1">Total {title}</span>
                        <div className="flex items-center gap-2">
                            <span className="text-[16px] font-black text-slate-900 dark:text-white font-mono tracking-tighter">
                                {formatCurrency(total)}
                            </span>
                        </div>
                    </div>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${isExpanded ? 'bg-primary/10 dark:bg-primary/20 text-primary rotate-180' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'}`}>
                        <span className="material-symbols-outlined text-[20px]">expand_more</span>
                    </div>
                </div>
            </div>

            <div className={`transition-all duration-500 ease-in-out ${isExpanded ? 'max-h-[6000px] opacity-100' : 'max-h-0 opacity-0'} overflow-hidden`}>
                <div className="p-0 border-t border-slate-200 dark:border-slate-700/30 bg-white dark:bg-slate-900/40">
                    <AppropriationTable items={items} visitsById={visitsById} onVisitClick={onVisitClick} />
                </div>
            </div>
        </div>
    );
};
