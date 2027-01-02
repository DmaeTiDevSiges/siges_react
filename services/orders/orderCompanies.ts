import { supabase } from '../core/supabase';
import { getPublicImageUrl } from '../media/imageUtils';
import type { Order } from '../../types';
import { inChunks } from './suspendedReasons';

const CANCELED = 7;
interface CompanyRow { id: number | string; description: string; img_file_path?: string | null; img_file_name?: string | null }

/**
 * Preenche `orderCompanies` das SS: as empresas das OS geradas por ela, sem repetir e sem as canceladas.
 * Falha na consulta não impede a lista.
 */
export const withOrderCompanies = async (orders: Order[], companies: CompanyRow[]): Promise<Order[]> => {
    const ids = orders.map(o => Number(o.id)).filter(Boolean);
    if (ids.length === 0) return orders;
    try {
        const children = await inChunks<{ parent_id: number; provider_company_id: number | null }>(ids, part => supabase
            .from('orders').select('parent_id, provider_company_id').in('parent_id', part)
            .neq('status_id', CANCELED).not('is_deleted', 'is', true).order('id', { ascending: true }));
        const companyOf = new Map(companies.map(c => [String(c.id), c]));
        const byParent = new Map<string, Set<string>>();
        children.forEach(({ parent_id, provider_company_id }) => {
            if (!provider_company_id) return;
            const key = String(parent_id);
            byParent.set(key, (byParent.get(key) ?? new Set()).add(String(provider_company_id)));
        });
        return orders.map(order => {
            const found = [...(byParent.get(String(order.id)) ?? [])].flatMap(id => companyOf.get(id) ?? []);
            return found.length === 0 ? order : {
                ...order,
                orderCompanies: found.map(c => ({
                    id: String(c.id),
                    name: c.description,
                    logo: getPublicImageUrl(c.img_file_path ?? undefined, c.img_file_name ?? undefined, { width: 100, height: 100, resize: 'contain' }) || undefined,
                })),
            };
        });
    } catch (error) {
        console.warn('Empresas das OS não carregadas:', error);
        return orders;
    }
};
