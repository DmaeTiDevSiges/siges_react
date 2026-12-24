import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CompactFilterBar, type CompactFilterBarProps } from './CompactFilterBar';
import type { FilterValues } from './filterFields';
import { HeaderFilterContext, type HeaderFilterEntry } from '../../contexts/HeaderFilterContext';

jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));
// Equipes por contrato, já agrupadas: contrato 1 tem 7 e 8; contrato 2 tem 8 e 9.
jest.mock('../../hooks/useContractTeamOptions', () => {
    const team = (id: string) => ({ value: id, label: `Equipe ${id}`, parentId: 'company:1' });
    const of = (...ids: string[]) => ({ options: [{ value: 'company:1', label: 'Prestadora', isGroup: true }, ...ids.map(team)], loading: false, grouped: true });
    const byContract: Record<string, unknown> = { '1': of('7', '8'), '2': of('8', '9'), all: of('7', '8', '9') };
    return { useContractTeamOptions: (_c: unknown, ids: string[] = []) => byContract[ids.length === 1 ? ids[0] : 'all'] };
});

const opt = (id: string, description: string) => ({ id, description });
const filterSelectOptions = {
    contracts: [opt('1', 'Contrato A'), opt('2', 'Contrato B')],
    orderTypes: [opt('10', 'Corretiva'), opt('11', 'Preventiva')],
    systems: [opt('5', 'Água'), opt('6', 'Esgoto')],
    subSystems: [opt('51', 'Bombeamento'), opt('52', 'Reservação')],
    units: [opt('1', 'EBAT 1'), opt('9', 'EBAT 9')],
};

let applied: FilterValues;
let draft: FilterValues;
let setAppliedFromOutside: (v: FilterValues) => void;
const onApply = jest.fn();
const onSystem = jest.fn();

const Screen: React.FC<{ initialApplied: FilterValues; initialDraft?: FilterValues; refuse?: boolean; unstable?: boolean } & Partial<CompactFilterBarProps>> = ({ initialApplied, initialDraft, refuse, unstable, ...over }) => {
    const [appliedState, setApplied] = useState(initialApplied);
    const [draftState, setDraft] = useState<FilterValues>(initialDraft ?? initialApplied);
    applied = appliedState;
    draft = draftState;
    setAppliedFromOutside = setApplied;
    const parent = (key: string, child: string) => (ids: string[]) => setDraft(prev => ({ ...prev, [key]: ids, [child]: [] }));
    return (
        <CompactFilterBar
            draft={draftState}
            setDraft={setDraft}
            applied={unstable ? { ...appliedState } : appliedState}
            onApply={() => {
                onApply();
                if (refuse || !(draftState.contractId as string[])?.length) return false;
                setApplied({ ...draftState });
                return true;
            }}
            filterSelectOptions={filterSelectOptions}
            unitSubTypes={[]}
            assetTagSubOptions={[]}
            orderSubTypes={[opt('100', 'Elétrica'), opt('101', 'Mecânica')]}
            handleSystemChange={ids => { onSystem(ids); parent('systemParentId', 'systemId')(ids); }}
            handleParentUnitTypeChange={parent('unitTypeParentId', 'unitTypeId')}
            handleOrderTypeChange={parent('orderTypeId', 'orderTypeSubId')}
            handleSectorChange={parent('assetTagId', 'assetTagSubId')}
            requireContract
            {...over}
        />
    );
};

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const openPanel = () => click(/^Filtros/);
const panel = () => screen.queryByRole('dialog', { name: 'Filtros' });
const inPanel = (name: string | RegExp) => within(panel()!).getByRole('button', { name });
/** Marca só `name` na escolha de itens e confirma. */
const pickOnly = (dialogName: string, name: string) => {
    const dialog = screen.getByRole('dialog', { name: dialogName });
    const all = within(dialog).getByRole('checkbox', { name: /Selecionar ou desmarcar/ });
    if (!(all as HTMLInputElement).checked) fireEvent.click(all);
    fireEvent.click(all);
    fireEvent.click(within(dialog).getByText(name));
    fireEvent.click(within(dialog).getByRole('button', { name: 'CONFIRMAR' }));
};
const base = { contractId: ['1'], orderTypeId: ['10'], orderTypeSubId: ['100'] };

beforeEach(() => { jest.clearAllMocks(); });

describe('etiquetas', () => {
    it('mostra o que está aplicado e o número de filtros em uso', () => {
        render(<Screen initialApplied={{ contractId: ['1'], orderTypeId: ['10'] }} />);
        expect(screen.getByRole('button', { name: 'Filtros, 2 em uso' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Contrato: Contrato A' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Tipo OS: Corretiva' })).toBeInTheDocument();
    });

    it('✕ remove o filtro e os dependentes, aplicando uma vez', () => {
        render(<Screen initialApplied={base} />);
        click('Remover filtro Tipo OS');
        expect(applied).toEqual(expect.objectContaining({ contractId: ['1'], orderTypeId: [], orderTypeSubId: [] }));
        expect(onApply).toHaveBeenCalledTimes(1);
    });

    it('✕ não aplica escolhas antigas que ficaram no rascunho', () => {
        render(<Screen initialApplied={base} initialDraft={{ ...base, unitId: ['9'], systemParentId: ['5'] }} />);
        click('Remover filtro Tipo OS');
        expect(applied.orderTypeId).toEqual([]);
        expect(applied.unitId ?? []).toEqual([]);
        expect(applied.systemParentId ?? []).toEqual([]);
    });

    it('tocar na etiqueta edita e aplica na hora', () => {
        render(<Screen initialApplied={base} />);
        click('Tipo OS: Corretiva');
        pickOnly('Filtrar por Tipo OS', 'Preventiva');
        expect(applied).toEqual(expect.objectContaining({ orderTypeId: ['11'], orderTypeSubId: [] }));
        expect(onApply).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('contrato obrigatório não tem ✕', () => {
        render(<Screen initialApplied={base} />);
        expect(screen.queryByRole('button', { name: 'Remover filtro Contrato' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Remover filtro Tipo OS' })).toBeInTheDocument();
    });

    it('esvaziar o contrato pela etiqueta é recusado e nada muda', () => {
        render(<Screen initialApplied={base} />);
        click('Contrato: Contrato A');
        const dialog = screen.getByRole('dialog', { name: 'Filtrar por Contrato' });
        fireEvent.click(within(dialog).getByText('Contrato A'));
        fireEvent.click(within(dialog).getByRole('button', { name: 'CONFIRMAR' }));
        expect(applied.contractId).toEqual(['1']);
        expect(draft.contractId).toEqual(['1']);
    });

    it('trocar o contrato tira a equipe que não é dele', async () => {
        render(<Screen initialApplied={{ contractId: ['1'], responsibleTeamId: ['7', '8'] }} />);
        click('Contrato: Contrato A');
        pickOnly('Filtrar por Contrato', 'Contrato B');
        await waitFor(() => expect(applied).toEqual(expect.objectContaining({ contractId: ['2'], responsibleTeamId: ['8'] })));
    });

    it('trocar o contrato tira a equipe mesmo com `applied` recriado a cada render (Visitas)', async () => {
        render(<Screen unstable initialApplied={{ contractId: ['1'], responsibleTeamId: ['7'], unitId: ['9'] }} />);
        click('Contrato: Contrato A');
        pickOnly('Filtrar por Contrato', 'Contrato B');
        await waitFor(() => expect(applied).toEqual(expect.objectContaining({ contractId: ['2'], responsibleTeamId: [] })));
        onApply.mockClear();
        click('Remover filtro Unidades');
        expect(applied).toEqual(expect.objectContaining({ contractId: ['2'], unitId: [] }));
        expect(onApply).toHaveBeenCalledTimes(1);
    });

    it('acompanham filtros mudados por fora da barra', () => {
        render(<Screen initialApplied={base} />);
        act(() => setAppliedFromOutside({ contractId: ['1'], unitId: ['9'] }));
        expect(screen.getByRole('button', { name: 'Unidades: EBAT 9' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Tipo OS/ })).toBeNull();
    });

    it('remover Sistema usa o limpar da tela, quando existe', () => {
        const onClearSystem = jest.fn();
        render(<Screen initialApplied={{ contractId: ['1'], systemParentId: ['5'] }} onClearSystem={onClearSystem} />);
        click('Remover filtro Sistema');
        expect(onClearSystem).toHaveBeenCalledTimes(1);
        expect(onSystem).not.toHaveBeenCalled();
    });

    it('documento: edita o texto e aplica', () => {
        render(<Screen initialApplied={{ ...base, requestedServicesDoc: 'ABC' }} showDocumentFilter />);
        click('Documento: ABC');
        const dialog = screen.getByRole('dialog', { name: 'Filtrar por Documento' });
        fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: ' XYZ ' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
        expect(applied.requestedServicesDoc).toBe('XYZ');
    });
});

describe('painel', () => {
    it('mudar sem aplicar não mexe nas etiquetas nem na lista', () => {
        render(<Screen initialApplied={base} />);
        openPanel();
        fireEvent.click(inPanel('Tipo OS: Corretiva'));
        pickOnly('Filtrar por Tipo OS', 'Preventiva');
        expect(inPanel('Tipo OS: Preventiva')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Remover filtro Tipo OS' })).toBeInTheDocument();
        expect(applied).toEqual(base);
        expect(onApply).not.toHaveBeenCalled();
    });

    it('fechar descarta e recarrega a lista dependente do que está aplicado', () => {
        render(<Screen initialApplied={{ contractId: ['1'], systemParentId: ['5'], systemId: ['51'] }} />);
        openPanel();
        fireEvent.click(inPanel('Sistema: Água'));
        pickOnly('Filtrar por Sistema', 'Esgoto');
        fireEvent.click(inPanel('Fechar'));
        expect(onSystem).toHaveBeenLastCalledWith(['5']);
        expect(draft).toEqual(expect.objectContaining({ systemParentId: ['5'], systemId: ['51'] }));
        expect(onApply).not.toHaveBeenCalled();
    });

    it('abrir com rascunho antigo começa do que está aplicado', () => {
        render(<Screen initialApplied={base} initialDraft={{ ...base, unitId: ['9'] }} />);
        openPanel();
        expect(inPanel('Unidades: Todos')).toBeInTheDocument();
    });

    it('mudar e aplicar: aplica uma vez e fecha', () => {
        render(<Screen initialApplied={base} />);
        openPanel();
        fireEvent.click(inPanel('Tipo OS: Corretiva'));
        pickOnly('Filtrar por Tipo OS', 'Preventiva');
        fireEvent.click(inPanel('Aplicar filtros'));
        expect(applied.orderTypeId).toEqual(['11']);
        expect(onApply).toHaveBeenCalledTimes(1);
        expect(panel()).toBeNull();
    });

    it('recusado pela tela: continua aberto', () => {
        render(<Screen initialApplied={base} refuse />);
        openPanel();
        fireEvent.click(inPanel('Aplicar filtros'));
        expect(panel()).not.toBeNull();
    });

    it('Limpar mantém contrato e só vale ao aplicar', () => {
        render(<Screen initialApplied={{ ...base, unitId: ['9'], systemParentId: ['5'] }} />);
        openPanel();
        fireEvent.click(inPanel('Limpar'));
        expect(applied.unitId).toEqual(['9']);
        fireEvent.click(inPanel('Aplicar filtros'));
        expect(applied).toEqual(expect.objectContaining({ contractId: ['1'], unitId: [], systemParentId: [], orderTypeId: [], orderTypeSubId: [] }));
    });

    it('trocar o contrato e aplicar tira a equipe que não é dele', async () => {
        render(<Screen initialApplied={{ contractId: ['1'], responsibleTeamId: ['7'] }} />);
        openPanel();
        fireEvent.click(inPanel('Contrato: Contrato A'));
        pickOnly('Filtrar por Contrato', 'Contrato B');
        await waitFor(() => expect(inPanel('Eq. responsável: Todos')).toBeInTheDocument());
        fireEvent.click(inPanel('Aplicar filtros'));
        expect(applied).toEqual(expect.objectContaining({ contractId: ['2'], responsibleTeamId: [] }));
    });
});

describe('período e busca', () => {
    it('período abre a escolha de datas e não tem ✕', () => {
        const onClick = jest.fn();
        render(<Screen initialApplied={base} period={{ label: '01/12 a 23/12', onClick }} />);
        click('Período: 01/12 a 23/12');
        expect(onClick).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', { name: /Remover filtro Per/ })).toBeNull();
    });

    it('a lupa abre o campo; Enter pesquisa; fechar volta às etiquetas', () => {
        const search = { value: '123', onChange: jest.fn(), onSubmit: jest.fn(), isBusy: false };
        render(<Screen initialApplied={base} search={search} />);
        click('Buscar SS/OS');
        const input = screen.getByRole('textbox', { name: 'Buscar SS/OS' });
        expect(screen.queryByRole('button', { name: 'Tipo OS: Corretiva' })).toBeNull();
        fireEvent.change(input, { target: { value: '1234' } });
        expect(search.onChange).toHaveBeenCalledWith('1234');
        fireEvent.submit(input);
        expect(search.onSubmit).toHaveBeenCalledTimes(1);
        click('Fechar busca');
        expect(screen.getByRole('button', { name: 'Tipo OS: Corretiva' })).toBeInTheDocument();
    });

    it('sem busca na tela, sem lupa', () => {
        render(<Screen initialApplied={base} />);
        expect(screen.queryByRole('button', { name: 'Buscar SS/OS' })).toBeNull();
    });
});

describe('ligação com o topo', () => {
    const setEntry = jest.fn<void, [HeaderFilterEntry | null]>();
    const inHeader = (collapsed: boolean, children: React.ReactNode) => (
        <HeaderFilterContext.Provider value={{ collapsed, setEntry }}>{children}</HeaderFilterContext.Provider>
    );

    it('publica o número e tira ao sair', () => {
        const { unmount } = render(inHeader(false, <Screen initialApplied={base} />));
        expect(setEntry).toHaveBeenLastCalledWith({ count: 3, open: expect.any(Function) });
        click('Remover filtro Tipo OS');
        expect(setEntry).toHaveBeenLastCalledWith({ count: 1, open: expect.any(Function) });
        unmount();
        expect(setEntry).toHaveBeenLastCalledWith(null);
    });

    it('topo encolhido: linha recolhida; o painel aberto pelo topo aparece', () => {
        render(inHeader(true, <Screen initialApplied={base} />));
        expect(screen.queryByRole('button', { name: /^Filtros/ })).toBeNull();
        act(() => setEntry.mock.calls.at(-1)![0]!.open());
        expect(panel()).not.toBeNull();
        expect(panel()!.closest('[aria-hidden="true"]')).toBeNull();
    });

    it('a faixa abaixo da linha não se recolhe com o topo', () => {
        render(inHeader(true, <Screen initialApplied={base} below={<p>líderes</p>} />));
        expect(screen.getByText('líderes').closest('[aria-hidden="true"]')).toBeNull();
    });
});
