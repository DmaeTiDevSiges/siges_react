import { useQuery } from '@tanstack/react-query';
import { dataService } from '../services/dataService';

/** Posts já publicados do relatório do ativo (orders_visits_assets). Rascunho não conta. */
export const usePublishedPosts = (ovaId: string) => {
    const { data } = useQuery({ queryKey: ['marketing-posts', 'ova', ovaId], queryFn: () => dataService.getMarketingPosts(ovaId) });
    return (data ?? []).filter(post => post.status === 'published');
};
