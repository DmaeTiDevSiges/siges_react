/**
 * Anexos de orçamento no R2 — regra pura de caminho, testada em core.test.ts.
 *
 * Anexo de orçamento: companies/<n>/orders/<n>/budgets/<n>/<arquivo>
 * (gatilho fc_orders_budgets_documents_guard). Também conta a cópia na
 * lixeira (trash/<mesmo caminho>).
 */
export const BUDGET_FILE = /^(trash\/)?companies\/\d+\/orders\/\d+\/budgets\/\d+\/[^/]+$/;

/** Prefixos para listar no bucket (a listagem da Cloudflare só filtra por prefixo). */
export const LIST_PREFIXES = ['companies/', 'trash/companies/'];

export const isBudgetFile = (key: string): boolean => BUDGET_FILE.test(key);
