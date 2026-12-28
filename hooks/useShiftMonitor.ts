import { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { formatDateInBrazil, getBrazilDateInputValue } from '../utils/formatters';

/**
 * Alerta de fim de expediente e disponibilidade automática. Dentro do expediente, quem está
 * indisponível e sem visita volta a ficar disponível ao sair do Perfil; fora dele, a escolha
 * da pessoa vale.
 */
export const useShiftMonitor = (currentUser: User | null, isProfilePage: boolean, onBecomeAvailable: () => void) => {
  const onBecomeAvailableRef = useRef(onBecomeAvailable);
  onBecomeAvailableRef.current = onBecomeAvailable;

  const [showShiftAlert, setShowShiftAlert] = useState<{
    show: boolean;
    type: 'START' | 'END' | 'END_WITH_VISIT';
    message: string;
  }>({ show: false, type: 'START', message: '' });

  useEffect(() => {
    if (!currentUser) return;

    const checkShift = () => {
      const now = new Date();
      const currentTimeStr = formatDateInBrazil(now, 'time', 'en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      });
      const todayStr = getBrazilDateInputValue(now);

      const shiftStart = currentUser.shiftStart?.slice(0, 5) || '08:00';
      const shiftEnd = currentUser.shiftEnd?.slice(0, 5) || '18:00';

      const isAvailable = currentUser.isAvailable;

      const dismissedAlertsStr = localStorage.getItem(`shift_alert_dismissed_${currentUser.id}`) || '{}';
      let dismissedAlerts: any = {};
      try {
        dismissedAlerts = JSON.parse(dismissedAlertsStr);
      } catch (e) { }

      // Turno que vira a noite (19:00–07:00): dentro = depois do início OU antes do fim.
      const isInsideShift = shiftStart <= shiftEnd
        ? currentTimeStr >= shiftStart && currentTimeStr < shiftEnd
        : currentTimeStr >= shiftStart || currentTimeStr < shiftEnd;

      if (isInsideShift) {
        // We are inside the shift
        if (!isAvailable) {
          if (!currentUser.isOvInProgress) {
            if (!isProfilePage) {
              // Torna disponível automaticamente se não houver visita pendente E NÃO estiver na tela de perfil
              onBecomeAvailableRef.current();
            }
          }
        } else {
          setShowShiftAlert(prev => prev.show && prev.type === 'START' ? { show: false, type: 'START', message: '' } : prev);
        }
      } else {
        // We are outside the shift
        if (isAvailable) {
          const alertKey = `${todayStr}_END`;
          const visitAlertKey = `${todayStr}_END_WITH_VISIT`;
          const lastVal = dismissedAlerts[alertKey] || dismissedAlerts[visitAlertKey];

          if (lastVal) {
            const lastDismissed = lastVal === true ? Date.now() : lastVal;
            const timeSinceDismissal = Date.now() - lastDismissed;
            if (lastVal === true || timeSinceDismissal < 15 * 60 * 1000) return;
          }
          // Se tiver visita em andamento, exibe outro tipo de alerta
          if (currentUser.isOvInProgress) {
            setShowShiftAlert({
              show: true,
              type: 'END_WITH_VISIT',
              message: 'Seu turno de trabalho terminou, mas você possui uma visita em andamento. Deseja confirmar o encerramento da visita?'
            });
            return;
          }

          setShowShiftAlert({
            show: true,
            type: 'END',
            message: 'Seu turno de trabalho terminou. Atualize a sua disponibilidade.'
          });
        } else {
          setShowShiftAlert(prev => prev.show ? prev : { show: false, type: 'START', message: '' });
        }
      }
    };

    checkShift();
    const interval = setInterval(checkShift, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [currentUser?.shiftStart, currentUser?.shiftEnd, currentUser?.isAvailable, currentUser?.id, isProfilePage]);

  const dismissAlert = (type: 'START' | 'END' | 'END_WITH_VISIT') => {
    if (!currentUser) return;
    const todayStr = getBrazilDateInputValue();
    const alertKey = `${todayStr}_${type}`;

    const dismissedAlertsStr = localStorage.getItem(`shift_alert_dismissed_${currentUser.id}`) || '{}';
    let dismissedAlerts: any = {};
    try {
      dismissedAlerts = JSON.parse(dismissedAlertsStr);
    } catch (e) { }

    dismissedAlerts[alertKey] = Date.now();
    localStorage.setItem(`shift_alert_dismissed_${currentUser.id}`, JSON.stringify(dismissedAlerts));

    setShowShiftAlert(prev => ({ ...prev, show: false }));
  };

  useEffect(() => {
    if (!currentUser) return;
    if (Capacitor.getPlatform() !== 'android') return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (currentUser.isOvInProgress) {
        e.preventDefault();
        e.returnValue = 'Você possui uma visita em andamento. Lembre-se de encerrá-la antes de fechar o aplicativo.';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser?.isOvInProgress]);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    const saveState = async () => {
      const inProgressStr = currentUser?.isOvInProgress ? 'true' : 'false';
      const isAvailableStr = currentUser?.isAvailable ? 'true' : 'false';
      await Preferences.set({ key: 'isOvInProgress', value: inProgressStr });
      await Preferences.set({ key: 'isAvailable', value: isAvailableStr });
    };
    saveState();
  }, [currentUser?.isOvInProgress, currentUser?.isAvailable]);

  return {
    showShiftAlert,
    dismissAlert
  };
};
