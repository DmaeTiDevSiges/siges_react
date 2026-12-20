import React, { useEffect } from 'react';
import { Loading } from '../../components/ui/Loading';
import { goToLandingLogin } from '../../utils/landingLogin';

/** Navegador sem sessão: o login é o modal da landing. */
export const LandingLoginRedirect: React.FC = () => {
    useEffect(() => { goToLandingLogin(); }, []);
    return (
        <div className="flex min-h-screen bg-background-light dark:bg-background-dark items-center justify-center">
            <Loading size="md" />
        </div>
    );
};
