// Cascata no aparelho: mesmas regras de report_unit_asset_tag_availability (20261001).
jest.mock('../media/imageUtils', () => ({ getPublicImageUrl: () => 'img' }));

import { applyReportToBase, cascadeInfoFromBase, replaceUnitStatus, unitTagDetailFromBase, unitTagGroupsFromBase, unitTagItemsFromBase, type AvailabilityBase } from './availabilityBase';
import type { AvailabilityReport } from '../../types';

const node = (id: number, extra: Record<string, unknown> = {}) => ({
    id, unit_id: 13, asset_tag_id: 3, parent_id: null, is_active: true, is_deleted: false,
    asset_tag_tag_sub_description: `N${id}`, asset_available_rate: 0.25, last_asset_available_rate: 0.25,
    last_is_available: true, cascade_parent_id: null, pre_cascade_state: null,
    last_reported_at: '2026-11-28 08:00:00', last_comments: `obs ${id}`, ...extra,
});
const A = 1, B = 2, C = 3, D = 4;
/** A é pai de B; C é filho de A e de D. */
const base = (overrides: Record<number, Record<string, unknown>> = {}): AvailabilityBase => ({
    units: [], tagViews: [], reasons: [], companies: [], users: [{ id: 5, name_short: 'José' }],
    nodes: [node(A, overrides[A]), node(B, { parent_id: A, ...overrides[B] }), node(C, { parent_id: A, ...overrides[C] }), node(D, overrides[D])],
    links: [{ unit_asset_tag_id: C, parent_id: D }],
});
const report = (nodeId: number, isAvailable: boolean, at = '2026-11-28 10:00:00'): AvailabilityReport => ({
    offlineUuid: `u${nodeId}${at}`, reportedAt: at, unitAssetTagId: String(nodeId), unitId: 13, assetTagId: 3, assetTagSubId: null,
    isAvailable, reasonId: isAvailable ? undefined : '2', comments: 'campo', reportedById: '5',
    reportedLatitude: null, reportedLongitude: null, unitLatitude: null, unitLongitude: null, unitReportedDistance: null,
    isWeb: false, notification: null,
});
const get = (b: AvailabilityBase, id: number) => b.nodes.find(n => n.id === id)!;
const blocked = (b: AvailabilityBase, id: number) => cascadeInfoFromBase(b, String(id)).underCascade;

describe('cascata no aparelho', () => {
    it('não altera a base recebida', () => {
        const original = base();
        applyReportToBase(original, report(A, false));
        expect(get(original, A).last_is_available).toBe(true);
    });

    it('informe grava situação, horário, motivo, observação e foto do nó', () => {
        const b = applyReportToBase(base(), report(A, false), 'file:///foto');
        expect(get(b, A)).toMatchObject({
            last_is_available: false, last_asset_available_rate: 0, last_reported_at: '2026-11-28 10:00:00',
            last_comments: 'campo', last_asset_unavailable_reason_id: 2, last_reported_user_id: 5, local_photo_url: 'file:///foto', cascade_parent_id: A,
        });
    });

    it('pai indisponível força o filho; filho com outro pai disponível segue', () => {
        const b = applyReportToBase(base(), report(A, false));
        expect(get(b, B)).toMatchObject({ last_is_available: false, cascade_parent_id: A, last_asset_available_rate: 0 });
        expect(get(b, B).pre_cascade_state).toMatchObject({ last_is_available: true, last_comments: 'obs 2' });
        expect(get(b, C).last_is_available).toBe(true);
        expect(cascadeInfoFromBase(b, String(B))).toEqual({ underCascade: true, cascadeRootName: 'N1' });
        expect(blocked(b, C)).toBe(false);
    });

    it('os dois pais indisponíveis forçam o filho', () => {
        const b = applyReportToBase(applyReportToBase(base({ [D]: { last_is_available: true } }), report(A, false)), report(D, false, '2026-11-28 10:05:00'));
        expect(get(b, C).last_is_available).toBe(false);
        expect(blocked(b, C)).toBe(true);
    });

    it('pai disponível restaura os filhos forçados ao estado anterior', () => {
        const down = applyReportToBase(base(), report(A, false));
        const b = applyReportToBase(down, report(A, true, '2026-11-28 11:00:00'));
        expect(get(b, A)).toMatchObject({ last_is_available: true, last_asset_available_rate: 0.25, cascade_parent_id: null });
        expect(get(b, B)).toMatchObject({ last_is_available: true, cascade_parent_id: null, pre_cascade_state: null, last_comments: 'obs 2' });
        expect(blocked(b, B)).toBe(false);
    });

    it('quem já estava indisponível continua, com o próprio motivo', () => {
        const down = applyReportToBase(base({ [B]: { last_is_available: false, last_comments: 'quebrado' } }), report(A, false));
        expect(get(down, B).cascade_parent_id).toBeNull();
        const b = applyReportToBase(down, report(A, true, '2026-11-28 11:00:00'));
        expect(get(b, B)).toMatchObject({ last_is_available: false, last_comments: 'quebrado' });
    });

    it('informe em setor bloqueado não altera nada', () => {
        const down = applyReportToBase(base(), report(A, false));
        expect(applyReportToBase(down, report(B, true, '2026-11-28 11:00:00'))).toEqual(down);
    });

    it('informe mais antigo que o do setor não altera', () => {
        const b = base({ [A]: { last_reported_at: '2026-11-28 11:00:00' } });
        expect(applyReportToBase(b, report(A, false))).toEqual(b);
    });

    it('indisponível antigo não derruba filho informado depois', () => {
        const b = base({ [B]: { last_reported_at: '2026-11-28 11:00:00' } });
        expect(applyReportToBase(b, report(A, false))).toEqual(b);
    });

    it('com milhares de setores continua rápido (todas as unidades no aparelho)', () => {
        const nodes: any[] = [];
        for (let unit = 100; unit < 600; unit++) {
            for (let i = 0; i < 20; i++) nodes.push(node(unit * 100 + i, { unit_id: unit, parent_id: i === 0 || i > 9 ? null : unit * 100 }));
        }
        const big: AvailabilityBase = { ...base(), nodes, links: [] };
        const started = Date.now();
        let current = big;
        for (let i = 0; i < 10; i++) current = applyReportToBase(current, { ...report(10000, i % 2 === 1, `2026-11-28 1${i}:00:00`), unitId: 100 });
        unitTagItemsFromBase(current, '100', '3');
        expect(Date.now() - started).toBeLessThan(1500);
        expect(current.nodes).toHaveLength(10000);
    });

});

describe('situação de uma unidade vinda do servidor', () => {
    const current = (): AvailabilityBase => ({
        ...base(),
        nodes: [...base().nodes, node(9, { unit_id: 14 })],
        tagViews: [{ id: A, unit_id: 13 }, { id: 9, unit_id: 14 }],
        links: [{ unit_asset_tag_id: C, parent_id: D }, { unit_asset_tag_id: 9, parent_id: 10 }],
    });

    it('troca setores e vínculos só dessa unidade', () => {
        const fresh = { nodes: [node(A, { last_asset_available_rate: 0 })], tagViews: [{ id: A, unit_id: 13 }], links: [] };
        const b = replaceUnitStatus(current(), 13, fresh);
        expect(b.nodes.map(n => n.id).sort()).toEqual([A, 9]);
        expect(get(b, A).last_asset_available_rate).toBe(0);
        expect(b.tagViews).toHaveLength(2);
        expect(b.links).toEqual([{ unit_asset_tag_id: 9, parent_id: 10 }]);
        expect(cascadeInfoFromBase(b, String(A)).underCascade).toBe(false);
    });

    it('sem diferença devolve a mesma base', () => {
        const start = current();
        const same = { nodes: start.nodes.filter(n => n.unit_id === 13), tagViews: [{ id: A, unit_id: 13 }], links: [{ unit_asset_tag_id: C, parent_id: D }] };
        expect(replaceUnitStatus(start, 13, same)).toBe(start);
    });
});

describe('visão reduzida a nomes', () => {
    const slim = (): AvailabilityBase => ({ ...base(), tagViews: [A, B, C, D].map(id => ({ id, unit_id: 13, tag_description: 'MEDICAO' })) });

    it('cartão do setor soma os pesos vindos da tabela', () => {
        expect(unitTagGroupsFromBase(slim(), '13')).toEqual([expect.objectContaining({ id: '3', name: 'MEDICAO', progress: 100, subtitle: '4 Posições' })]);
    });

    it('formulário recebe as colunas da tabela junto dos nomes', () => {
        expect(unitTagDetailFromBase(slim(), String(B))).toMatchObject({
            id: B, unit_id: 13, asset_tag_id: 3, asset_tag_tag_sub_description: 'N2', asset_available_rate: 0.25,
            tag_description: 'MEDICAO', isAvailable: true,
        });
    });
});
