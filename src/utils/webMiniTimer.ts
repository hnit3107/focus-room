import { MODE_LABELS, usePomodoroStore } from '../stores/usePomodoroStore';
import { usePomodoroRuntimeStore } from '../stores/usePomodoroRuntimeStore';
import { useThemeStore } from '../stores/useThemeStore';
import { formatTimer } from './format';

let activePipWindow: Window | null = null;
let cleanupFns: Array<() => void> = [];

function cleanupPip() {
  cleanupFns.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore cleanup errors
    }
  });
  cleanupFns = [];
  activePipWindow = null;
}

export async function openWebMiniTimer(): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window === 'undefined' || !window.documentPictureInPicture) {
    return {
      ok: false,
      reason:
        'Trình duyệt này chưa hỗ trợ cửa sổ đồng hồ nổi (hãy dùng bản app Windows .exe hoặc Chrome/Edge mới nhất).',
    };
  }

  if (activePipWindow && !activePipWindow.closed) {
    activePipWindow.focus();
    return { ok: true };
  }

  try {
    const pipWin = await window.documentPictureInPicture.requestWindow({
      width: 278,
      height: 112,
    });
    activePipWindow = pipWin;

    const doc = pipWin.document;
    doc.title = 'Phòng Học Nhỏ • 3107';
    doc.head.innerHTML = `
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
        body {
          display: flex; flex-direction: column; justify-content: space-between;
          height: 100vh; padding: 12px 14px; overflow: hidden;
          transition: background-color 0.25s, color 0.25s;
        }
        body.dark { background: #1E1A16; color: #F3EDE2; }
        body.light { background: #FFFDF8; color: #2B2520; }
        .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .label { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; opacity: 0.88; }
        .dot { width: 7px; height: 7px; border-radius: 999px; background: #D98A4E; }
        .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .timer-wrap { display: flex; align-items: center; gap: 9px; min-width: 0; }
        .hourglass { width: 26px; height: 38px; flex-shrink: 0; transform-origin: center; }
        .hg-cap { fill: #B5AA9C; }
        body.light .hg-cap { fill: #6E6256; }
        .hg-glass { stroke: rgba(243,237,226,0.42); fill: rgba(243,237,226,0.05); }
        body.light .hg-glass { stroke: rgba(43,37,32,0.34); fill: rgba(43,37,32,0.04); }
        .hg-stream { opacity: 0; stroke-dasharray: 2 2; }
        .hourglass.running .hg-stream { opacity: 0.92; animation: sandFlow 0.55s linear infinite; }
        .hourglass.alarm { animation: hgRock 0.85s ease-in-out infinite; }
        @keyframes sandFlow { from { stroke-dashoffset: 4; } to { stroke-dashoffset: 0; } }
        @keyframes hgRock { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(7deg); } }
        .time { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 28px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1; }
        button {
          border: none; border-radius: 10px; padding: 7px 12px; font-size: 12px; font-weight: 600;
          cursor: pointer; white-space: nowrap; flex-shrink: 0;
        }
        .btn-main { background: #D98A4E; color: #1A1410; }
        body.light .btn-main { background: #B85D3B; color: #FFFDF8; }
        .btn-alarm { background: #C96B5B; color: #FFFDF8; animation: pulse 1s infinite; }
        .btn-ghost { background: rgba(128,128,128,0.18); color: inherit; }
        @keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.04); } }
      </style>
    `;

    doc.body.innerHTML = `
      <div class="top">
        <span class="label"><span class="dot" id="dot"></span><span id="mode">Tập trung</span></span>
        <span style="font-size:10px;opacity:0.6;">3107</span>
      </div>
      <div class="row">
        <div class="timer-wrap">
          <svg id="hourglass" class="hourglass" viewBox="0 0 28 40" fill="none" aria-hidden="true">
            <defs>
              <clipPath id="hgTop">
                <path d="M6.5 6.5 H21.5 C21.5 13 18.2 17.5 14.9 19.6 L13.1 19.6 C9.8 17.5 6.5 13 6.5 6.5 Z" />
              </clipPath>
              <clipPath id="hgBot">
                <path d="M13.1 20.4 L14.9 20.4 C18.2 22.5 21.5 27 21.5 33.5 H6.5 C6.5 27 9.8 22.5 13.1 20.4 Z" />
              </clipPath>
            </defs>
            <g clip-path="url(#hgTop)">
              <rect id="sandTop" x="5" y="6.5" width="18" height="13.1" fill="#D98A4E" />
            </g>
            <g clip-path="url(#hgBot)">
              <rect id="sandBot" x="5" y="33.5" width="18" height="0" fill="#D98A4E" />
            </g>
            <line id="hgStream" class="hg-stream" x1="14" y1="19.4" x2="14" y2="33.2" stroke="#D98A4E" stroke-width="1.35" stroke-linecap="round" />
            <path class="hg-glass" d="M6 6 H22 C22 13.2 18.4 17.9 15 20 C18.4 22.1 22 26.8 22 34 H6 C6 26.8 9.6 22.1 13 20 C9.6 17.9 6 13.2 6 6 Z" stroke-width="1.25" stroke-linejoin="round" />
            <rect class="hg-cap" x="3.5" y="3.2" width="21" height="3.1" rx="1.55" />
            <rect class="hg-cap" x="3.5" y="33.7" width="21" height="3.1" rx="1.55" />
          </svg>
          <div class="time" id="time">25:00</div>
        </div>
        <button id="actionBtn" class="btn-main" type="button">Bắt đầu</button>
      </div>
    `;

    const modeEl = doc.getElementById('mode')!;
    const dotEl = doc.getElementById('dot')!;
    const timeEl = doc.getElementById('time')!;
    const actionBtn = doc.getElementById('actionBtn') as HTMLButtonElement;
    const hourglassEl = doc.getElementById('hourglass')!;
    const sandTopEl = doc.getElementById('sandTop')!;
    const sandBotEl = doc.getElementById('sandBot')!;
    const hgStreamEl = doc.getElementById('hgStream')!;

    const render = () => {
      const config = usePomodoroStore.getState();
      const pomo = usePomodoroRuntimeStore.getState();
      const theme = useThemeStore.getState().theme;
      doc.body.className = theme;

      const totalMs = Math.max(1, config.durations[pomo.mode]) * 60_000;
      const p = pomo.alarmRinging ? 1 : Math.max(0, Math.min(1, 1 - pomo.remainingMs / totalMs));
      const chamberH = 13.1;
      sandTopEl.setAttribute('y', (6.5 + p * chamberH).toFixed(2));
      sandTopEl.setAttribute('height', ((1 - p) * chamberH).toFixed(2));
      sandBotEl.setAttribute('y', (33.5 - p * chamberH).toFixed(2));
      sandBotEl.setAttribute('height', (p * chamberH).toFixed(2));

      const accent =
        pomo.mode === 'focus'
          ? theme === 'dark'
            ? '#D98A4E'
            : '#B85D3B'
          : theme === 'dark'
            ? '#7E9F82'
            : '#4D6F52';
      const sandColor = pomo.alarmRinging ? '#C96B5B' : accent;

      timeEl.textContent = formatTimer(pomo.remainingMs);
      sandTopEl.setAttribute('fill', sandColor);
      sandBotEl.setAttribute('fill', sandColor);
      hgStreamEl.setAttribute('stroke', sandColor);
      dotEl.style.backgroundColor = sandColor;

      if (pomo.alarmRinging) {
        hourglassEl.setAttribute('class', 'hourglass alarm');
        modeEl.textContent = '🔔 Hết giờ!';
        actionBtn.textContent = 'Tắt chuông';
        actionBtn.className = 'btn-alarm';
      } else {
        hourglassEl.setAttribute(
          'class',
          pomo.status === 'running' ? 'hourglass running' : 'hourglass',
        );
        modeEl.textContent = MODE_LABELS[pomo.mode];
        actionBtn.textContent =
          pomo.status === 'running'
            ? 'Tạm dừng'
            : pomo.status === 'paused'
              ? 'Tiếp tục'
              : 'Bắt đầu';
        actionBtn.className = pomo.status === 'running' ? 'btn-ghost' : 'btn-main';
      }
    };

    const onAction = () => {
      const pomo = usePomodoroRuntimeStore.getState();
      if (pomo.alarmRinging) {
        pomo.stopAlarm();
      } else if (pomo.status === 'running') {
        pomo.pause();
      } else {
        pomo.start();
      }
    };

    actionBtn.addEventListener('click', onAction);
    const unsubPomo = usePomodoroRuntimeStore.subscribe(render);
    const unsubTheme = useThemeStore.subscribe(render);
    const onUnload = () => cleanupPip();
    pipWin.addEventListener('pagehide', onUnload);

    cleanupFns = [
      () => actionBtn.removeEventListener('click', onAction),
      unsubPomo,
      unsubTheme,
      () => pipWin.removeEventListener('pagehide', onUnload),
    ];

    render();
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Không thể mở cửa sổ đồng hồ nổi trên trình duyệt này.' };
  }
}
