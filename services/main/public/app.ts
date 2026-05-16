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

document.querySelectorAll('.more-options-wrapper').forEach(wrapper => {
    const btn = wrapper.querySelector('.more-options');
    const dropdown = wrapper.querySelector('.app-dropdown');
    const runBtn = dropdown ? dropdown.querySelector('.app-dropdown-item--run') : null;

    btn?.addEventListener('click', (e) => {
        e.stopPropagation();
        document.querySelectorAll('.app-dropdown.open').forEach(d => {
            if (d !== dropdown) d.classList.remove('open');
        });
        dropdown?.classList.toggle('open');
    });

    runBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        const isRunning = (runBtn as HTMLElement).dataset.state === 'running';
        (runBtn as HTMLElement).dataset.state = isRunning ? 'run' : 'running';
        runBtn.innerHTML = isRunning
            ? `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run`
            : `<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><rect x="6" y="6" width="12" height="12" rx="1"/></svg> Stop`;
        runBtn.classList.toggle('app-dropdown-item--stop', !isRunning);
        runBtn.classList.toggle('app-dropdown-item--run', isRunning);
        dropdown?.classList.remove('open');
    });
});

document.addEventListener('click', () => {
    document.querySelectorAll('.app-dropdown.open').forEach(d => d.classList.remove('open'));
});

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
