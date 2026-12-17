import { useEffect, useRef, useCallback, useState } from 'react';
import { CODEARENA_API_BASE, getCodeArenaAuthHeaders } from '../services/codeArenaApi';

type ViolationEvent = 'TAB_SWITCH' | 'WINDOW_BLUR' | 'FULLSCREEN_EXIT';

interface ProctorGuardOptions {
  attemptId: string;
  currentCode: string;
  enabled: boolean;
  onTerminated: (reason: string) => void;
}

export function useProctorGuard({ attemptId, currentCode, enabled, onTerminated }: ProctorGuardOptions) {
  const terminated = useRef(false);
  const [isActive, setIsActive] = useState(false);

  const terminate = useCallback(async (eventType: ViolationEvent, reason: string) => {
    if (terminated.current || !enabled) return;
    terminated.current = true;

    const payload = {
      event_type: eventType,
      violation_reason: reason,
      current_code: currentCode,
      timestamp: new Date().toISOString()
    };

    // Use sendBeacon for guaranteed delivery even on page unload
    const url = `${CODEARENA_API_BASE}/api/lms/attempts/${attemptId}/terminate`;
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    
    try {
      const sent = navigator.sendBeacon(url, blob);
      if (!sent) throw new Error('sendBeacon returned false');
    } catch {
      // Fallback to fetch if sendBeacon unavailable
      await fetch(url, {
        method: 'POST',
        headers: getCodeArenaAuthHeaders(),
        body: JSON.stringify(payload)
      }).catch(console.error);
    }

    onTerminated(reason);
  }, [attemptId, currentCode, enabled, onTerminated]);

  useEffect(() => {
    if (!enabled) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        terminate('TAB_SWITCH', 'Tab switch detected: document became hidden');
      }
    };

    const handleBlur = () => {
      terminate('WINDOW_BLUR', 'Window lost focus: browser window blurred');
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        terminate('FULLSCREEN_EXIT', 'Fullscreen mode exited during assessment');
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!terminated.current) {
        e.preventDefault();
        e.returnValue = 'Leaving this page will terminate your assessment. Are you sure?';
      }
    };

    // Disable right-click context menu
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    // Disable keyboard shortcuts that could switch tabs
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 't' || e.key === 'w' || e.key === 'Tab')) {
        e.preventDefault();
        terminate('TAB_SWITCH', 'Keyboard shortcut tab-switch attempt detected');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    
    setIsActive(true);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
      setIsActive(false);
    };
  }, [enabled, terminate]);

  return { isActive, terminated: terminated.current };
}
