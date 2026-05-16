import { fetchCache } from './fetchCache.js';

async function fetchUsername() {
    try {
        // Use cached fetch with 5 minute TTL
        const data = await fetchCache.fetch('/me', { ttl: 5 * 60 * 1000 });
        const usernameEl = document.querySelector('.username');
        if (usernameEl && data.username) {
            usernameEl.textContent = data.username;
        }
    } catch (err) {
        console.error('Failed to fetch username:', err);
    }
}

fetchUsername();

// ── Theme / Shell ─────────────────────────────────────────────────────────────

const html = document.documentElement;
const themeButtons = document.querySelectorAll('.theme-btn');

function applyTheme(theme: string) {
    html.setAttribute('data-theme', theme);
    themeButtons.forEach(btn => {
        btn.classList.toggle('active', (btn as HTMLElement).dataset.theme === theme);
    });
    localStorage.setItem('theme', theme);
}

themeButtons.forEach(btn => {
    btn.addEventListener('click', () => applyTheme((btn as HTMLElement).dataset.theme as string));
});

const saved = localStorage.getItem('theme');
if (saved) applyTheme(saved);

const profileBtn = document.getElementById('profileBtn');
const profileDropdown = document.getElementById('profileDropdown');
const appearanceBtn = document.getElementById('appearanceBtn');
const appearancePanel = document.getElementById('appearancePanel');

if (profileBtn && profileDropdown) {
    profileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = profileDropdown.classList.toggle('open');
        profileBtn.setAttribute('aria-expanded', isOpen.toString());
        if (!isOpen) appearancePanel?.classList.remove('open');
    });
}

if (appearanceBtn && appearancePanel) {
    appearanceBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        appearancePanel.classList.toggle('open');
        appearanceBtn.classList.toggle('active');
    });
}

document.addEventListener('click', () => {
    profileDropdown?.classList.remove('open');
    appearancePanel?.classList.remove('open');
    appearanceBtn?.classList.remove('active');
    profileBtn?.setAttribute('aria-expanded', 'false');
});

// ── Shared types ──────────────────────────────────────────────────────────────

export type CheckStatus = {
  status: "up" | "down" | "unknown";
  time: number;
};

export type HistorySlot = {
  time: Date | null;
  status: "up" | "down" | "unknown";
};

export type MonitorData = {
  id: number;
  name: string;
  url: string;
  createdAt: number;
  lastCheck: CheckStatus;
  totalChecks: number;
  history: HistorySlot[];
};

// ── Formatting helpers ────────────────────────────────────────────────────────

export function formatLastChecked(unix_timestamp: number | undefined): string {
  if (!unix_timestamp) return "Never";
  const date = new Date(unix_timestamp * 1000);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);

  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  return `${diffHours} hour${diffHours !== 1 ? "s" : ""} ago`;
}

export function formatSlotTime(date: Date): string {
  const month = date.toLocaleString("en-US", { month: "short" });
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month} ${day}, ${hours}:${minutes}`;
}

// ── Uptime rate ───────────────────────────────────────────────────────────────

export function computeUptimeRate(history: HistorySlot[]): number | null {
  const known = history.filter((s) => s.status !== "unknown");
  if (known.length === 0) return null;
  const up = known.filter((s) => s.status === "up").length;
  return (up / known.length) * 100;
}

export function uptimeRateClass(
  rate: number | null,
): "excellent" | "good" | "fair" | "poor" | "unknown" {
  if (rate === null) return "unknown";
  if (rate >= 99) return "excellent";
  if (rate >= 95) return "good";
  if (rate >= 80) return "fair";
  return "poor";
}

// ── History bar ───────────────────────────────────────────────────────────────

export function buildHistoryBar(history: HistorySlot[]): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "history-bar";

  for (const slot of history) {
    const seg = document.createElement("div");
    seg.className = `bar-segment status-${slot.status}`;
    seg.dataset["tooltip"] =
      `${slot.time != null ? formatSlotTime(slot.time) + " - " : ""}${slot.status !== "unknown" ? slot.status : ""}`;
    bar.appendChild(seg);
  }

  return bar;
}

// ── Tooltip ───────────────────────────────────────────────────────────────────

export function initTooltip(tooltip: HTMLElement): void {
  document.addEventListener("mouseover", (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const tooltipText = target.dataset["tooltip"];
    if (!tooltipText) return;

    tooltip.textContent = tooltipText;
    tooltip.style.display = "block";

    requestAnimationFrame(() => {
      const segRect = target.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();

      const GAP = 6;
      const EDGE_PAD = 8;

      let left = segRect.left + segRect.width / 2 - tipRect.width / 2;
      left = Math.max(
        EDGE_PAD,
        Math.min(left, window.innerWidth - tipRect.width - EDGE_PAD),
      );

      let top = segRect.top - tipRect.height - GAP;
      if (top < EDGE_PAD) {
        top = segRect.bottom + GAP;
      }

      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    });
  });

  document.addEventListener("mouseout", (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains("bar-segment")) return;
    const related = e.relatedTarget as HTMLElement | null;
    if (related && target.contains(related)) return;
    tooltip.style.display = "none";
  });
}

// ── API response mapping ──────────────────────────────────────────────────────

export function parseMonitorResponse(data: any[]): MonitorData[] {
  return data.map(
    (m: any): MonitorData => ({
      ...m,
      history: m.history.map(
        (h: any): HistorySlot => ({
          status: h.status,
          time: h.time != null ? new Date(h.time) : null,
        }),
      ),
    }),
  );
}

// ── API ───────────────────────────────────────────────────────────────────────

async function fetchStatus(): Promise<MonitorData[]> {
  try {
    const response = await fetch("/uptime/api/status");
    if (!response.ok) throw new Error("Failed to fetch status");
    return parseMonitorResponse(await response.json());
  } catch {
    return [];
  }
}

let monitors: MonitorData[] = [];

// ── Render ────────────────────────────────────────────────────────────────────

function renderMonitor(monitor: MonitorData): HTMLElement {
  const card = document.createElement("div");
  card.className = "monitor-card";

  // Header row
  const header = document.createElement("div");
  header.className = "monitor-header";

  const nameLink = document.createElement("a");
  nameLink.className = "monitor-name";
  nameLink.href = monitor.url;
  nameLink.target = "_blank";
  nameLink.rel = "noopener noreferrer";
  nameLink.textContent = monitor.name;

  let statusTemp: "up" | "down" | "unknown";
  let timeTemp: number | undefined;
  if (!monitor.lastCheck) {
    statusTemp = "unknown";
    timeTemp = undefined;
  } else {
    statusTemp = monitor.lastCheck.status;
    timeTemp = monitor.lastCheck.time;
  }

  const statusSpan = document.createElement("span");
  statusSpan.className = `monitor-status status-${statusTemp}`;
  statusSpan.textContent = statusTemp.toUpperCase();

  header.appendChild(nameLink);
  header.appendChild(statusSpan);

  // Uptime rate badge
  const rate = computeUptimeRate(monitor.history);
  const rateClass = uptimeRateClass(rate);

  const uptimeBadge = document.createElement("span");
  uptimeBadge.className = `uptime-badge uptime-${rateClass}`;
  uptimeBadge.textContent =
    rate !== null ? `${rate.toFixed(2)}% uptime` : "No data";

  header.appendChild(uptimeBadge);

  // Stats row
  const stats = document.createElement("div");
  stats.className = "monitor-stats";

  const checksSpan = document.createElement("span");
  checksSpan.textContent = `${monitor.totalChecks} total checks`;

  const lastCheckedSpan = document.createElement("span");
  lastCheckedSpan.textContent = `Last checked: ${formatLastChecked(timeTemp)}`;

  stats.appendChild(checksSpan);
  stats.appendChild(lastCheckedSpan);

  card.appendChild(header);
  card.appendChild(buildHistoryBar(monitor.history));
  card.appendChild(stats);

  return card;
}

// ── Tooltip ───────────────────────────────────────────────────────────────────

initTooltip(document.getElementById("tooltip") as HTMLElement);

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function render(): Promise<void> {
  const container = document.getElementById("monitors-container");
  if (!container) return;

  container.innerHTML = "";

  monitors = await fetchStatus();
  for (const monitor of monitors) {
    container.appendChild(renderMonitor(monitor));
  }
}

const logoutBtn = document.querySelector('.dropdown-item--danger');
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        try {
            const response = await fetch('/logout', { method: 'POST' });
            if (response.ok) {
                window.location.href = '/login';
            }
        } catch (err) {
            console.error('Logout failed:', err);
        }
    });
}

render();
setInterval(render, 30_000);
