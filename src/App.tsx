import { useEffect } from 'react';
import { useThemeStore } from './stores/useThemeStore';
import { MODE_LABELS, usePomodoroStore } from './stores/usePomodoroStore';
import { usePomodoroRuntimeStore } from './stores/usePomodoroRuntimeStore';
import { useAudioStore } from './stores/useAudioStore';
import { formatTimer } from './utils/format';
import { TimerWorkerClient } from './utils/timerWorker';
import { subscribeStoresForCloudSync, useAuthStore } from './stores/useAuthStore';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { AuthModal } from './components/Auth/AuthModal';
import { PomodoroCard } from './components/Pomodoro/PomodoroCard';
import { ZenModeOverlay } from './components/Pomodoro/ZenModeOverlay';
import { SoundMixerPanel } from './components/SoundMixer/SoundMixerPanel';
import { StickyNotesBoard } from './components/StickyNotes/StickyNotesBoard';
import { FocusStatsPanel } from './components/FocusChart/FocusStatsPanel';
import { StudyRoomPanel } from './components/StudyRoom/StudyRoomPanel';
import { RainOverlay } from './components/Atmosphere/RainOverlay';
import { BlobCursor } from './components/Effects/BlobCursor';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function App() {
  const theme = useThemeStore((s) => s.theme);
  const miniTimerOnMinimize = useThemeStore((s) => s.miniTimerOnMinimize);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Recover active session after F5 / reload and drive accurate ticks via Web Worker
  useEffect(() => {
    usePomodoroRuntimeStore.getState().recoverFromReload();

    const worker = new TimerWorkerClient((msg) => {
      const rt = usePomodoroRuntimeStore.getState();
      if (rt.status !== 'running') return;
      if (msg.type === 'DONE') {
        rt.syncTick();
      } else {
        usePomodoroRuntimeStore.setState({ remainingMs: msg.remainingMs });
      }
    });

    const syncWorker = () => {
      const rt = usePomodoroRuntimeStore.getState();
      if (rt.status === 'running' && rt.endTime) {
        worker.start(rt.endTime);
      } else {
        worker.stop();
      }
    };

    syncWorker();
    const unsub = usePomodoroRuntimeStore.subscribe((curr, prev) => {
      if (curr.status !== prev.status || curr.endTime !== prev.endTime) {
        syncWorker();
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        usePomodoroRuntimeStore.getState().syncTick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      unsub();
      worker.destroy();
    };
  }, []);

  // Bridge timer & alarm state with native Electron floating mini-timer & System Tray
  useEffect(() => {
    const desktop = window.desktopApp;
    if (!desktop?.isDesktop) return;

    const pushState = () => {
      const config = usePomodoroStore.getState();
      const rt = usePomodoroRuntimeStore.getState();
      const currentTheme = useThemeStore.getState().theme;
      const totalMs = Math.max(1, config.durations[rt.mode]) * 60_000;
      const progress = Math.max(0, Math.min(1, 1 - rt.remainingMs / totalMs));
      desktop.syncTimerState?.({
        timeText: formatTimer(rt.remainingMs),
        mode: rt.mode,
        modeLabel: MODE_LABELS[rt.mode],
        status: rt.status,
        progress,
        alarmRinging: rt.alarmRinging,
        alarmMessage: rt.alarmMessage,
        theme: currentTheme,
      });
    };

    const unsubCmd = desktop.onMiniCommand?.((cmd) => {
      const rt = usePomodoroRuntimeStore.getState();
      if (cmd === 'stopAlarm') {
        rt.stopAlarm();
      } else if (cmd === 'togglePlay') {
        if (rt.alarmRinging) rt.stopAlarm();
        else if (rt.status === 'running') rt.pause();
        else rt.start();
      } else if (cmd === 'reset') {
        rt.reset();
      }
    });

    const unsubRt = usePomodoroRuntimeStore.subscribe(pushState);
    const unsubTheme = useThemeStore.subscribe(pushState);
    pushState();

    return () => {
      unsubCmd?.();
      unsubRt();
      unsubTheme();
    };
  }, []);

  useEffect(() => {
    window.desktopApp?.setMinimizeToMiniTimer?.(miniTimerOnMinimize);
  }, [miniTimerOnMinimize]);

  // Initialize Supabase Auth session + granular per-record cloud sync subscriptions
  useEffect(() => {
    const cleanupAuth = useAuthStore.getState().initAuth();
    const cleanupSync = subscribeStoresForCloudSync();
    return () => {
      cleanupSync();
      cleanupAuth();
    };
  }, []);

  // Global keyboard shortcuts (Space, R, M, F, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const authState = useAuthStore.getState();

      if (e.key === 'Escape') {
        const rt = usePomodoroRuntimeStore.getState();
        if (rt.alarmRinging) {
          rt.stopAlarm();
          return;
        }
        if (authState.modalOpen) {
          authState.setModalOpen(false);
          return;
        }
        if (rt.zenOpen) {
          rt.setZenOpen(false);
        }
        return;
      }

      if (authState.modalOpen || isTypingTarget(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        const rt = usePomodoroRuntimeStore.getState();
        if (rt.status === 'running') rt.pause();
        else rt.start();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'r') {
        usePomodoroRuntimeStore.getState().reset();
      } else if (lower === 'm') {
        useAudioStore.getState().toggleMute();
      } else if (lower === 'f') {
        usePomodoroRuntimeStore.getState().toggleZen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen relative">
      <RainOverlay />

      <div className="relative z-10 mx-auto max-w-[1240px] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <Header />

        <main className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-6">
            <div className="order-1 lg:order-none">
              <PomodoroCard />
            </div>

            <div className="order-4 lg:order-none">
              <StudyRoomPanel />
            </div>

            <div className="order-5 lg:order-none">
              <FocusStatsPanel />
            </div>
          </div>

          <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-6">
            <div className="order-2 lg:order-none">
              <SoundMixerPanel />
            </div>

            <div className="order-3 lg:order-none">
              <StickyNotesBoard />
            </div>
          </div>
        </main>

        <Footer />
      </div>

      <ZenModeOverlay />
      <AuthModal />
      <BlobCursor />
    </div>
  );
}

export default App;
