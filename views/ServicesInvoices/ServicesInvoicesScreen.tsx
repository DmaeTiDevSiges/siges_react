import React, { useState } from 'react';
import { usePermissions } from '../../contexts/PermissionsContext';
import { TabsBar } from '../../components/ui/TabsBar';
import { SuppliersList } from '../Settings/Materials/Invoices/SuppliersList';
import { ServicesInvoicesList } from './ServicesInvoicesList';

/** NFs de serviço e o cadastro de prestadores (o mesmo dos fornecedores, filtrado por tipo). */
export const ServicesInvoicesScreen: React.FC<{ onOpenVisit?: (visitId: string) => void }> = ({ onOpenVisit }) => {
    const { canView } = usePermissions();
    const [tab, setTab] = useState<'invoices' | 'providers'>('invoices');
    // A tela tem endereço próprio: confere a permissão também aqui.
    if (!canView('services_invoices')) return <p className="p-6 text-center text-sm text-slate-500">Sem permissão para ver as NFs de serviço.</p>;
    return (
        <div className="flex flex-col">
            <TabsBar className="px-4 pt-4 border-b border-slate-200 dark:border-slate-800"
                tabs={[{ id: 'providers', label: 'Prestadores' }, { id: 'invoices', label: 'Notas Fiscais' }]}
                activeTab={tab} onTabChange={(id) => setTab(id as typeof tab)} />
            {tab === 'invoices' ? <ServicesInvoicesList onOpenVisit={onOpenVisit} /> : <SuppliersList embedded context="service" />}
        </div>
    );
};
