import React from 'react';
import { useUiVersion } from '../../contexts/UiVersionContext';
import { CURRENT_VERSION, openUpdatePrompt, useAvailableUpdate } from '../../utils/appUpdate';
import { HeaderLogo } from './headerParts';

/** Rodapé do menu lateral: logo, versão em uso e, abaixo, o aviso de versão nova. */
export const SidebarFooter: React.FC<{ isCollapsed?: boolean }> = ({ isCollapsed = false }) => {
    const { isV2 } = useUiVersion();
    const newVersion = useAvailableUpdate();
    const updateLabel = `Nova versão disponível: ${newVersion}. Atualizar`;

    return (
        <footer className={`shrink-0 border-t py-3 space-y-3 ${isCollapsed ? 'px-2' : 'px-4'} ${isV2 ? 'border-white/15' : 'border-slate-100 dark:border-slate-800'}`}>
            <div className={`flex items-center ${isCollapsed ? 'flex-col gap-1' : 'gap-3 px-1'}`}>
                <HeaderLogo alt="SIGES" />
                {CURRENT_VERSION && (isCollapsed ? (
                    <span className={`text-xs tabular-nums ${isV2 ? '' : 'text-slate-500 dark:text-slate-400'}`} title={`Versão ${CURRENT_VERSION}`}>
                        {CURRENT_VERSION}
                    </span>
                ) : (
                    <div className="min-w-0 leading-tight">
                        <p className={`text-sm font-bold ${isV2 ? '' : 'text-slate-900 dark:text-white'}`}>SIGES</p>
                        <p className={`text-xs tabular-nums ${isV2 ? 'opacity-80' : 'text-slate-500 dark:text-slate-400'}`}>Versão {CURRENT_VERSION}</p>
                    </div>
                ))}
            </div>
            <div role="status">
                {newVersion && (
                    <button
                        type="button"
                        onClick={openUpdatePrompt}
                        aria-label={updateLabel}
                        title={isCollapsed ? updateLabel : undefined}
                        className={`flex w-full min-h-11 cursor-pointer items-center rounded-xl text-left transition-colors focus:outline-none focus-visible:ring-2 ${isCollapsed ? 'justify-center p-2' : 'gap-3 px-3 py-2'} ${isV2
                            ? 'bg-white/15 text-on-hero hover:bg-white/25 focus-visible:ring-white/60'
                            : 'bg-primary/10 text-primary hover:bg-primary/20 dark:text-white focus-visible:ring-primary'}`}
                    >
                        <span aria-hidden="true" className="material-symbols-outlined">system_update_alt</span>
                        {!isCollapsed && (
                            <span className="min-w-0 leading-tight">
                                <span className="block text-sm font-bold">Nova versão disponível</span>
                                <span className="block text-xs tabular-nums">Atualizar para {newVersion}</span>
                            </span>
                        )}
                    </button>
                )}
            </div>
        </footer>
    );
};
