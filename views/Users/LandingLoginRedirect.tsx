import React, { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Loading } from '../../components/ui/Loading';
import { goToLandingLogin } from '../../utils/landingLogin';

/** Navegador ou app Android/iOS sem sessão: o login é o modal da landing. */
export const LandingLoginRedirect: React.FC = () => {
    useEffect(() => { goToLandingLogin(window, Capacitor.isNativePlatform()); }, []);
    return (
        <div className="flex min-h-screen bg-background-light dark:bg-background-dark items-center justify-center">
            <Loading size="md" />
        </div>
    );
};
