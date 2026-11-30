/** Travas da migration dos cargos (aplicada à mão no banco em produção). */
import { readFileSync } from 'fs';
import { join } from 'path';
import { JOB_DESCRIPTION_MAX } from './companyJobs';

const sql = readFileSync(join(__dirname, '../dev/supabase/migrations/20261208_add_companies_jobs.sql'), 'utf-8');

describe('migration 20261208', () => {
    it('desiste em vez de enfileirar o app atrás de um bloqueio', () => {
        expect(sql).toMatch(/BEGIN;\s*(--[^\n]*\n\s*)*SET LOCAL lock_timeout = '5s';/);
    });
    it('limita a descrição ao mesmo tamanho do formulário', () => {
        expect(JOB_DESCRIPTION_MAX).toBe(80);
        expect(sql).toContain(`char_length(description) <= ${JOB_DESCRIPTION_MAX}`);
    });
});
