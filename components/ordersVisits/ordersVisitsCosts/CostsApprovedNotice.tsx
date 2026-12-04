import React from 'react';

/** Aviso de itens de custo travados pela aprovação financeira da visita. */
export const CostsApprovedNotice: React.FC<{ items: string; reason?: string; className?: string }> = ({ items, reason = 'Aprovação financeira realizada', className = '' }) => (
    <div className={`p-4 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-sm font-bold text-amber-700 dark:text-amber-400 flex items-start gap-2 ${className}`}>
        <span className="material-symbols-outlined">lock</span>
        {reason}: os {items} não podem mais ser alterados.
    </div>
);
