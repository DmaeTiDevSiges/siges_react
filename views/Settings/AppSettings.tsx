
import React from 'react';
import { User } from '../../types';
import { usePermissions } from '../../contexts/PermissionsContext';
import { isVehicleRentalEnabled } from '../../features';
import { ReviewPendingBadge } from '../../components/users/review/ReviewPendingNotice';

interface AppSettingsProps {
    currentUser?: User | null;
    onNavigate?: (screen: string) => void;
}

export const AppSettings: React.FC<AppSettingsProps> = ({ currentUser, onNavigate }) => {
    const isSuperAdmin = currentUser?.isAdminSuper;
    const { canView } = usePermissions();

    return (
        <div className="p-6 pb-32 space-y-4">

            {/* ── Secoes visiveis APENAS para Super Admin ── */}
            {isSuperAdmin && (
                <>
                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Unidades
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="hub"
                                title="Sistemas / Sub-sistemas"
                                subtitle="Configurar módulos do sistema"
                                onClick={() => onNavigate?.('systems')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="category"
                                title="Tipos / Sub-tipos"
                                subtitle="Categorização de registros"
                                onClick={() => onNavigate?.('unit-types')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="sell"
                                title="Setores"
                                subtitle="Gerenciar setores (Asset Tags)"
                                onClick={() => onNavigate?.('asset-tags')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="place"
                                title="Posições"
                                subtitle="Gerenciar posições (Asset Tag Subs)"
                                onClick={() => onNavigate?.('asset-tag-subs')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="pin_drop"
                                title="Localizações"
                                subtitle="Gerenciar localizações (ex.: SUC, REC)"
                                onClick={() => onNavigate?.('asset-tag-sub-locations')}
                            />
                        </div>
                    </div>

                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Ordens de Serviço
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="engineering"
                                title="Atividades"
                                subtitle="Gerenciar atividades de serviço"
                                onClick={() => onNavigate?.('activities')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="flag"
                                title="Prioridades"
                                subtitle="Definir níveis de prioridade"
                                onClick={() => onNavigate?.('priorities')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="category"
                                title="Tipos de OS"
                                subtitle="Configurar tipos e categorias"
                                onClick={() => onNavigate?.('order-types')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="schema"
                                title="Sub-Tipos de OS"
                                subtitle="Configurar especializações"
                                onClick={() => onNavigate?.('order-sub-types')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="assignment"
                                title="Planos"
                                subtitle="Gerenciar planos de manutenção"
                                onClick={() => onNavigate?.('order-plans')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="inventory_2"
                                title="Objetos"
                                subtitle="Gerenciar objetos de serviço"
                                onClick={() => onNavigate?.('order-objects')}
                            />
                        </div>
                    </div>

                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Clientes
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="person_add"
                                title="Cadastro"
                                subtitle="Gerenciar clientes e contatos"
                                onClick={() => onNavigate?.('clients')}
                            />
                        </div>
                    </div>

                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Empresas
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="business"
                                title="Cadastro"
                                subtitle="Gerenciar empresas e parceiros"
                                onClick={() => onNavigate?.('companies')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="work"
                                title="Cargos"
                                subtitle="Cargos por empresa"
                                onClick={() => onNavigate?.('company-jobs')}
                            />
                        </div>
                    </div>

                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Ativos
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="category"
                                title="Tipos"
                                subtitle="Gerenciar tipos de ativos"
                                onClick={() => onNavigate?.('asset-types')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />

                            <SettingItem
                                icon="rule"
                                title="Situações"
                                subtitle="Gerenciar situações de ativos"
                                onClick={() => onNavigate?.('asset-statuses')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="flag"
                                title="Prioridades"
                                subtitle="Gerenciar prioridades de ativos"
                                onClick={() => onNavigate?.('asset-priorities')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="tune"
                                title="Dados Técnicos"
                                subtitle="Configurar atributos técnicos por tipo"
                                onClick={() => onNavigate?.('asset-type-attributes')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="inventory_2"
                                title="Marcas e Modelos"
                                subtitle="Gerenciar marcas e modelos de ativos"
                                onClick={() => onNavigate?.('asset-attributes-brands')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="checklist"
                                title="Empréstimos: Itens Checklist"
                                subtitle="Criar e gerenciar itens de checklist"
                                onClick={() => onNavigate?.('loans-checklists')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="link"
                                title="Empréstimos: Checklists por Tipo de Ativo"
                                subtitle="Vincular itens de checklist a tipos de ativo"
                                onClick={() => onNavigate?.('asset-loan-checklist-types')}
                            />
                        </div>
                    </div>

                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Contratos
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="design_services"
                                title="Serviços"
                                subtitle="Gerenciar catálogo de serviços"
                                onClick={() => onNavigate?.('services')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="inventory_2"
                                title="Materiais"
                                subtitle="Gerenciar catálogo de materiais"
                                onClick={() => onNavigate?.('materials')}
                            />
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="rate_review"
                                title="Requisitos para Avaliações"
                                subtitle="Gerenciar requisitos de avaliação de serviços"
                                onClick={() => onNavigate?.('evaluation-requirements')}
                            />
                        </div>
                    </div>
                </>
            )}

            {/* ── Transporte (rateio de aluguel veicular) ── */}
            {isVehicleRentalEnabled() && canView('settings_vehicle_cost_types') && (
                <div className="space-y-1 mt-6">
                    <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                        Transporte
                    </h3>
                    <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                        <SettingItem
                            icon="sell"
                            title="Tipos de Custo Veicular"
                            subtitle="Parâmetros de custos variáveis dos veículos"
                            onClick={() => onNavigate?.('vehicle-cost-types')}
                        />
                    </div>
                </div>
            )}

            {/* ── Acesso e Segurança (visivel para Super Admin e Empresa Admin) ── */}
            <div className="space-y-1 mt-6">
                <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                    Acesso e Segurança
                </h3>
                <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                    <SettingItem
                        icon="group"
                        title="Usuários"
                        subtitle="Gerenciar lista de todos os usuários"
                        onClick={() => onNavigate?.('all-users')}
                    />
                    {(currentUser?.isAdmin || isSuperAdmin) && (
                        <>
                            <div className="h-px bg-line mx-4" />
                            <SettingItem
                                icon="fact_check"
                                title="Revisão da equipe"
                                subtitle="Conferir equipes, celulares, regime e veículos"
                                onClick={() => onNavigate?.('users-review')}
                                trailing={<ReviewPendingBadge currentUser={currentUser} />}
                            />
                        </>
                    )}
                    {canView('profile_permissions') && (
                        <>
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="verified_user"
                                title="Permissões de Acesso"
                                subtitle="Gerenciar permissões por perfil"
                                onClick={() => onNavigate?.('profile-permissions')}
                            />
                        </>
                    )}
                    {canView('audit_log') && (
                        <>
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="manage_search"
                                title="Auditoria"
                                subtitle="Histórico de inclusões, alterações e exclusões"
                                onClick={() => onNavigate?.('audit-log')}
                            />
                        </>
                    )}
                    {isSuperAdmin && (
                        <>
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="manage_history"
                                title="Tabelas auditadas"
                                subtitle="Escolher quais tabelas geram registros de auditoria"
                                onClick={() => onNavigate?.('audit-config')}
                            />
                        </>
                    )}
                    {isSuperAdmin && (
                        <>
                            <div className="h-px bg-slate-100 dark:bg-slate-800 mx-4" />
                            <SettingItem
                                icon="route"
                                title="Gerenciar Rotas"
                                subtitle="Ativar ou desativar rotas do sistema"
                                onClick={() => onNavigate?.('route-management')}
                            />
                        </>
                    )}
                </div>
            </div>

            {/* ── Documentos: tipos das unidades e manuais de uso ── */}
            {(canView('units_documents_types') || canView('help_guides')) && (
                <div className="space-y-1 mt-6">
                    <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                        Documentos
                    </h3>
                    <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                        {canView('units_documents_types') && (
                            <SettingItem
                                icon="description"
                                title="Documentos de Unidade"
                                subtitle="Tipos de documento"
                                onClick={() => onNavigate?.('unit-document-types')}
                            />
                        )}
                        {canView('help_guides') && (
                            <SettingItem
                                icon="help"
                                title="Manuais de uso"
                                subtitle="PDFs da tela Ajuda e do botão “?”"
                                onClick={() => onNavigate?.('help-guides')}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* ── APIs Externas (rota settings_external_apis) ── */}
            {canView('settings_external_apis') && (
                <div className="space-y-1 mt-6">
                    <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                        APIs Externas
                    </h3>
                    <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                        <SettingItem
                            icon="water_drop"
                            title="GuaibaFlow"
                            subtitle="Status ON/OFF das estações monitoradas → disponibilidade de ativos"
                            onClick={() => onNavigate?.('settings-api-guaibaflow')}
                        />
                    </div>
                </div>
            )}

            {/* ── Secoes visiveis APENAS para Super Admin ── */}
            {isSuperAdmin && (
                <>
                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Aplicativo
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="tips_and_updates"
                                title="Dicas"
                                subtitle="Gerenciar dicas do aplicativo"
                                onClick={() => onNavigate?.('app-tips')}
                            />
                        </div>
                    </div>

                    <div className="space-y-1 mt-6">
                        <h3 className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            Inteligência Artificial
                        </h3>
                        <div className="bg-white dark:bg-surface-dark rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                            <SettingItem
                                icon="psychology"
                                title="Governança AI"
                                subtitle="Alimentar RAG e manuais"
                                onClick={() => onNavigate?.('ai-admin')}
                            />
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

interface SettingItemProps {
    icon: string;
    title: string;
    subtitle?: string;
    onClick: () => void;
    variant?: 'default' | 'danger';
    /** Antes da seta (ex.: quantidade de pendências). */
    trailing?: React.ReactNode;
}

const SettingItem: React.FC<SettingItemProps> = ({ icon, title, subtitle, onClick, variant = 'default', trailing }) => (
    <button
        onClick={onClick}
        className="w-full flex items-center justify-between p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group"
    >
        <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${variant === 'danger'
                ? 'bg-red-50 dark:bg-red-900/20 text-red-600'
                : 'bg-blue-50 dark:bg-blue-900/20 text-primary'
                }`}>
                <span className="material-symbols-outlined text-xl">{icon}</span>
            </div>
            <div className="text-left">
                <span className={`font-medium block ${variant === 'danger'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-100'
                    }`}>{title}</span>
                {subtitle && <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">{subtitle}</span>}
            </div>
        </div>
        <span className="flex shrink-0 items-center gap-2">
            {trailing}
            <span className="material-symbols-outlined text-slate-400 group-hover:translate-x-1 transition-transform">chevron_right</span>
        </span>
    </button>
);
