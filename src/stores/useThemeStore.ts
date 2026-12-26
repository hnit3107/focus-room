import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ThemeMode } from '../types';

interface ThemeState {
  theme: ThemeMode;
  blobCursorEnabled: boolean;
  miniTimerOnMinimize: boolean;
  updatedAt: number;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleBlobCursor: () => void;
  toggleMiniTimerOnMinimize: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'dark',
      blobCursorEnabled: false, // Off by default per user preference
      miniTimerOnMinimize: true,
      updatedAt: 0,
      toggleTheme: () =>
        set((state) => ({
          theme: state.theme === 'dark' ? 'light' : 'dark',
          updatedAt: Date.now(),
        })),
      setTheme: (theme) => set({ theme, updatedAt: Date.now() }),
      toggleBlobCursor: () =>
        set((state) => ({ blobCursorEnabled: !state.blobCursorEnabled })),
      toggleMiniTimerOnMinimize: () =>
        set((state) => ({ miniTimerOnMinimize: !state.miniTimerOnMinimize })),
    }),
    {
      name: 'focus-room:theme',
      storage: createJSONStorage(() => localStorage),
      version: 3,
      migrate: (persisted, version) => {
        const saved = (persisted ?? {}) as Partial<ThemeState>;
        if (version < 3) {
          return {
            ...saved,
            blobCursorEnabled: false,
          };
        }
        return saved;
      },
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<ThemeState>;
        return {
          ...current,
          ...saved,
          blobCursorEnabled:
            typeof saved.blobCursorEnabled === 'boolean' ? saved.blobCursorEnabled : false,
          miniTimerOnMinimize:
            typeof saved.miniTimerOnMinimize === 'boolean' ? saved.miniTimerOnMinimize : true,
          updatedAt: typeof saved.updatedAt === 'number' ? saved.updatedAt : 0,
        };
      },
    },
  ),
);
