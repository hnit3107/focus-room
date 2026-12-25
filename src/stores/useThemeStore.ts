import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ThemeMode } from '../types';

interface ThemeState {
  theme: ThemeMode;
  blobCursorEnabled: boolean;
  miniTimerOnMinimize: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleBlobCursor: () => void;
  toggleMiniTimerOnMinimize: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'dark',
      blobCursorEnabled: true,
      miniTimerOnMinimize: true,
      toggleTheme: () =>
        set((state) => {
          const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
          return { theme: next };
        }),
      setTheme: (theme) => set({ theme }),
      toggleBlobCursor: () =>
        set((state) => ({ blobCursorEnabled: !state.blobCursorEnabled })),
      toggleMiniTimerOnMinimize: () =>
        set((state) => ({ miniTimerOnMinimize: !state.miniTimerOnMinimize })),
    }),
    {
      name: 'focus-room:theme',
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persisted) => persisted as Partial<ThemeState>,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<ThemeState>;
        return {
          ...current,
          ...saved,
          blobCursorEnabled:
            typeof saved.blobCursorEnabled === 'boolean' ? saved.blobCursorEnabled : true,
          miniTimerOnMinimize:
            typeof saved.miniTimerOnMinimize === 'boolean' ? saved.miniTimerOnMinimize : true,
        };
      },
    },
  ),
);
