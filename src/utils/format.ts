export function formatTimer(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDurationVi(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return '0 phút';
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} phút`;
  if (mins === 0) return `${hours}g`;
  return `${hours}g ${mins}p`;
}

export function formatDurationLongVi(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return '0 phút';
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} phút`;
  if (mins === 0) return `${hours} giờ`;
  return `${hours} giờ ${mins} phút`;
}
