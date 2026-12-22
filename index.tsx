// PRIMEIRO import: silencia o console antes de qualquer outro módulo carregar.
import './utils/consoleControl';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './fonts.css';
import './index.css';
import './global.css';
import { defineCustomElements } from '@ionic/pwa-elements/loader';
import { AuthProvider } from './contexts/AuthContext';
import { UiVersionProvider } from './contexts/UiVersionContext';
import { initClientDiagnostics } from './services/core/clientDiagnosticsService';
import { queryClient, invalidateOnSyncEnd } from './services/core/queryClient';
import { installClickPulse } from './utils/clickPulse';
import { installSeason } from './utils/season';
import { CelebrationOverlay } from './components/shell/CelebrationOverlay';

// Diagnóstico de recargas/fechamentos inesperados — antes de tudo.
initClientDiagnostics();

// Pulso (anel) ao clicar em qualquer botão/ícone; respeita "reduzir movimento".
installClickPulse();

// Tema de fim de ano: marca <html data-season> antes do primeiro render.
installSeason();

// Fila offline terminou de enviar: o que as telas têm em memória pode estar velho.
invalidateOnSyncEnd(queryClient);

// Call the element loader after the platform has been bootstrapped
defineCustomElements(window);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {/* Hash (#/tela): igual no Android (Capacitor), Electron e web, sem depender do servidor. */}
    <HashRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <UiVersionProvider>
            <App />
            {/* Contagem 15 s + animação de 30 s na virada do Natal e do Ano Novo (todos, inclusive no login) */}
            <CelebrationOverlay />
          </UiVersionProvider>
        </AuthProvider>
      </QueryClientProvider>
    </HashRouter>
  </React.StrictMode>
);
