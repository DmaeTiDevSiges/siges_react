import React, { useState, useEffect } from 'react';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { dataService } from '../../services/dataService';
import { toast } from 'sonner';
import { UnitPositionMap } from '../../components/units/UnitPositionMap';
import { Coords, toCoords } from '../../utils/geo';

interface SectorData {
    id: number;
    asset_tag_id: number;
    asset_tag_sub_id: number | null;
    asset_tag_tag_sub_description: string | null;
    operation_unit: string | null;
    requires_recorder?: boolean | null;
    asset_available_rate: number | null;
    flow_rate_is_visible: boolean;
    flow_rate_unit: string | null;
    flow_rate_min: number | null;
    flow_rate_max: number | null;
    power_is_visible: boolean;
    power_unit: string | null;
    power_min: number | null;
    power_max: number | null;
    pressure_is_visible: boolean;
    pressure_unit: string | null;
    pressure_min: number | null;
    pressure_max: number | null;
    latitude?: number | null;
    longitude?: number | null;
    address?: string | null;
    is_active: boolean;
}

interface UnitAssetTagFormProps {
    isOpen: boolean;
    onClose: () => void;
    unitId: string;
    unitDescription?: string;
    onCreated?: () => void;
    sectorData?: SectorData | null;
    /** Coordenada da unidade, só para centralizar o mapa. */
    unitCenter?: Coords | null;
}

interface AssetTagOption {
    id: string;
    code: string;
    description: string;
}

interface AssetTagSubOption {
    id: string;
    parentId: string;
    code: string;
    description: string;
}

interface MeasurementRow {
    visible: boolean;
    name: string;
    min: string;
    max: string;
}

const formatDecimal = (val: string): string => {
    const digits = val.replace(/[^\d]/g, '').replace(/^0+/, '');
    if (!digits) return '0,00';
    const padded = digits.padStart(3, '0');
    return `${padded.slice(0, -2)},${padded.slice(-2)}`;
};

const MeasurementRowComponent: React.FC<{
    label: string;
    row: MeasurementRow;
    onChange: (updated: MeasurementRow) => void;
}> = ({ label, row, onChange }) => (
    <div className="flex items-center gap-2">
        <button
            type="button"
            onClick={() => onChange({ ...row, visible: !row.visible })}
            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 mt-5 ${
                row.visible ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
            }`}
        >
            <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                    row.visible ? 'translate-x-5' : ''
                }`}
            />
        </button>
        <div className="flex-1 min-w-0">
            <Input
                label={label}
                value={row.name}
                onChange={(e) => onChange({ ...row, name: e.target.value })}
                placeholder="Un."
            />
        </div>
        <div className="flex-1 min-w-0">
            <Input
                label="Mín"
                value={row.min}
                onChange={(e) => onChange({ ...row, min: formatDecimal(e.target.value) })}
                placeholder="0,00"
            />
        </div>
        <div className="flex-1 min-w-0">
            <Input
                label="Máx"
                value={row.max}
                onChange={(e) => onChange({ ...row, max: formatDecimal(e.target.value) })}
                placeholder="0,00"
            />
        </div>
    </div>
);

export const UnitAssetTagForm: React.FC<UnitAssetTagFormProps> = ({
    isOpen,
    onClose,
    unitId,
    unitDescription,
    onCreated,
    sectorData,
    unitCenter = null
}) => {
    const [assetTags, setAssetTags] = useState<AssetTagOption[]>([]);
    const [assetTagSubs, setAssetTagSubs] = useState<AssetTagSubOption[]>([]);
    const [selectedTagId, setSelectedTagId] = useState('');
    const [selectedSubId, setSelectedSubId] = useState('');
    const [operationUnit, setOperationUnit] = useState('');
    const [requiresRecorder, setRequiresRecorder] = useState(false);
    const [availabilityRate, setAvailabilityRate] = useState('0,00000');
    const [isActive, setIsActive] = useState(true);
    const [location, setLocation] = useState<Coords | null>(null);
    const [address, setAddress] = useState('');
    const [loading, setLoading] = useState(false);
    const [loadingTags, setLoadingTags] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<number | null>(null);

    const [flowRate, setFlowRate] = useState<MeasurementRow>({ visible: false, name: '', min: '0,00', max: '0,00' });
    const [power, setPower] = useState<MeasurementRow>({ visible: false, name: '', min: '0,00', max: '0,00' });
    const [pressure, setPressure] = useState<MeasurementRow>({ visible: false, name: '', min: '0,00', max: '0,00' });
    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

    const isEditMode = !!sectorData;

    useEffect(() => {
        if (isOpen) {
            loadCurrentUser();
            loadAssetTags();
            loadAssetTagSubs();
            if (isEditMode && sectorData) {
                loadSectorData(sectorData);
            } else {
                resetForm();
            }
        }
    }, [isOpen, sectorData]);

    const loadCurrentUser = async () => {
        try {
            const user = await dataService.getCurrentUser();
            setCurrentUserId(user?.id ? parseInt(user.id) : null);
        } catch (error) {
            console.error('Failed to load current user', error);
        }
    };

    const loadSectorData = (data: SectorData) => {
        setSelectedTagId(String(data.asset_tag_id || ''));
        setSelectedSubId(String(data.asset_tag_sub_id || ''));
        setOperationUnit(data.operation_unit || '');
        setRequiresRecorder(!!data.requires_recorder);
        setAvailabilityRate(data.asset_available_rate != null ? Number(data.asset_available_rate).toFixed(5).replace('.', ',') : '0,00000');
        setIsActive(data.is_active);
        setLocation(toCoords(data.latitude, data.longitude));
        setAddress(data.address || '');
        setFlowRate({
            visible: data.flow_rate_is_visible,
            name: data.flow_rate_unit || '',
            min: data.flow_rate_min != null ? Number(data.flow_rate_min).toFixed(2).replace('.', ',') : '0,00',
            max: data.flow_rate_max != null ? Number(data.flow_rate_max).toFixed(2).replace('.', ',') : '0,00'
        });
        setPower({
            visible: data.power_is_visible,
            name: data.power_unit || '',
            min: data.power_min != null ? Number(data.power_min).toFixed(2).replace('.', ',') : '0,00',
            max: data.power_max != null ? Number(data.power_max).toFixed(2).replace('.', ',') : '0,00'
        });
        setPressure({
            visible: data.pressure_is_visible,
            name: data.pressure_unit || '',
            min: data.pressure_min != null ? Number(data.pressure_min).toFixed(2).replace('.', ',') : '0,00',
            max: data.pressure_max != null ? Number(data.pressure_max).toFixed(2).replace('.', ',') : '0,00'
        });
    };

    const resetForm = () => {
        setSelectedTagId('');
        setSelectedSubId('');
        setOperationUnit('');
        setRequiresRecorder(false);
        setAvailabilityRate('0,00000');
        setIsActive(true);
        setLocation(null);
        setAddress('');
        setFlowRate({ visible: false, name: '', min: '0,00', max: '0,00' });
        setPower({ visible: false, name: '', min: '0,00', max: '0,00' });
        setPressure({ visible: false, name: '', min: '0,00', max: '0,00' });
    };

    const loadAssetTags = async () => {
        setLoadingTags(true);
        try {
            const tags = await dataService.getAssetTags('active');
            setAssetTags(tags.map(t => ({ id: t.id, code: t.code, description: t.description })));
        } catch (error) {
            console.error('Failed to load asset tags', error);
        } finally {
            setLoadingTags(false);
        }
    };

    const loadAssetTagSubs = async () => {
        try {
            const subs = await dataService.getAssetTagSubs(undefined, 'active');
            setAssetTagSubs(subs.map(s => ({ id: s.id, parentId: s.parentId, code: s.code, description: s.description })));
        } catch (error) {
            console.error('Failed to load asset tag subs', error);
        }
    };

    const parseNumericValue = (val: string): number => {
        const parsed = parseFloat(val.replace(',', '.'));
        return isNaN(parsed) ? 0 : parsed;
    };

    // Só as posições do setor; a já gravada fica visível mesmo se for de outro (cadastro antigo).
    // Posição sem setor vale para todos: o banco atual não tem `parent_id` em cfg_assets_tags_subs.
    const positionOptions = assetTagSubs
        .filter(s => !s.parentId || s.parentId === selectedTagId || s.id === selectedSubId)
        .map(s => {
            const otherSector = !!s.parentId && s.parentId !== selectedTagId && assetTags.find(t => t.id === s.parentId);
            return { value: s.id, label: otherSector ? `${otherSector.description} > ${s.description}` : s.description };
        });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedTagId) {
            toast.error('Selecione um Setor');
            return;
        }

        if (!selectedSubId) {
            toast.error('Selecione uma Posição');
            return;
        }

        if (requiresRecorder && !operationUnit.trim()) {
            toast.error('Informe a Unidade de Operação (km, h, m³) do registrador');
            return;
        }

        // Coeficiente de rateio pode ser zero (setor sem participação no rateio).
        // Só bloqueia campo vazio/inválido — valor 0 é aceito.
        const parsedRate = parseFloat((availabilityRate || '').replace(',', '.'));
        if (isNaN(parsedRate)) {
            toast.error('Informe o Rateio da Disponibilidade');
            return;
        }

        if (flowRate.visible && (!flowRate.min || !flowRate.max)) {
            toast.error('Preencha os valores de Vazão (Mín e Máx)');
            return;
        }

        if (power.visible && (!power.min || !power.max)) {
            toast.error('Preencha os valores de Potência (Mín e Máx)');
            return;
        }

        if (pressure.visible && (!pressure.min || !pressure.max)) {
            toast.error('Preencha os valores de Pressão (Mín e Máx)');
            return;
        }

        setLoading(true);
        try {
            const tag = assetTags.find(t => t.id === selectedTagId);
            const sub = assetTagSubs.find(s => s.id === selectedSubId);
            // Mesmo formato que o banco usa ao renomear o setor ou a posição.
            const combinedDescription = [tag?.description, sub?.description].filter(Boolean).join(' > ');
            const pairChanged = !sectorData
                || selectedTagId !== String(sectorData.asset_tag_id || '')
                || selectedSubId !== String(sectorData.asset_tag_sub_id || '');

            // Par igual com nome antigo (ex.: só a posição): acerta. Sem os dois no catálogo ativo, mantém o gravado.
            const nameOutdated = !!tag && !!sub && combinedDescription !== sectorData?.asset_tag_tag_sub_description;

            if (pairChanged) {
                const existing = await dataService.findUnitAssetTag(
                    parseInt(unitId), parseInt(selectedTagId), parseInt(selectedSubId), sectorData?.id
                );
                if (existing) {
                    toast.error(existing.isActive
                        ? `Esta unidade já tem ${combinedDescription}.`
                        : `Esta unidade já tem ${combinedDescription}, mas está inativo. Edite o cartão e ligue a chave Ativo.`);
                    return;
                }
            }

            const payload = {
                unitId: parseInt(unitId),
                assetTagId: parseInt(selectedTagId),
                assetTagSubId: selectedSubId ? parseInt(selectedSubId) : null,
                assetTagTagSubDescription: pairChanged || nameOutdated ? combinedDescription : undefined,
                operationUnit: operationUnit.trim() || null,
                assetAvailableRate: parseNumericValue(availabilityRate),
                flowRateIsVisible: flowRate.visible,
                flowRateUnit: flowRate.name || null,
                flowRateMin: parseNumericValue(flowRate.min),
                flowRateMax: parseNumericValue(flowRate.max),
                powerIsVisible: power.visible,
                powerUnit: power.name || null,
                powerMin: parseNumericValue(power.min),
                powerMax: parseNumericValue(power.max),
                pressureIsVisible: pressure.visible,
                pressureUnit: pressure.name || null,
                pressureMin: parseNumericValue(pressure.min),
                pressureMax: parseNumericValue(pressure.max),
            };

            const coords = { latitude: location?.latitude ?? null, longitude: location?.longitude ?? null };

            const trimmedAddress = address.trim() || null;

            if (isEditMode && sectorData) {
                // Só grava a localização e o registrador obrigatório se mudaram: a linha em tela pode ser uma cópia antiga
                // do aparelho, e regravá-la apagaria a que está no servidor.
                const saved = toCoords(sectorData.latitude, sectorData.longitude);
                const moved = coords.latitude !== (saved?.latitude ?? null) || coords.longitude !== (saved?.longitude ?? null);
                await dataService.updateUnitAssetTag(sectorData.id, {
                    ...payload,
                    ...(moved ? coords : {}),
                    ...(trimmedAddress !== (sectorData.address?.trim() || null) ? { address: trimmedAddress } : {}),
                    ...(requiresRecorder !== !!sectorData.requires_recorder ? { requiresRecorder } : {}),
                    isActive,
                    updatedUserId: currentUserId,
                });
                toast.success('Setor atualizado com sucesso!');
            } else {
                await dataService.createUnitAssetTag({
                    ...payload,
                    ...coords,
                    address: trimmedAddress,
                    requiresRecorder,
                    createdUserId: currentUserId,
                });
                toast.success('Setor incluído com sucesso!');
            }

            onCreated?.();
            onClose();
        } catch (error: any) {
            console.error('Failed to save unit asset tag', error);
            toast.error(error?.message || 'Erro ao salvar setor');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = () => {
        if (!sectorData) return;
        setIsDeleteConfirmOpen(true);
    };

    const confirmDelete = async () => {
        if (!sectorData) return;

        setLoading(true);
        try {
            await dataService.deleteUnitAssetTag(sectorData.id, currentUserId);
            toast.success('Setor excluído com sucesso!');
            setIsDeleteConfirmOpen(false);
            onCreated?.();
            onClose();
        } catch (error: any) {
            console.error('Failed to delete unit asset tag', error);
            toast.error(error?.message || 'Erro ao excluir setor');
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={
                <div className="flex flex-col py-1">
                    <span className="text-[19px] font-black text-slate-900 dark:text-white uppercase leading-none tracking-tight">
                        {isEditMode ? 'Editar Setor' : 'Setorização'}
                    </span>
                </div>
            }
            maxWidth="2xl"
            fullScreenMobile
            noPadding
        >
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Select
                        label="Setor"
                        value={selectedTagId}
                        onChange={(e) => {
                            if (e.target.value === selectedTagId) return;
                            setSelectedTagId(e.target.value);
                            setSelectedSubId('');
                        }}
                        options={[
                            { value: '', label: 'Selecione o setor...' },
                            ...assetTags.map(t => ({ value: t.id, label: t.description }))
                        ]}
                        placeholder="Selecione..."
                    />

                    <Select
                        label="Posição"
                        value={selectedSubId}
                        onChange={(e) => setSelectedSubId(e.target.value)}
                        options={[
                            { value: '', label: selectedTagId ? 'Selecione a posição...' : 'Escolha o setor primeiro' },
                            ...positionOptions
                        ]}
                        placeholder="Selecione..."
                        disabled={!selectedTagId}
                    />
                </div>

                <div className="flex items-center gap-3">
                    <span className="shrink-0 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                        Registrador Operação {requiresRecorder && <span className="text-red-500">*</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                        <Input
                            aria-label="Unidade Operação (km, h e etc)"
                            value={operationUnit}
                            onChange={(e) => setOperationUnit(e.target.value)}
                            placeholder="Ex: km, h, m³"
                            aria-required={requiresRecorder}
                        />
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={requiresRecorder}
                        aria-label="Registrador Operação"
                        onClick={() => setRequiresRecorder(!requiresRecorder)}
                        className={`relative shrink-0 w-12 h-6 rounded-full transition-colors ${
                            requiresRecorder ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                    >
                        <span
                            className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                                requiresRecorder ? 'translate-x-6' : ''
                            }`}
                        />
                    </button>
                </div>

                {isEditMode && (
                    <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                            Ativo
                        </label>
                        <button
                            type="button"
                            onClick={() => setIsActive(!isActive)}
                            className={`relative w-12 h-6 rounded-full transition-colors ${
                                isActive ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                        >
                            <span
                                className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                                    isActive ? 'translate-x-6' : ''
                                }`}
                            />
                        </button>
                    </div>
                )}

                <div className="space-y-2">
                    <MeasurementRowComponent label="Vazão" row={flowRate} onChange={setFlowRate} />
                    <MeasurementRowComponent label="Potência" row={power} onChange={setPower} />
                    <MeasurementRowComponent label="Pressão" row={pressure} onChange={setPressure} />
                </div>

                <UnitPositionMap value={location} fallbackCenter={unitCenter} onChange={setLocation} address={address} onAddressChange={setAddress} />

                <Input
                    label="Rateio disponibilidade (0 a 1)"
                    value={availabilityRate}
                    onChange={(e) => {
                        const val = e.target.value.replace(/[^\d,]/g, '');
                        const parts = val.split(',');
                        if (parts.length > 2) return;
                        if (parts[1] && parts[1].length > 5) return;
                        setAvailabilityRate(val);
                    }}
                    onBlur={() => {
                        const num = parseFloat(availabilityRate.replace(',', '.'));
                        if (isNaN(num)) {
                            setAvailabilityRate('0,00000');
                        } else {
                            const clamped = Math.max(0, Math.min(1, num));
                            setAvailabilityRate(clamped.toFixed(5).replace('.', ','));
                        }
                    }}
                    placeholder="0,00000"
                />

                <div className="pt-2 flex flex-col gap-2 sm:flex-row-reverse">
                    <Button
                        type="submit"
                        variant="primary"
                        fullWidth
                        loading={loading}
                    >
                        {isEditMode ? 'CONFIRMAR EDIÇÃO' : 'INCLUIR'}
                    </Button>

                    {isEditMode && (
                        <Button
                            type="button"
                            variant="danger"
                            fullWidth
                            loading={loading}
                            onClick={handleDelete}
                        >
                            EXCLUIR
                        </Button>
                    )}
                </div>
            </form>
        </Modal>

        <ConfirmDeleteModal
            isOpen={isDeleteConfirmOpen}
            onClose={() => setIsDeleteConfirmOpen(false)}
            onConfirm={confirmDelete}
            title="Excluir setor"
            description="Este setor será excluído. Esta ação não pode ser desfeita."
            isLoading={loading}
        />
    </>
    );
};
