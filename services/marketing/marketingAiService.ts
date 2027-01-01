import { supabase } from '../core/supabase';
import type { MarketingBrief } from '../../utils/marketingRules';

export interface MarketingDraft {
    body: string;
    /** O que faltou no relatório e a IA não inventou. */
    questions: string[];
}

/** Texto do post pelo Worker workers/ai-proxy: a chave da IA não fica no app. */
export const marketingAiService = {
    async generateMarketingDraft(brief: MarketingBrief): Promise<MarketingDraft> {
        const base = (import.meta.env.VITE_AI_WORKER_URL || '').replace(/\/+$/, '');
        if (!base) throw new Error('Assistente de divulgação não configurado.');
        try {
            const { data } = await supabase.auth.getSession();
            const response = await fetch(`${base}/marketing-draft`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
                body: JSON.stringify(brief),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.json();
        } catch (error) {
            console.error('[divulgação] texto por IA:', error);
            throw new Error('Não foi possível gerar o texto. Tente de novo ou escreva à mão.');
        }
    },
};
