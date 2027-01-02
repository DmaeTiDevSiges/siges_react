import { ageLabel, ageLevel, daysSince, priorityLabel, situationText, sortOrders } from './orderAttention';

const now = new Date('2026-12-25T02:00:00Z'); // 24/12 às 23h em Brasília

it('conta dias de calendário no horário de Brasília', () => {
    expect(daysSince('2026-12-24T00:10:00', now)).toBe(0);
    expect(daysSince('2026-12-23T23:59:00', now)).toBe(1);
    expect(daysSince('2026-10-06T12:09:00', now)).toBe(79);
    expect(daysSince(undefined, now)).toBeNull();
    expect(daysSince('inválida', now)).toBeNull();
});

it('texto e nível da idade', () => {
    expect([0, 1, 22].map(ageLabel)).toEqual(['hoje', 'ontem', '22 dias']);
    expect([15, 16, 30, 31].map(ageLevel)).toEqual(['normal', 'warning', 'warning', 'late']);
});

it('prioridade por extenso; código desconhecido fica como veio', () => {
    expect(['AT', 'md', 'BX', 'XX', undefined].map(priorityLabel)).toEqual(['Alta', 'Média', 'Baixa', 'XX', '']);
});

it('ordena sem alterar a lista original', () => {
    const list = [
        { id: 'baixaVelha', priorityCode: 'BX', requestedAt: '2026-01-01T08:00:00' },
        { id: 'altaNova', priorityCode: 'AT', requestedAt: '2026-12-20T08:00:00' },
        { id: 'semData', priorityCode: 'AT' },
        { id: 'altaVelha', priorityCode: 'AT', requestedAt: '2026-10-01T08:00:00' },
        { id: 'semPrioridade', requestedAt: '2025-01-01T08:00:00' },
    ] as any[];
    const ids = (sort: any) => sortOrders(list, sort).map(o => o.id);
    expect(ids('urgent')).toEqual(['altaVelha', 'altaNova', 'semData', 'baixaVelha', 'semPrioridade']);
    expect(ids('oldest')).toEqual(['semPrioridade', 'baixaVelha', 'altaVelha', 'altaNova', 'semData']);
    expect(ids('newest')).toEqual(['altaNova', 'altaVelha', 'baixaVelha', 'semPrioridade', 'semData']);
    expect(list[0].id).toBe('baixaVelha');
});

it('situação com acento, mesmo que o banco mande sem', () => {
    expect(situationText({ statusId: 2, statusDescription: 'AVALIACAO' } as any)).toBe('Avaliação');
    expect(situationText({ statusId: 5, statusDescription: 'EXECUCAO' } as any)).toBe('Execução');
});
