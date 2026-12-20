import React, { useState, useEffect } from 'react';
import { dataService } from '../../services/dataService';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { CompanyAvatar } from '../../components/ui/CompanyAvatar';
import { Company } from '../../types';

/** O serviço devolve um placeholder externo quando a empresa não tem logo: sem ele, o avatar mostra as iniciais. */
const companyLogoSrc = (url?: string) => (url && !url.includes('via.placeholder.com') ? url : undefined);

interface LoginScreenProps {
    onLoginSuccess: () => void;
    onForgotPassword: () => void;
    isDarkMode?: boolean;
    onThemeToggle?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess, onForgotPassword, isDarkMode, onThemeToggle }) => {
    const [companies, setCompanies] = useState<Company[]>([]);
    const [companyId, setCompanyId] = useState('');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const selectedCompany = companies.find(cc => cc.id === companyId);
    const companyOptions = companies.map(c => ({
        value: c.id,
        label: c.name,
        icon: <CompanyAvatar src={companyLogoSrc(c.logoUrl)} name={c.name} size="xs" />,
    }));

    const isElectron = Boolean((window as Window & { electronAPI?: { isElectron?: boolean } }).electronAPI?.isElectron);

    useEffect(() => {
        dataService.getCompanies().then(data => {
            setCompanies(data.filter(cc => cc.status === 'active'));
        }).catch(console.error);

        const savedCompanyId = localStorage.getItem('last_company_id');
        if (savedCompanyId) {
            setCompanyId(savedCompanyId);
        }
    }, []);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!companyId) {
            setError('Selecione uma empresa.');
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const company = companies.find(cc => cc.id === companyId);
            // Remove espaços em branco antes e depois do username
            const trimmedUsername = username.trim();
            const suffix = company?.emailSuffix ? (company.emailSuffix.startsWith('@') ? company.emailSuffix : `@${company.emailSuffix}`) : '';
            const fullEmail = trimmedUsername.includes('@') ? trimmedUsername : `${trimmedUsername}${suffix}`;
            console.log('[Login] Attempting login with email:', fullEmail);

            await dataService.signIn(fullEmail, password);
            localStorage.setItem('last_company_id', companyId);
            onLoginSuccess();
        } catch (err: any) {
            console.error('Login error:', err);
            setError('Usuário ou senha inválidos.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-slate-100 dark:bg-background-dark p-6 font-inter transition-colors duration-300 relative safe-area-top safe-area-bottom">
            <div className="w-full max-w-[400px] space-y-8">
                {/* Logo Area */}
                <div className="flex flex-col items-center space-y-6">
                    <div className="w-48 h-24 flex items-center justify-center">
                        <img src="/siges_logo.png" alt="Siges Logo" className="max-w-full max-h-full object-contain" />
                    </div>

                    <div className="text-center space-y-2">
                        <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Bem-vindo de volta</h1>
                    </div>
                </div>

                <form onSubmit={handleLogin} className="space-y-6">
                    {error && (
                        <div className="p-4 bg-red-900/10 border border-red-900/20 rounded-xl text-red-600 dark:text-red-400 text-sm animate-shake text-center font-medium">
                            {error}
                        </div>
                    )}

                    <Select
                        label="Empresa"
                        value={companyId}
                        onChange={(e) => setCompanyId(e.target.value)}
                        // Com empresa escolhida, o logo dela ocupa o lugar do ícone genérico.
                        leftIcon={selectedCompany ? undefined : <span className="material-symbols-outlined text-[22px]">business</span>}
                        placeholder="Selecione a empresa"
                        options={companyOptions}
                        required
                    />

                    <Input
                        label="Usuário"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Nome de usuário"
                        leftIcon={<span className="material-symbols-outlined text-[22px]">person</span>}
                        required
                    />


                    <div className="space-y-2">
                        <Input
                            label="Senha"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            leftIcon={<span className="material-symbols-outlined text-[22px]">lock</span>}
                            required
                            rightIcon={
                                <button aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors focus:outline-none"
                                >
                                    <span className="material-symbols-outlined text-[22px]">
                                        {showPassword ? 'visibility_off' : 'visibility'}
                                    </span>
                                </button>
                            }
                        />
                        <div className="flex justify-end">
                            <button
                                type="button"
                                onClick={onForgotPassword}
                                className="text-primary text-sm font-semibold hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus:outline-none"
                            >
                                Esqueceu a senha?
                            </button>
                        </div>
                    </div>

                    <Button
                        type="submit"
                        loading={loading}
                        fullWidth
                        className="h-14 bg-primary hover:bg-blue-600 text-white rounded-xl text-lg font-bold shadow-lg shadow-primary/20 transition-all hover:scale-[1.02] active:scale-[0.98] mt-4"
                    >
                        Entrar
                    </Button>
                </form>

                {/* Landing estática (public/about.html; na web o nginx redireciona para "/", no app Android/iOS abre o arquivo do pacote); no Electron o app abre por file:// e o caminho não existe. */}
                {!isElectron && (
                    <div className="text-center">
                        <a
                            href="/about.html"
                            className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-primary dark:text-slate-400 dark:hover:text-blue-400 transition-colors"
                        >
                            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">info</span>
                            Conheça o SIGES
                        </a>
                    </div>
                )}
            </div>
        </div>
    );
};
