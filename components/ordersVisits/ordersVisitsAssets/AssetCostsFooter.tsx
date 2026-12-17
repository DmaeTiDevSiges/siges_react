import React from 'react';
import type { OrderVisitAssetView } from '../../../types';
import { VisitCostsFooter, type VisitCostsStage } from '../VisitCostsFooter';

/** Rodapé de custos do card do ativo: só com a etapa financeira informada e total maior que zero. */
export const AssetCostsFooter: React.FC<{ asset: OrderVisitAssetView; costs?: VisitCostsStage }> = ({ asset, costs }) => {
    if (!costs || !((asset.totalValue || 0) > 0)) return null;
    return (
        <div className="mt-4">
            <VisitCostsFooter
                servicesValue={asset.servicesValue}
                materialsValue={asset.materialsValue}
                vehiclesValue={asset.vehiclesValue}
                totalValue={asset.totalValue}
                {...costs}
            />
        </div>
    );
};
