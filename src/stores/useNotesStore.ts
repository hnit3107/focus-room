import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { NoteColor, NoteTag, StickyNote } from '../types';

export const NOTE_TAG_LABELS: Record<NoteTag, string> = {
  study: 'Học bài',
  reading: 'Đọc sách',
  project: 'Dự án',
  personal: 'Cá nhân',
};

interface NotesState {
  notes: StickyNote[];
  deletedNotes: Record<string, number>;
  scratchpad: string;
  scratchpadUpdatedAt: number;
  addNote: (
    content: string,
    color: NoteColor,
    tag?: NoteTag,
    estimatedSessions?: number,
  ) => string;
  updateNote: (id: string, content: string) => void;
  updateNoteMeta: (
    id: string,
    patch: { tag?: NoteTag; estimatedSessions?: number },
  ) => void;
  incrementNoteSession: (
    id: string,
  ) => { completedGoal: boolean; content?: string; total?: number };
  changeColor: (id: string, color: NoteColor) => void;
  toggleComplete: (id: string) => void;
  deleteNote: (id: string) => void;
  reorderNotes: (fromIndex: number, toIndex: number) => void;
  setScratchpad: (text: string) => void;
  clearScratchpad: () => void;
}

const STORAGE_KEY = 'focus-room:notes';

// Lightweight dirty callback registry so auth sync only pushes changed note IDs
type NotesDirtyListener = (event: { noteIds?: string[]; scratchpad?: boolean }) => void;
const dirtyListeners = new Set<NotesDirtyListener>();

export function onNotesDirty(listener: NotesDirtyListener): () => void {
  dirtyListeners.add(listener);
  return () => {
    dirtyListeners.delete(listener);
  };
}

function emitDirty(event: { noteIds?: string[]; scratchpad?: boolean }) {
  dirtyListeners.forEach((fn) => fn(event));
}

function createNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function randomTilt(): number {
  const value = Math.random() * 3 - 1.5;
  if (Math.abs(value) < 0.35) return value >= 0 ? 0.65 : -0.65;
  return Math.round(value * 100) / 100;
}

function hasPersistedNotes(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

const STARTER_NOTES: StickyNote[] = [
  {
    id: 'starter-1',
    content: 'Đọc xong chương 3 và ghi lại 3 ý chính ra sổ tay',
    color: 'butter',
    tag: 'reading',
    estimatedSessions: 2,
    completedSessions: 0,
    completed: false,
    rotation: -1.1,
    orderIndex: 0,
    createdAt: Date.now() - 3600_000,
    updatedAt: Date.now() - 3600_000,
  },
  {
    id: 'starter-2',
    content: 'Uống một ngụm nước ấm và thả lỏng vai sau mỗi phiên',
    color: 'sage',
    tag: 'personal',
    completed: false,
    rotation: 0.95,
    orderIndex: 1,
    createdAt: Date.now() - 1800_000,
    updatedAt: Date.now() - 1800_000,
  },
];

function stampOrder(notes: StickyNote[]): StickyNote[] {
  return notes.map((note, idx) => ({ ...note, orderIndex: idx }));
}

export const useNotesStore = create<NotesState>()(
  persist(
    (set) => ({
      notes: hasPersistedNotes() ? [] : STARTER_NOTES,
      deletedNotes: {},
      scratchpad: '',
      scratchpadUpdatedAt: 0,

      addNote: (content, color, tag, estimatedSessions) => {
        const trimmed = content.trim();
        const id = createNoteId();
        if (!trimmed) return id;
        const now = Date.now();
        const newNote: StickyNote = {
          id,
          content: trimmed,
          color,
          completed: false,
          rotation: randomTilt(),
          orderIndex: 0,
          createdAt: now,
          updatedAt: now,
          ...(tag ? { tag } : {}),
          ...(estimatedSessions && estimatedSessions > 0
            ? {
                estimatedSessions: Math.min(8, Math.max(1, estimatedSessions)),
                completedSessions: 0,
              }
            : {}),
        };
        const touchedIds: string[] = [id];
        set((state) => {
          const next = [newNote, ...state.notes].map((n, idx) => {
            if (n.id !== id && n.orderIndex !== idx) {
              touchedIds.push(n.id);
              return { ...n, orderIndex: idx, updatedAt: now };
            }
            return { ...n, orderIndex: idx };
          });
          return { notes: next };
        });
        emitDirty({ noteIds: touchedIds });
        return id;
      },

      updateNote: (id, content) => {
        const trimmed = content.trim();
        if (!trimmed) return;
        const now = Date.now();
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, content: trimmed, updatedAt: now } : n,
          ),
        }));
        emitDirty({ noteIds: [id] });
      },

      updateNoteMeta: (id, patch) => {
        const now = Date.now();
        set((state) => ({
          notes: state.notes.map((n) => {
            if (n.id !== id) return n;
            const nextEstimated =
              patch.estimatedSessions !== undefined
                ? Math.max(1, Math.min(8, Math.round(patch.estimatedSessions)))
                : n.estimatedSessions;
            return {
              ...n,
              ...(patch.tag !== undefined ? { tag: patch.tag } : {}),
              ...(nextEstimated !== undefined ? { estimatedSessions: nextEstimated } : {}),
              updatedAt: now,
            };
          }),
        }));
        emitDirty({ noteIds: [id] });
      },

      incrementNoteSession: (id) => {
        let completedGoal = false;
        let content: string | undefined;
        let total: number | undefined;
        const now = Date.now();
        let mutated = false;

        set((state) => ({
          notes: state.notes.map((n) => {
            if (n.id !== id) return n;
            mutated = true;
            content = n.content;
            const currentCount = n.completedSessions ?? 0;
            const target = n.estimatedSessions;
            if (target && target > 0) {
              const nextCount = Math.min(target, currentCount + 1);
              total = target;
              if (nextCount >= target) {
                completedGoal = true;
                return {
                  ...n,
                  completedSessions: target,
                  completed: true,
                  updatedAt: now,
                };
              }
              return {
                ...n,
                completedSessions: nextCount,
                updatedAt: now,
              };
            }
            return {
              ...n,
              completedSessions: currentCount + 1,
              updatedAt: now,
            };
          }),
        }));

        if (mutated) {
          emitDirty({ noteIds: [id] });
        }
        return { completedGoal, content, total };
      },

      changeColor: (id, color) => {
        const now = Date.now();
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, color, updatedAt: now } : n,
          ),
        }));
        emitDirty({ noteIds: [id] });
      },

      toggleComplete: (id) => {
        const now = Date.now();
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, completed: !n.completed, updatedAt: now } : n,
          ),
        }));
        emitDirty({ noteIds: [id] });
      },

      deleteNote: (id) => {
        const now = Date.now();
        set((state) => ({
          notes: stampOrder(state.notes.filter((n) => n.id !== id)),
          deletedNotes: { ...state.deletedNotes, [id]: now },
        }));
        emitDirty({ noteIds: [id] });
      },

      reorderNotes: (fromIndex, toIndex) => {
        const touchedIds: string[] = [];
        const now = Date.now();
        set((state) => {
          if (
            fromIndex === toIndex ||
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= state.notes.length ||
            toIndex >= state.notes.length
          ) {
            return state;
          }
          const copy = [...state.notes];
          const [moved] = copy.splice(fromIndex, 1);
          copy.splice(toIndex, 0, moved);
          const stamped = copy.map((n, idx) => {
            if (n.orderIndex !== idx) {
              touchedIds.push(n.id);
              return { ...n, orderIndex: idx, updatedAt: now };
            }
            return n;
          });
          return { notes: stamped };
        });
        if (touchedIds.length > 0) {
          emitDirty({ noteIds: touchedIds });
        }
      },

      setScratchpad: (text) => {
        const now = Date.now();
        set({ scratchpad: text, scratchpadUpdatedAt: now });
        emitDirty({ scratchpad: true });
      },

      clearScratchpad: () => {
        const now = Date.now();
        set({ scratchpad: '', scratchpadUpdatedAt: now });
        emitDirty({ scratchpad: true });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 3,
      migrate: (persisted) => persisted as Partial<NotesState>,
      partialize: (state) => ({
        notes: state.notes,
        deletedNotes: state.deletedNotes,
        scratchpad: state.scratchpad,
        scratchpadUpdatedAt: state.scratchpadUpdatedAt,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<NotesState>;
        const rawNotes = Array.isArray(saved.notes) ? saved.notes : current.notes;
        const normalized = rawNotes.map((n, idx) => ({
          ...n,
          orderIndex: typeof n.orderIndex === 'number' ? n.orderIndex : idx,
        }));
        normalized.sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
        return {
          ...current,
          ...saved,
          notes: normalized,
          deletedNotes:
            saved.deletedNotes && typeof saved.deletedNotes === 'object'
              ? saved.deletedNotes
              : {},
          scratchpad: typeof saved.scratchpad === 'string' ? saved.scratchpad : '',
          scratchpadUpdatedAt:
            typeof saved.scratchpadUpdatedAt === 'number' ? saved.scratchpadUpdatedAt : 0,
        };
      },
    },
  ),
);
