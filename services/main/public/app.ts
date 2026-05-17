import { fetchCache } from './fetchCache.js';

async function fetchUsername() {
    try {
        // Use cached fetch with 5 minute TTL
        const data = await fetchCache.fetch('/me', { ttl: 5 * 60 * 1000 });
        const usernameEl = document.querySelector('.username');
        if (usernameEl && data.username) {
            usernameEl.textContent = data.username;
            // Cache username in localStorage for instant display on next load
            localStorage.setItem('username', data.username);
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

// ═══════════════════════════════════════════════════════════════
// App Creation/Edit Modal
// ═══════════════════════════════════════════════════════════════

const appModal = document.getElementById('appModal');
const appModalTitle = document.getElementById('appModalTitle');
const appForm = document.getElementById('appForm') as HTMLFormElement;
const closeAppModal = document.getElementById('closeAppModal');
const cancelAppBtn = document.getElementById('cancelAppBtn');
const createNewBtn = document.querySelector('.create-new');
const prevStepBtn = document.getElementById('prevStepBtn') as HTMLButtonElement;
const nextStepBtn = document.getElementById('nextStepBtn') as HTMLButtonElement;
const submitAppBtn = document.getElementById('submitAppBtn') as HTMLButtonElement;
const appModalError = document.getElementById('appModalError');

let currentStep = 1;
let editingAppId: string | null = null;
const formData: any = {};

// Open modal for creating new app
if (createNewBtn) {
    createNewBtn.addEventListener('click', () => {
        openAppModal();
    });
}

// Open modal for editing app
document.querySelectorAll('.app-dropdown-item').forEach(item => {
    if (item.textContent?.includes('Edit')) {
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            // TODO: Get app ID from parent card
            openAppModal('app-id-here');
        });
    }
});

function openAppModal(appId?: string) {
    editingAppId = appId || null;
    currentStep = 1;

    if (appId) {
        appModalTitle!.textContent = 'Edit App';
        submitAppBtn!.textContent = 'Save Changes';
        // TODO: Load app data
    } else {
        appModalTitle!.textContent = 'Create New App';
        submitAppBtn!.textContent = 'Create App';
        appForm?.reset();
    }

    updateStepDisplay();
    appModal?.classList.remove('hidden');
}

function closeModal() {
    appModal?.classList.add('hidden');
    appForm?.reset();
    currentStep = 1;
    editingAppId = null;
    hideError();
}

closeAppModal?.addEventListener('click', closeModal);
cancelAppBtn?.addEventListener('click', closeModal);

// Close modal on overlay click
appModal?.addEventListener('click', (e) => {
    if (e.target === appModal) {
        closeModal();
    }
});

// Step navigation
prevStepBtn?.addEventListener('click', () => {
    if (currentStep > 1) {
        currentStep--;
        updateStepDisplay();
    }
});

nextStepBtn?.addEventListener('click', async () => {
    if (validateCurrentStep()) {
        saveCurrentStepData();

        // Determine max steps based on preset
        const maxSteps = getMaxSteps();

        if (currentStep < maxSteps) {
            currentStep++;
            updateStepDisplay();

            // Update docker compose file for step 2 if docker
            if (currentStep === 2 && activePreset === 'docker') {
                await updateDockerCompose();
            }

            // Generate step 3 content (secrets for node)
            if (currentStep === 3 && activePreset === 'node') {
                generateSecretsStep();
            }
        }
    }
});

function getMaxSteps(): number {
    // Docker: 2 steps (basic info -> compose file)
    // Node: 2 steps (basic info -> secrets)
    // Static: 2 steps (basic info -> secrets)
    return 2;
}

function prefillDockerCompose() {
    const composeFile = document.getElementById('composeFile') as HTMLTextAreaElement;
    if (!composeFile || composeFile.value) return; // Don't overwrite if already has content

    const url = formData.url || '';
    const isGithub = url.includes('github.com') || url.includes('gitlab.com');
    const appName = (formData.name || 'app').toLowerCase().replace(/[^a-z0-9-]/g, '-');

    let buildSection = '';
    if (isGithub) {
        buildSection = `    build:
      context: ${url}
      dockerfile: Dockerfile`;
    } else {
        buildSection = `    build: .`;
    }

    const template = `services:
  ${appName}:
${buildSection}
    container_name: ${appName}
    restart: always
    environment:
      - NODE_ENV=production
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data`;

    composeFile.value = template;
}

async function fetchDockerCompose() {
    const composeFile = document.getElementById('composeFile') as HTMLTextAreaElement;
    if (!composeFile) return false;

    const url = formData.url || '';
    const branch = formData.branch || 'main';

    // Check if it's a GitHub URL
    if (url.includes('github.com')) {
        try {
            // Convert GitHub URL to raw content URL
            // https://github.com/user/repo -> https://raw.githubusercontent.com/user/repo/branch/docker-compose.yml
            let rawUrl = url
                .replace('github.com', 'raw.githubusercontent.com')
                .replace(/\.git$/, '');

            if (!rawUrl.endsWith('/')) rawUrl += '/';
            rawUrl += `${branch}/docker-compose.yml`;

            const response = await fetch(rawUrl);
            if (response.ok) {
                const content = await response.text();
                composeFile.value = content;
                return true; // Successfully fetched
            }
        } catch (error) {
            console.log('Could not fetch docker-compose.yml from GitHub, using template');
        }
    }
    // Check if it's a local path
    else if (url && !url.startsWith('http')) {
        try {
            // Try to fetch from local path via backend
            const response = await fetch(`/api/read-compose?path=${encodeURIComponent(url)}`);
            if (response.ok) {
                const data = await response.json();
                if (data.content) {
                    composeFile.value = data.content;
                    return true; // Successfully fetched
                }
            }
        } catch (error) {
            console.log('Could not read local docker-compose.yml, using template');
        }
    }

    // Fallback to template if fetch failed
    prefillDockerCompose();
    return false;
}

async function updateDockerCompose() {
    const composeFile = document.getElementById('composeFile') as HTMLTextAreaElement;
    if (!composeFile || !composeFile.value) {
        // If empty, try to fetch from source
        await fetchDockerCompose();
        return;
    }

    const url = formData.url || '';
    const isGithub = url.includes('github.com') || url.includes('gitlab.com');
    const appName = (formData.name || 'app').toLowerCase().replace(/[^a-z0-9-]/g, '-');

    let currentContent = composeFile.value;

    // Update build section
    let newBuildSection = '';
    if (isGithub) {
        newBuildSection = `    build:
      context: ${url}
      dockerfile: Dockerfile`;
    } else {
        newBuildSection = `    build: .`;
    }

    // Replace build section (handles both single-line and multi-line build configs)
    currentContent = currentContent.replace(
        /    build:.*?(?=\n    [a-z_]|\n  [a-z_]|$)/s,
        newBuildSection
    );

    // Replace container_name
    currentContent = currentContent.replace(
        /container_name: .+/,
        `container_name: ${appName}`
    );

    // Replace service name (the key under services:)
    currentContent = currentContent.replace(
        /(services:\s+)([a-z0-9_-]+):/,
        `$1${appName}:`
    );

    composeFile.value = currentContent;
}

function updateStepDisplay() {
    const maxSteps = getMaxSteps();

    // Update progress indicator
    document.querySelectorAll('.step-progress-item').forEach((item, index) => {
        const step = index + 1;

        // Hide steps that don't apply to current preset
        if (step > maxSteps) {
            (item as HTMLElement).style.display = 'none';
            return;
        }
        (item as HTMLElement).style.display = '';

        if (step < currentStep) {
            item.classList.add('completed');
            item.classList.remove('active');
        } else if (step === currentStep) {
            item.classList.add('active');
            item.classList.remove('completed');
        } else {
            item.classList.remove('active', 'completed');
        }
    });

    // Show/hide form steps based on preset and current step
    document.querySelectorAll('.form-step').forEach((step, index) => {
        const stepNum = index + 1;

        // Step 1: always show when currentStep is 1
        if (stepNum === 1) {
            step.classList.toggle('hidden', currentStep !== 1);
        }
        // Step 2: show for all presets, but toggle content inside
        else if (stepNum === 2) {
            step.classList.toggle('hidden', currentStep !== 2);

            // Show docker compose section for docker preset
            const dockerSection = document.getElementById('dockerComposeSection');
            const secretsSection = document.getElementById('secretsSection');

            if (dockerSection && secretsSection) {
                if (activePreset === 'docker') {
                    dockerSection.classList.remove('hidden');
                    secretsSection.classList.add('hidden');
                } else {
                    // Show secrets for node and static
                    dockerSection.classList.add('hidden');
                    secretsSection.classList.remove('hidden');
                }
            }
        }
    });

    // Update buttons
    if (prevStepBtn) prevStepBtn.disabled = currentStep === 1;

    // Show submit button on last step
    if (currentStep === maxSteps) {
        nextStepBtn?.classList.add('hidden');
        submitAppBtn?.classList.remove('hidden');
    } else {
        nextStepBtn?.classList.remove('hidden');
        submitAppBtn?.classList.add('hidden');
    }
}

function validateCurrentStep(): boolean {
    hideError();

    if (currentStep === 1) {
        const name = (document.getElementById('appName') as HTMLInputElement)?.value;
        const url = (document.getElementById('appUrl') as HTMLInputElement)?.value;

        if (!name || !url) {
            showError('Please fill in all required fields');
            return false;
        }
    }

    return true;
}

function saveCurrentStepData() {
    if (currentStep === 1) {
        formData.name = (document.getElementById('appName') as HTMLInputElement)?.value;
        formData.description = (document.getElementById('appDescription') as HTMLTextAreaElement)?.value;
        formData.url = (document.getElementById('appUrl') as HTMLInputElement)?.value;
        formData.branch = (document.getElementById('appBranch') as HTMLInputElement)?.value;
        formData.autoUpdate = (document.getElementById('appAutoUpdate') as HTMLInputElement)?.checked;
        formData.healthCheck = (document.getElementById('appHealthCheck') as HTMLInputElement)?.value;
        formData.webhookSecret = (document.getElementById('appWebhookSecret') as HTMLInputElement)?.value;
        formData.deployMode = activePreset;
        formData.deploySteps = resolveSteps();
    } else if (currentStep === 2 && activePreset === 'docker') {
        // Save docker compose file
        formData.composeFile = (document.getElementById('composeFile') as HTMLTextAreaElement)?.value;
    }
}



function generateSecretsStep() {
    const secretsList = document.getElementById('secretsList');
    if (!secretsList) return;

    // Start with empty list or load from .env.example
    secretsList.innerHTML = '';
    addSecretRow();
}

const addSecretBtn = document.getElementById('addSecretBtn') as HTMLButtonElement;
addSecretBtn?.addEventListener('click', () => addSecretRow());

function addSecretRow(key = '', value = '') {
    const secretsList = document.getElementById('secretsList');
    if (!secretsList) return;

    const row = document.createElement('div');
    row.className = 'secret-row';
    row.innerHTML = `
        <input type="text" placeholder="KEY" value="${key}" class="secret-key">
        <input type="text" placeholder="value" value="${value}" class="secret-value">
        <button type="button" class="btn-remove-secret" title="Remove">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
        </button>
    `;

    const removeBtn = row.querySelector('.btn-remove-secret');
    removeBtn?.addEventListener('click', () => {
        row.remove();
    });

    secretsList.appendChild(row);
}

// Handle URL input to show/hide branch field
const appUrl = document.getElementById('appUrl');
const branchLabel = document.getElementById('branchLabel');

appUrl?.addEventListener('input', (e) => {
    const url = (e.target as HTMLInputElement).value;
    if (url.includes('github.com') || url.includes('gitlab.com')) {
        branchLabel?.classList.remove('hidden');
    } else {
        branchLabel?.classList.add('hidden');
    }
});

// Handle preset switching and steps preview
type Preset = 'node' | 'docker' | 'static';
let activePreset: Preset = 'node';

function resolveSteps(): string[] {
    if (activePreset === 'docker') {
        const pull = (document.getElementById('docker-pull') as HTMLInputElement)?.checked ?? false;
        const down = (document.getElementById('docker-down') as HTMLInputElement)?.checked ?? false;
        const steps: string[] = [];
        if (pull) steps.push('docker compose pull');
        if (down) steps.push('docker compose down');
        steps.push('docker compose up -d --build');
        return steps;
    }
    if (activePreset === 'static') {
        const portInput = document.getElementById('static-port') as HTMLInputElement;
        const port = portInput?.value || '3000';
        const pullFlagEl = document.querySelector<HTMLInputElement>('input[name="static-pull-flag"]:checked');
        const pullFlag = pullFlagEl?.value ?? 'none';
        const steps: string[] = [];
        const gitPull = pullFlag === 'none' ? 'git pull' : `git pull ${pullFlag}`;
        steps.push(gitPull);
        steps.push(`npx serve -l ${port}`);
        return steps;
    }
    // Node preset
    const pullFlagEl = document.querySelector<HTMLInputElement>('input[name="pull-flag"]:checked');
    const pullFlag = pullFlagEl?.value ?? 'none';
    const installModeEl = document.querySelector<HTMLInputElement>('input[name="install-mode"]:checked');
    const installMode = installModeEl?.value ?? 'npm install';
    const includeBuild = (document.getElementById('include-build') as HTMLInputElement)?.checked ?? false;
    const gitPull = pullFlag === 'none' ? 'git pull' : `git pull ${pullFlag}`;
    const steps: string[] = [gitPull, installMode];
    if (includeBuild) steps.push('npm run build');
    steps.push('pm2: npm start');
    return steps;
}

function updatePreview(): void {
    const previewEl = document.getElementById('steps-preview');
    if (previewEl) previewEl.textContent = resolveSteps().join('\n');
}

// Preset pill switching
document.querySelectorAll<HTMLButtonElement>('.btn-preset-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
        activePreset = pill.dataset.preset as Preset;
        document.querySelectorAll<HTMLButtonElement>('.btn-preset-pill').forEach((p) => {
            p.classList.toggle('active', p.dataset.preset === activePreset);
        });
        document.getElementById('node-options')?.classList.toggle('hidden', activePreset !== 'node');
        document.getElementById('docker-options')?.classList.toggle('hidden', activePreset !== 'docker');
        document.getElementById('static-options')?.classList.toggle('hidden', activePreset !== 'static');
        updatePreview();
    });
});

// Live preview on any option change
document.getElementById('node-options')?.addEventListener('change', updatePreview);
document.getElementById('node-options')?.addEventListener('input', updatePreview);
document.getElementById('docker-options')?.addEventListener('change', updatePreview);
document.getElementById('static-options')?.addEventListener('input', updatePreview);

// Form submission
appForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();

    // Collect all form data
    saveCurrentStepData();

    // Collect secrets only for node preset
    if (activePreset === 'node') {
        const secrets: Record<string, string> = {};
        document.querySelectorAll('.secret-row').forEach(row => {
            const key = (row.querySelector('.secret-key') as HTMLInputElement)?.value;
            const value = (row.querySelector('.secret-value') as HTMLInputElement)?.value;
            if (key && value) {
                secrets[key] = value;
            }
        });
        formData.secrets = secrets;
    }

    try {
        const url = editingAppId ? `/api/apps/${editingAppId}` : '/api/apps';
        const method = editingAppId ? 'PUT' : 'POST';

        const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Failed to save app');
        }

        // Success - reload page or update UI
        window.location.reload();
    } catch (err) {
        showError(err instanceof Error ? err.message : 'An error occurred');
    }
});

function showError(message: string) {
    if (appModalError) {
        appModalError.textContent = message;
        appModalError.classList.remove('hidden');
    }
}

function hideError() {
    appModalError?.classList.add('hidden');
}

// ═══════════════════════════════════════════════════════════════
// Info Page Routing & Navigation
// ═══════════════════════════════════════════════════════════════

const dashboardContent = document.getElementById('dashboardContent');
const infoPage = document.getElementById('infoPage');
const backToDashboardBtn = document.getElementById('backToDashboard');
const statusActionBtn = document.getElementById('statusActionBtn');

let currentAppName: string | null = null;

// Handle navigation to info page
function navigateToInfo(appName: string) {
    currentAppName = appName;

    // Hide dashboard content, show info page
    if (dashboardContent) dashboardContent.classList.add('hidden');
    if (infoPage) infoPage.classList.remove('hidden');

    // Update URL without reload
    history.pushState({ page: 'info', appName }, '', `/${appName}`);

    // Update page title
    document.title = `${appName} - Info`;

    // Load app data
    loadAppInfo(appName);
}

// Handle navigation back to dashboard
function navigateToDashboard() {
    currentAppName = null;

    // Show dashboard content, hide info page
    if (dashboardContent) dashboardContent.classList.remove('hidden');
    if (infoPage) infoPage.classList.add('hidden');

    // Update URL without reload
    history.pushState({ page: 'dashboard' }, '', '/');

    // Update page title
    document.title = 'Dashboard';
}

// Load app info from API
async function loadAppInfo(appName: string) {
    try {
        // Update the page title
        const infoPageTitle = document.getElementById('infoPageTitle');
        if (infoPageTitle) infoPageTitle.textContent = `${appName} Info`;

        // Update app name in the identity card
        const infoAppName = document.getElementById('infoAppName');
        if (infoAppName) infoAppName.textContent = appName;

        // TODO: Fetch actual app data from API
        // const response = await fetch(`/api/apps/${appName}`);
        // const appData = await response.json();

        // For now, use placeholder data
        // You can replace this with actual API calls later
        updateInfoPageData({
            name: appName,
            description: 'App description will be loaded from API',
            path: '/path/to/app',
            autoUpdate: false,
            lastCommit: { code: 'abc123', message: 'Latest commit message' },
            lastDeploy: '5 hr ago',
            logs: ['[Log] Starting application...', '[Log] Server running on port 3000']
        });
    } catch (err) {
        console.error('Failed to load app info:', err);
    }
}

// Update info page with app data
function updateInfoPageData(appData: any) {
    // Update description
    const descEl = document.getElementById('infoAppDesc');
    if (descEl) descEl.textContent = appData.description || 'No description';

    // Update path
    const pathEl = document.getElementById('infoAppPath');
    if (pathEl) pathEl.textContent = appData.path || '/path/to/app';

    // Update auto-update checkbox
    const autoUpdateEl = document.getElementById('infoAutoUpdate') as HTMLInputElement;
    if (autoUpdateEl) autoUpdateEl.checked = appData.autoUpdate || false;

    // Update commit info
    const commitCodeEl = document.getElementById('infoCommitCode');
    const commitMsgEl = document.getElementById('infoCommitMsg');
    if (commitCodeEl && appData.lastCommit) commitCodeEl.textContent = appData.lastCommit.code;
    if (commitMsgEl && appData.lastCommit) commitMsgEl.textContent = appData.lastCommit.message;

    // Update last deploy
    const lastDeployEl = document.getElementById('infoLastDeploy');
    if (lastDeployEl) lastDeployEl.textContent = appData.lastDeploy || 'Never';

    // Update logs
    const logsEl = document.getElementById('infoLogs');
    if (logsEl && appData.logs) {
        logsEl.innerHTML = appData.logs.map((log: string) =>
            `<div class="log-line">${log}</div>`
        ).join('');
    }
}

// Handle browser back/forward buttons
window.addEventListener('popstate', (event) => {
    if (event.state?.page === 'info' && event.state?.appName) {
        navigateToInfo(event.state.appName);
    } else {
        navigateToDashboard();
    }
});

// Handle initial page load with URL routing
window.addEventListener('DOMContentLoaded', () => {
    const path = window.location.pathname;

    // Check if URL is /{app_name}
    if (path !== '/' && path !== '/login' && path !== '/login.html') {
        const appName = path.substring(1); // Remove leading slash
        if (appName) {
            navigateToInfo(appName);
        }
    }
});

// Back to dashboard button
if (backToDashboardBtn) {
    backToDashboardBtn.addEventListener('click', () => {
        navigateToDashboard();
    });
}

// Wire up Info button clicks in app dropdowns
document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const infoBtn = target.closest('.app-dropdown-item:last-child') as HTMLElement;

    if (infoBtn && infoBtn.textContent?.trim() === 'Info') {
        e.preventDefault();
        e.stopPropagation();

        // Get app name from the card
        const appCard = infoBtn.closest('.app-card');
        const appNameEl = appCard?.querySelector('.app-name');
        const appName = appNameEl?.textContent?.trim() || 'App';

        // Close dropdown
        const dropdown = infoBtn.closest('.app-dropdown');
        if (dropdown) dropdown.classList.remove('open');

        // Navigate to info page
        navigateToInfo(appName);
    }
});

// Run / Pending / Stop Toggle Logic (4 second wait)
if (statusActionBtn) {
    statusActionBtn.addEventListener('click', () => {
        // Prevent clicks while pending
        if (statusActionBtn.classList.contains('btn-pending')) return;

        const isRunning = statusActionBtn.classList.contains('btn-stop');

        // 1. Enter Pending State immediately upon click
        statusActionBtn.className = 'info-btn btn-pending';
        statusActionBtn.textContent = 'Pending';

        // 2. Wait 4 seconds, then transition to opposite state
        setTimeout(() => {
            if (isRunning) {
                // Was running -> stopped
                statusActionBtn.className = 'info-btn btn-run';
                statusActionBtn.textContent = 'Run';
            } else {
                // Was stopped -> running
                statusActionBtn.className = 'info-btn btn-stop';
                statusActionBtn.textContent = 'Stop';
            }
        }, 4000);
    });
}
