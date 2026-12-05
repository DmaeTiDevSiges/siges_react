import { useQuery } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import { usePermissions } from '../../contexts/PermissionsContext';

/** Item "Fornecedores" nos menus: só para empresa em compra direta e quem pode ver notas. */
export const useSuppliersMenu = (): boolean => {
    const { canView } = usePermissions();
    const allowed = canView('materials_invoices');
    const { data: flow } = useQuery({ queryKey: ['purchaseFlow'], queryFn: () => dataService.getMyPurchaseFlow(), enabled: allowed });
    return allowed && flow === 'direct';
};
