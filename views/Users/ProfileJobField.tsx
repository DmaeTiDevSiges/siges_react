import React from 'react';
import { Select } from '../../components/ui/Select';
import { useJobDirectory } from '../../hooks/useJobDirectory';

interface ProfileJobFieldProps {
    userId: string;
    /** Empresa selecionada no formulário: só os cargos dela são oferecidos. */
    companyId: string;
    /** Escolha feita no formulário; `undefined` = não mexeu (mostra o cargo atual). */
    value: string | undefined;
    onChange: (jobId: string) => void;
    disabled: boolean;
}

/** Campo "Cargo" da aba Organização do perfil. */
export const ProfileJobField: React.FC<ProfileJobFieldProps> = ({ userId, companyId, value, onChange, disabled }) => {
    const directory = useJobDirectory();
    const selected = value ?? directory.userJobs[userId] ?? '';
    const options = directory.jobs
        .filter(job => job.companyId === companyId && (job.isAvailable || job.id === selected))
        .map(job => ({ value: job.id, label: `${job.code} - ${job.description}` }));

    return (
        <Select
            label="Cargo"
            value={selected}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            options={[{ value: '', label: 'Nenhum' }, ...options]}
        />
    );
};
