import React, { useEffect, useState } from 'react';
import { dataService } from '../../../services/dataService';
import type { LaunchOrigin } from '../../../types';
import { groupOrigins, invoiceTitle } from '../../../utils/launchOrigins';

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Notas de origem dos materiais da visita. Sem acesso às notas ou sem internet, não aparece. */
export const VisitMaterialOrigins: React.FC<{ visitId: string }> = ({ visitId }) => {
    const [lines, setLines] = useState<{ description: string; origin: LaunchOrigin }[]>([]);
    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const materials: any[] = (await dataService.getOrderVisitAssetsMaterialsByVisit(visitId)) || [];
                const origins = await dataService.getLaunchOrigins(materials.map(m => String(m.id)));
                const names = new Map(materials.map(m => [String(m.id), m.materialDescription]));
                if (active) setLines((origins || []).map(origin => ({ origin, description: names.get(origin.ovamId) || 'Material' })));
            } catch {
                if (active) setLines([]);
            }
        })();
        return () => { active = false; };
    }, [visitId]);

    if (lines.length === 0) return null;
    return (
        <section className="rounded-2xl p-4 border border-slate-100 dark:border-white/5 bg-white dark:bg-slate-900 space-y-2" aria-label="Notas de origem dos materiais">
            <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest">Notas de origem dos materiais</h3>
            {Array.from(new Set(lines.map(l => l.description))).map(description => (
                <div key={description} className="text-xs text-slate-700 dark:text-slate-200">
                    <p className="font-bold">{description}</p>
                    {groupOrigins(lines.filter(l => l.description === description).map(l => l.origin)).flatMap(group => group.lines.map(l => (
                        <p key={`${group.supplierName}-${l.invoiceId}-${l.invoiceNumber}-${l.unitPrice}`}>
                            {invoiceTitle(l.invoiceNumber)}{group.supplierName && ` · ${group.supplierName}`} · {l.quantity.toLocaleString('pt-BR')} × {money(l.unitPrice)}
                        </p>
                    )))}
                </div>
            ))}
        </section>
    );
};
