import { Check, Pin, PinOff } from 'lucide-react';
import { NOTE_TAG_LABELS, useNotesStore } from '../../stores/useNotesStore';
import { usePomodoroStore } from '../../stores/usePomodoroStore';

export function PinnedNoteBanner({ compact = false }: { compact?: boolean }) {
  const pinnedNoteId = usePomodoroStore((s) => s.pinnedNoteId);
  const setPinnedNoteId = usePomodoroStore((s) => s.setPinnedNoteId);

  const notes = useNotesStore((s) => s.notes);
  const toggleComplete = useNotesStore((s) => s.toggleComplete);
  const updateNoteMeta = useNotesStore((s) => s.updateNoteMeta);

  const pinnedNote = pinnedNoteId ? notes.find((n) => n.id === pinnedNoteId) : undefined;

  if (!pinnedNote) {
    if (compact) return null;
    return (
      <div className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/45 px-4 py-3 text-center text-xs sm:text-sm text-[var(--text-muted)]">
        <Pin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>Ghim một tờ giấy note để hiện mục tiêu đang tập trung tại đây</span>
      </div>
    );
  }

  const completedSessions = pinnedNote.completedSessions ?? 0;
  const estimatedSessions = pinnedNote.estimatedSessions;

  const adjustEstimated = (delta: number) => {
    const base = estimatedSessions ?? Math.max(1, completedSessions);
    const next = Math.max(1, Math.min(8, base + delta));
    updateNoteMeta(pinnedNote.id, { estimatedSessions: next });
  };

  return (
    <div
      className={`${compact ? 'mt-4' : 'mt-6'} flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all`}
      style={{
        backgroundColor: `var(--note-${pinnedNote.color}-bg)`,
        borderColor: `var(--note-${pinnedNote.color}-border)`,
        color: `var(--note-${pinnedNote.color}-text)`,
      }}
    >
      <button
        type="button"
        onClick={() => toggleComplete(pinnedNote.id)}
        aria-label={pinnedNote.completed ? 'Đánh dấu chưa xong' : 'Đánh dấu hoàn thành'}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer"
        style={{
          borderColor: `var(--note-${pinnedNote.color}-muted)`,
          backgroundColor: pinnedNote.completed
            ? `var(--note-${pinnedNote.color}-dot)`
            : 'transparent',
          color: pinnedNote.completed ? '#1A1410' : 'transparent',
        }}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p
            className="text-[11px] font-medium uppercase tracking-wider opacity-80"
            style={{ color: `var(--note-${pinnedNote.color}-muted)` }}
          >
            Đang tập trung vào
          </p>
          {pinnedNote.tag && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-black/10">
              {NOTE_TAG_LABELS[pinnedNote.tag]}
            </span>
          )}

          {/* Inline editable session target right below the Pomodoro clock */}
          {estimatedSessions ? (
            <span className="inline-flex items-center gap-0.5 rounded bg-black/10 px-1 py-0.5 font-mono-timer text-[10px]">
              <button
                type="button"
                onClick={() => adjustEstimated(-1)}
                disabled={estimatedSessions <= 1}
                aria-label="Giảm số phiên mục tiêu của note đang ghim"
                className="flex h-4 w-4 items-center justify-center rounded hover:bg-black/15 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                −
              </button>
              <span className="px-0.5">
                {completedSessions}/{estimatedSessions} phiên
              </span>
              <button
                type="button"
                onClick={() => adjustEstimated(1)}
                disabled={estimatedSessions >= 8}
                aria-label="Tăng số phiên mục tiêu của note đang ghim"
                className="flex h-4 w-4 items-center justify-center rounded hover:bg-black/15 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                +
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => updateNoteMeta(pinnedNote.id, { estimatedSessions: 1 })}
              aria-label="Đặt mục tiêu số phiên cho note đang ghim"
              className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-medium opacity-80 hover:opacity-100 cursor-pointer"
            >
              + Đặt phiên
            </button>
          )}
        </div>
        <p
          className={`text-sm font-medium leading-snug break-words ${
            pinnedNote.completed ? 'line-through opacity-65' : ''
          }`}
        >
          {pinnedNote.content}
        </p>
      </div>

      <button
        type="button"
        onClick={() => setPinnedNoteId(null)}
        aria-label="Bỏ ghim khỏi đồng hồ"
        title="Bỏ ghim"
        className="shrink-0 rounded-lg p-1.5 opacity-75 hover:opacity-100 hover:bg-black/10 transition-all cursor-pointer"
      >
        <PinOff className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}
