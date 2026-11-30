import React from 'react';
import { useJobDirectory } from '../../hooks/useJobDirectory';
import { jobOfMember, jobOfUser } from '../../utils/companyJobs';

interface UserJobCodeProps {
    /** Cargo ATUAL do usuário. */
    userId?: string | number;
    /** Membro da equipe de uma visita: mostra o cargo registrado na época. */
    member?: { id?: string | number; userId: string | number; companyJobId?: string | null };
    /** Acrescenta o nome do cargo ao código (listas de usuários). */
    withDescription?: boolean;
    className?: string;
}

/** Código do cargo, para ficar abaixo do nome. Sem cargo, não renderiza nada. */
export const UserJobCode: React.FC<UserJobCodeProps> = ({ userId, member, withDescription = false, className = '' }) => {
    const directory = useJobDirectory();
    const job = member ? jobOfMember(directory, member) : jobOfUser(directory, userId);
    if (!job) return null;
    return (
        <span
            title={job.description}
            className={`block max-w-full truncate text-[10px] font-bold uppercase leading-tight tracking-wide text-slate-500 dark:text-slate-400 ${className}`}
        >
            {job.code}
            {withDescription && (
                <span className="font-medium normal-case tracking-normal"> · {job.description}</span>
            )}
        </span>
    );
};
