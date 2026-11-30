// Fluxo do relatório do ativo na camada offline.
// offlineLayer.ts não carrega no Jest (cadeia de imports com import.meta.env), então
// o teste confere o código-fonte: leituras novas no cache com fallback [] e a
// transição na lista "F — só online".
import { readFileSync } from 'fs';
import { join } from 'path';

const source = readFileSync(join(__dirname, 'offlineLayer.ts'), 'utf8');
const block = (start: string, end: string): string => {
    const i = source.indexOf(start);
    expect(i).toBeGreaterThan(-1);
    return source.slice(i, source.indexOf(end, i));
};

describe('camada offline — fluxo do relatório do ativo', () => {
    it('leituras novas passam pelo cache e têm fallback [] sem cache', () => {
        const reads = block('export const OFFLINE_READ_METHODS', '] as const');
        expect(reads).toContain("'getOrderVisitAssetProcessingLogs'");
        expect(reads).toContain("'getOvaRejectionReasons'");
        const fallbacks = block('const OPTIONAL_READ_FALLBACKS', '\n};');
        expect(fallbacks).toMatch(/getOrderVisitAssetProcessingLogs:\s*\(\)\s*=>\s*\[\]/);
        expect(fallbacks).toMatch(/getOvaRejectionReasons:\s*\(\)\s*=>\s*\[\]/);
    });

    it('a transição está na lista "F — só online"', () => {
        const writes = block('// F — só online', '] as const');
        expect(writes).toContain("'transitionOrderVisitAsset'");
    });

    it('a sessão de edição (abrir/cancelar) está na lista "F — só online"', () => {
        const writes = block('// F — só online', '] as const');
        expect(writes).toContain("'beginOrderVisitAssetEdit'");
        expect(writes).toContain("'cancelOrderVisitAssetEdit'");
    });
});
