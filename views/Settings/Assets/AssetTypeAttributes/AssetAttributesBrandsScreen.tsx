import React, { useState, useEffect } from 'react';
import { AssetAttributeGroup, AssetAttributeGroupOption } from '../../../../types';
import { assetAttributeGroupsService } from '../../../../services/assets/assetAttributeGroupsService';
import { Loading } from '../../../../components/ui/Loading';
import { Input } from '../../../../components/ui/Input';
import { Button } from '../../../../components/ui/Button';
import { IconButton } from '../../../../components/ui/IconButton';
import { ConfirmDeleteModal } from '../../../../components/ui/ConfirmDeleteModal';
import { Modal } from '../../../../components/ui/Modal';
import { ButtonSave } from '../../../../components/ui/ButtonSave';
import { SearchInput } from '../../../../components/ui/SearchInput';
import { toast } from 'sonner';

const normalize = (text?: string) =>
    (text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Formulário do modal: sem `id` é cadastro, com `id` é edição. */
type FormState = { type: 'group' | 'option'; id?: string; name: string; description: string };

export const AssetAttributesBrandsScreen: React.FC = () => {
    const [groups, setGroups] = useState<AssetAttributeGroup[]>([]);
    const [selectedGroup, setSelectedGroup] = useState<AssetAttributeGroup | null>(null);
    const [options, setOptions] = useState<AssetAttributeGroupOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingOptions, setLoadingOptions] = useState(false);
    const [search, setSearch] = useState('');
    const [form, setForm] = useState<FormState | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [removeTarget, setRemoveTarget] = useState<{ type: 'group' | 'option'; id: string; name: string } | null>(null);
    const [isRemoving, setIsRemoving] = useState(false);

    useEffect(() => {
        loadGroups();
    }, []);

    useEffect(() => {
        setSearch('');
        if (selectedGroup) {
            loadOptions(selectedGroup.id);
        }
    }, [selectedGroup?.id]);

    const loadGroups = async () => {
        setLoading(true);
        try {
            const data = await assetAttributeGroupsService.getGroups();
            setGroups(data);
        } catch (error) {
            console.error('Error loading groups:', error);
        } finally {
            setLoading(false);
        }
    };

    const loadOptions = async (groupId: string) => {
        setLoadingOptions(true);
        try {
            const data = await assetAttributeGroupsService.getOptionsByGroup(groupId);
            setOptions(data);
        } catch (error) {
            console.error('Error loading options:', error);
        } finally {
            setLoadingOptions(false);
        }
    };

    const saveGroup = async ({ id }: FormState, name: string, description?: string) => {
        if (!id) {
            const created = await assetAttributeGroupsService.createGroup(name, description);
            setGroups(prev => [...prev, created].sort((a, b) => a.group.localeCompare(b.group)));
            toast.success('Grupo criado!');
            return;
        }
        await assetAttributeGroupsService.updateGroup(id, name, description);
        setGroups(prev => prev.map(g => g.id === id ? { ...g, group: name, description } : g));
        setSelectedGroup(prev => prev?.id === id ? { ...prev, group: name, description } : prev);
        toast.success('Grupo atualizado!');
    };

    const saveOption = async ({ id }: FormState, name: string, description?: string) => {
        if (!id) {
            if (!selectedGroup) return;
            const created = await assetAttributeGroupsService.createOption(selectedGroup.id, name, description);
            setOptions(prev => [...prev, created]);
            setSearch('');
            toast.success('Opção adicionada!');
            return;
        }
        await assetAttributeGroupsService.updateOption(id, name, description);
        setOptions(prev => prev.map(o => o.id === id ? { ...o, group: name, description } : o));
        toast.success('Opção atualizada!');
    };

    const handleSave = async () => {
        if (!form || !form.name.trim() || isSaving) return;
        const name = form.name.trim();
        const description = form.description.trim() || undefined;
        const isGroup = form.type === 'group';
        setIsSaving(true);
        try {
            await (isGroup ? saveGroup : saveOption)(form, name, description);
            setForm(null);
        } catch (error: any) {
            if (error?.message?.includes('unique')) {
                toast.error(isGroup ? 'Já existe um grupo com esse nome.' : 'Já existe uma opção com esse nome neste grupo.');
            } else {
                toast.error(isGroup ? 'Erro ao salvar grupo.' : 'Erro ao salvar opção.');
            }
        } finally {
            setIsSaving(false);
        }
    };

    const closeForm = () => {
        if (!isSaving) setForm(null);
    };

    const handleDeleteGroup = async () => {
        if (!removeTarget || removeTarget.type !== 'group') return;
        setIsRemoving(true);
        try {
            await assetAttributeGroupsService.deleteGroup(removeTarget.id);
            setGroups(prev => prev.filter(g => g.id !== removeTarget.id));
            if (selectedGroup?.id === removeTarget.id) {
                setSelectedGroup(null);
                setOptions([]);
            }
            setRemoveTarget(null);
            toast.success('Grupo removido!');
        } catch (error) {
            toast.error('Erro ao remover grupo.');
        } finally {
            setIsRemoving(false);
        }
    };

    const handleDeleteOption = async () => {
        if (!removeTarget || removeTarget.type !== 'option') return;
        setIsRemoving(true);
        try {
            await assetAttributeGroupsService.deleteOption(removeTarget.id);
            setOptions(prev => prev.filter(o => o.id !== removeTarget.id));
            setRemoveTarget(null);
            toast.success('Opção removida!');
        } catch (error) {
            toast.error('Erro ao remover opção.');
        } finally {
            setIsRemoving(false);
        }
    };

    const handleConfirmDelete = () => {
        if (removeTarget?.type === 'group') handleDeleteGroup();
        else handleDeleteOption();
    };

    const term = normalize(search.trim());
    const filteredOptions = options.filter(o => normalize(o.group).includes(term) || normalize(o.description).includes(term));
    const formTitle = form
        ? form.type === 'group'
            ? form.id ? 'Editar Grupo' : 'Novo Grupo'
            : form.id ? 'Editar Opção' : 'Nova Opção'
        : '';

    return (
        <div className="flex h-full bg-background-light dark:bg-background-dark">
            {/* Left Panel - Groups */}
            <div className="w-80 border-r border-slate-200 dark:border-white/10 flex flex-col">
                <div className="p-4 border-b border-slate-200 dark:border-white/10">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-black uppercase tracking-widest text-slate-400">Grupos</h2>
                        <Button variant="primary" aria-label="Novo grupo" onClick={() => setForm({ type: 'group', name: '', description: '' })}>
                            <span className="material-symbols-outlined text-[16px]">add</span>
                        </Button>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto">
                    {loading ? (
                        <div className="flex justify-center py-8"><Loading size="sm" /></div>
                    ) : groups.length === 0 ? (
                        <div className="text-center py-8 text-slate-500 text-xs">Nenhum grupo cadastrado</div>
                    ) : (
                        groups.map(group => (
                            <div
                                key={group.id}
                                onClick={() => setSelectedGroup(group)}
                                className={`flex items-center justify-between px-4 py-3 cursor-pointer border-b border-slate-100 dark:border-white/5 transition-colors ${
                                    selectedGroup?.id === group.id
                                        ? 'bg-primary/10 border-l-2 border-l-primary'
                                        : 'hover:bg-slate-50 dark:hover:bg-white/5'
                                }`}
                            >
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{group.group}</p>
                                    {group.description && <p className="text-[10px] text-slate-400 truncate">{group.description}</p>}
                                </div>
                                <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                                    <IconButton ariaLabel="Editar grupo" icon="edit" variant="ghost" className="text-slate-400! w-6! h-6!" onClick={() => setForm({ type: 'group', id: group.id, name: group.group, description: group.description || '' })} />
                                    <IconButton ariaLabel="Excluir grupo" icon="delete" variant="danger" className="w-8! h-8!" onClick={() => setRemoveTarget({ type: 'group', id: group.id, name: group.group })} />
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Right Panel - Options */}
            <div className="flex-1 flex flex-col">
                {selectedGroup ? (
                    <>
                        <div className="p-4 border-b border-slate-200 dark:border-white/10">
                            <h2 className="text-sm font-black uppercase tracking-widest text-slate-400">
                                Opções de {selectedGroup.group}
                            </h2>
                        </div>
                        <div className="p-4 border-b border-slate-200 dark:border-white/10">
                            <div className="flex gap-2">
                                <SearchInput
                                    placeholder="Pesquisar opção..."
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    onClear={() => setSearch('')}
                                    containerClassName="flex-1"
                                />
                                <Button variant="primary" aria-label="Nova opção" onClick={() => setForm({ type: 'option', name: '', description: '' })}>
                                    <span className="material-symbols-outlined text-[18px]">add</span>
                                </Button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto">
                            {loadingOptions ? (
                                <div className="flex justify-center py-8"><Loading size="sm" /></div>
                            ) : options.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                                    <span className="material-symbols-outlined text-4xl mb-2">inventory_2</span>
                                    <p className="text-xs">Nenhuma opção cadastrada</p>
                                </div>
                            ) : filteredOptions.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                                    <span className="material-symbols-outlined text-4xl mb-2">search_off</span>
                                    <p className="text-xs">Nenhuma opção encontrada</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100 dark:divide-white/5">
                                    {filteredOptions.map(option => (
                                        <div key={option.id} className="flex items-center justify-between px-4 py-3">
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{option.group}</p>
                                                {option.description && <p className="text-[10px] text-slate-400 truncate">{option.description}</p>}
                                            </div>
                                            <div className="flex gap-1">
                                                <IconButton ariaLabel="Editar opção"
                                                    icon="edit"
                                                    variant="ghost"
                                                    className="text-slate-400! w-6! h-6!"
                                                    onClick={() => setForm({ type: 'option', id: option.id, name: option.group, description: option.description || '' })}
                                                />
                                                <IconButton ariaLabel="Excluir opção"
                                                    icon="delete"
                                                    variant="danger"
                                                    className="w-8! h-8!"
                                                    onClick={() => setRemoveTarget({ type: 'option', id: option.id, name: option.group })}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
                        <span className="material-symbols-outlined text-5xl mb-3">inventory_2</span>
                        <p className="text-sm">Selecione um grupo para ver as opções</p>
                    </div>
                )}
            </div>

            <Modal isOpen={!!form} onClose={closeForm} title={formTitle} maxWidth="md" noPadding>
                {form && (
                    <form onSubmit={e => { e.preventDefault(); handleSave(); }}>
                        <div className="p-[24px] space-y-4">
                            {form.type === 'option' && selectedGroup && (
                                <p className="text-xs text-slate-400">Grupo: {selectedGroup.group}</p>
                            )}
                            <Input
                                label="Nome"
                                required
                                value={form.name}
                                onChange={e => setForm({ ...form, name: e.target.value })}
                                autoFocus
                            />
                            <Input
                                label="Descrição"
                                value={form.description}
                                onChange={e => setForm({ ...form, description: e.target.value })}
                            />
                        </div>
                        {/* Botão oculto: permite salvar com Enter */}
                        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
                        <ButtonSave
                            onSave={handleSave}
                            onCancel={closeForm}
                            isSaving={isSaving}
                            disabled={!form.name.trim()}
                        />
                    </form>
                )}
            </Modal>

            <ConfirmDeleteModal
                isOpen={!!removeTarget}
                onClose={() => setRemoveTarget(null)}
                onConfirm={handleConfirmDelete}
                title={removeTarget?.type === 'group' ? 'Remover Grupo' : 'Remover Opção'}
                description={removeTarget?.type === 'group'
                    ? <>O grupo <strong>{removeTarget.name}</strong> e todas as suas opções serão removidos.</>
                    : <>A opção <strong>{removeTarget?.name}</strong> será removida.</>}
                isLoading={isRemoving}
            />
        </div>
    );
};
