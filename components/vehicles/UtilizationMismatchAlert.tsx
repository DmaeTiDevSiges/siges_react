import React from 'react';
import { formatCurrency } from '../../utils/formatters';

interface UtilizationMismatchAlertProps {
    /** Km somados das linhas da tabela de utilização. */
    listedKm: number;
    /** Km com que a competência foi apurada (base da taxa por km). */
    apportionedKm: number;
    /** R$ por km apropriado da competência. */
    perKm: number;
}

export const UtilizationMismatchAlert: React.FC<UtilizationMismatchAlertProps> = ({ listedKm, apportionedKm, perKm }) => {
    const diffKm = listedKm - apportionedKm;
    const diffText = diffKm > 0 ? `${diffKm} km a mais` : `${Math.abs(diffKm)} km a menos`;
    return (
        <div
            role="alert"
            className="mx-4 my-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
            <span className="material-symbols-outlined text-[18px] text-amber-500" aria-hidden="true">warning</span>
            <p className="leading-snug">
                A utilização lista <strong>{listedKm} km</strong>, mas a competência foi apurada com <strong>{apportionedKm} km</strong> ({diffText}).
                Os valores por visita usam a taxa apurada: a tabela soma {formatCurrency(listedKm * perKm)} contra {formatCurrency(apportionedKm * perKm)} apropriados.
                Estorne a competência e apure novamente para recalcular.
            </p>
        </div>
    );
};
