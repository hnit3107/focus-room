import { useEffect } from 'react';
import { useThemeStore } from './stores/useThemeStore';
import { usePomodoroStore } from './stores/usePomodoroStore';
import { useAudioStore } from './stores/useAudioStore';
import { subscribeStoresForCloudSync, useAuthStore } from './stores/useAuthStore';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { AuthModal } from './components/Auth/AuthModal';
import { PomodoroCard } from './components/Pomodoro/PomodoroCard';
import { ZenModeOverlay } from './components/Pomodoro/ZenModeOverlay';
import { SoundMixerPanel } from './components/SoundMixer/SoundMixerPanel';
import { StickyNotesBoard } from './components/StickyNotes/StickyNotesBoard';
import { FocusStatsPanel } from './components/FocusChart/FocusStatsPanel';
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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Initialize Supabase Auth session + debounced cloud sync subscriptions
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
        if (authState.modalOpen) {
          authState.setModalOpen(false);
          return;
        }
        if (usePomodoroStore.getState().zenOpen) {
          usePomodoroStore.getState().setZenOpen(false);
        }
        return;
      }

      if (authState.modalOpen || isTypingTarget(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        const pomo = usePomodoroStore.getState();
        if (pomo.status === 'running') pomo.pause();
        else pomo.start();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'r') {
        usePomodoroStore.getState().reset();
      } else if (lower === 'm') {
        useAudioStore.getState().toggleMute();
      } else if (lower === 'f') {
        usePomodoroStore.getState().toggleZen();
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
