import React, { useState } from 'react';
import { AssetTagSubPosition } from '../../../../types';
import { Input } from '../../../../components/ui/Input';
import { Select } from '../../../../components/ui/Select';
import { Button } from '../../../../components/ui/Button';

interface AssetTagSubPositionFormProps {
    initialItem?: AssetTagSubPosition;
    onSave: (item: Omit<AssetTagSubPosition, 'id'>) => Promise<void>;
    onCancel: () => void;
}

export const AssetTagSubPositionForm: React.FC<AssetTagSubPositionFormProps> = ({ initialItem, onSave, onCancel }) => {
    const [code, setCode] = useState(initialItem?.code || '');
    const [description, setDescription] = useState(initialItem?.description || '');
    const [isAvailable, setIsAvailable] = useState(initialItem?.isAvailable ?? true);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!code.trim() || !description.trim()) return;
        setLoading(true);
        try {
            await onSave({ code: code.trim(), description: description.trim(), isAvailable });
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
            <div className="space-y-4">
                <Input label="Código" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ex: SUC" required />
                <Input label="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex: Sucção" required />
                <Select
                    label="Situação"
                    value={isAvailable ? 'active' : 'inactive'}
                    onChange={(e) => setIsAvailable(e.target.value === 'active')}
                    options={[
                        { value: 'active', label: 'Ativo' },
                        { value: 'inactive', label: 'Inativo' }
                    ]}
                />
            </div>

            <div className="flex gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={onCancel} className="flex-1">Cancelar</Button>
                <Button type="submit" variant="primary" loading={loading} className="flex-1">Salvar</Button>
            </div>
        </form>
    );
};
