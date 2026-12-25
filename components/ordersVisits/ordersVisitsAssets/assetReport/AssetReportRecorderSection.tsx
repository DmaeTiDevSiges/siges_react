/**
 * Registrador (leitura antes/depois) do ativo.
 */
import React, { useState } from 'react';
import { RECORDER_MESSAGES, type RecorderState } from '../../../../utils/assetReportRules';
import { RecorderWaiverModal } from './RecorderWaiverModal';
import { formatDateInBrazil } from '../../../../utils/formatters';
import type { LastRecorderReading } from '../../../../types';
import { parseRecorder, ReportSection, ReportSwitch, reportLabelClass } from './assetReportShared';

interface Props {
    id: string;
    className?: string;
    hasRecorder: boolean;
    before: string;
    after: string;
    isReadOnly: boolean;
    /** Situação da leitura ('optional' = a posição não exige). */
    state: RecorderState;
    /** O ativo mudou de lugar: Antes e Depois são digitados e têm de ser diferentes. */
    physicalMovement: boolean;
    waiverReason: string | null;
    /** Última marcação do setor: null = nenhuma; undefined = não se sabe (não mostra). */
    lastReading?: LastRecorderReading | null;
    /** Unidade de operação do setor (h, km, m³), mostrada dentro dos campos. */
    unit?: string | null;
    onToggle: (value: boolean) => void;
    /** Destravar a leitura obrigatória, com o motivo. */
    onWaive: (reason: string) => void;
    onBeforeChange: (value: string) => void;
    onAfterChange: (value: string) => void;
    onCopyBeforeToAfter: () => void;
    onBlur: () => void;
}

const inputClass =
    'w-full h-12 px-3 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 rounded-2xl text-base font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all disabled:opacity-70 disabled:cursor-not-allowed text-center';

const describeLastReading = (last: LastRecorderReading | null, unit?: string | null): string => {
    if (!last) return 'nenhuma neste setor';
    const value = last.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    return `${value}${unit ? ` ${unit}` : ''}${last.at ? ` em ${formatDateInBrazil(last.at, 'date')}` : ''}`;
};

export const AssetReportRecorderSection: React.FC<Props> = ({ id, className, hasRecorder, before, after, isReadOnly, state, physicalMovement, waiverReason, lastReading, unit, onToggle, onWaive, onBeforeChange, onAfterChange, onCopyBeforeToAfter, onBlur }) => {
    const b = parseRecorder(before);
    const a = parseRecorder(after);
    const diff = b !== null && a !== null ? a - b : null;

    const [askReason, setAskReason] = useState(false);
    const isRequired = state !== 'optional';
    const isCharged = isRequired && state !== 'waived' && !isReadOnly;
    // Sem mudança de local o Depois acompanha o Antes.
    const followsBefore = isRequired && !physicalMovement;
    const canCopy = b !== null && (a === null ? !(isRequired && physicalMovement) : state === 'must-match');

    const handleToggle = (value: boolean) => {
        if (!value && isRequired) setAskReason(true);
        else onToggle(value);
    };

    return (
        <ReportSection
            id={id}
            className={className}
            icon="speed"
            title="Registrador"
            required={isCharged}
            status={isCharged ? (state === 'ok' ? 'done' : 'missing') : undefined}
            summary={hasRecorder ? `${before || '—'} → ${after || '—'}` : 'Sem registrador'}
            action={<ReportSwitch checked={hasRecorder} onChange={handleToggle} disabled={isReadOnly} label="Ativo tem registrador" />}
        >
            {hasRecorder ? (
                <>
                    {lastReading !== undefined && (
                        <p className="mb-3 text-xs font-medium text-slate-500 dark:text-slate-400">Última marcação: {describeLastReading(lastReading, unit)}</p>
                    )}
                    <div className="flex items-end gap-3">
                        <div className="flex-1">
                            <label className={reportLabelClass} htmlFor={`${id}-before`}>Antes</label>
                            <div className="relative">
                                <input
                                    id={`${id}-before`}
                                    type="text"
                                    inputMode="decimal"
                                    value={before}
                                    onChange={(e) => onBeforeChange(e.target.value)}
                                    onBlur={onBlur}
                                    disabled={isReadOnly}
                                    placeholder="0"
                                    aria-describedby={unit ? `${id}-before-unit` : undefined}
                                    className={`${inputClass} ${unit ? 'pr-10' : ''}`}
                                />
                                {unit && <span id={`${id}-before-unit`} className="pointer-events-none absolute right-3 top-1/2 max-w-[2.5rem] -translate-y-1/2 truncate text-xs font-bold text-slate-400 dark:text-slate-500">{unit}</span>}
                            </div>
                        </div>

                        <div className="flex h-12 w-14 flex-col items-center justify-center">
                            {canCopy ? (
                                <button
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={onCopyBeforeToAfter}
                                    aria-label="Copiar valor de Antes para Depois"
                                    title="Copiar valor de Antes para Depois"
                                    className="w-11 h-11 rounded-full bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-500 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <span className="material-symbols-outlined text-[18px]">content_copy</span>
                                </button>
                            ) : diff !== null ? (
                                <>
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Dif.</span>
                                    <span className={`text-sm font-black ${diff >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
                                        {diff >= 0 ? '+' : ''}{diff.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                                    </span>
                                </>
                            ) : null}
                        </div>

                        <div className="flex-1">
                            <label className={reportLabelClass} htmlFor={`${id}-after`}>Depois</label>
                            <div className="relative">
                                <input
                                    id={`${id}-after`}
                                    type="text"
                                    inputMode="decimal"
                                    value={after}
                                    onChange={(e) => onAfterChange(e.target.value)}
                                    onBlur={onBlur}
                                    disabled={isReadOnly || followsBefore}
                                    placeholder="0"
                                    aria-describedby={unit ? `${id}-after-unit` : undefined}
                                    className={`${inputClass} ${unit ? 'pr-10' : ''}`}
                                />
                                {unit && <span id={`${id}-after-unit`} className="pointer-events-none absolute right-3 top-1/2 max-w-[2.5rem] -translate-y-1/2 truncate text-xs font-bold text-slate-400 dark:text-slate-500">{unit}</span>}
                            </div>
                        </div>
                    </div>
                    {isCharged && (state === 'must-match' || state === 'must-differ') && (
                        <p className="mt-3 text-xs font-bold text-red-500">{RECORDER_MESSAGES[state]}</p>
                    )}
                    {diff !== null && diff < 0 && state !== 'must-match' && (
                        <p className="mt-3 flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                            <span className="material-symbols-outlined text-base">warning</span>
                            O valor de Depois está menor que o de Antes. Confira a leitura.
                        </p>
                    )}
                    {((before && b === null) || (after && a === null)) && (
                        <p className="mt-3 text-xs font-bold text-red-500">Use apenas números (ex.: 1234,5).</p>
                    )}
                </>
            ) : state === 'waived' ? (
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 break-words">Motivo: {waiverReason}</p>
            ) : (
                <p className="text-xs text-slate-400">Ligue a chave se o ativo tem registrador.</p>
            )}
            <RecorderWaiverModal isOpen={askReason} onClose={() => setAskReason(false)} onConfirm={onWaive} />
        </ReportSection>
    );
};
