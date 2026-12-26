import './style.css';
import { ALL_INDIAN_STATES, EVENT_CONFIG, TSHIRT_SIZE_CHART } from './data/mockData.js';
import {
  exportTeamsCsv,
  formatAadhaar,
  isSensitiveHeader,
  loadFromApiValues,
  loadFromFile,
  maskAadhaar,
  maskGenericValue,
  safeUrl,
} from './data/dataLoader.js';
import { FILTER_DIMENSIONS, createFilterStore } from './state/filters.js';
import { createDashboardCharts, formatINR } from './charts/charts.js';

// ---------------------------------------------------------------------------
// Application State
// ---------------------------------------------------------------------------
const appState = {
  authStatus: 'checking',         // 'checking' | 'unauthenticated' | 'authenticated'
  userEmail: '',
  loginEmail: '',
  loginError: '',
  isSigningIn: false,
  isLoggingOut: false,
  teams: [],
  rawHeaders: [],
  expenses: [],
  source: {
    type: 'none',
    label: 'No data connected',
    detail: 'Waiting for authenticated sheet sync.',
  },
  activeTab: 'overview',          // 'overview' | 'teams' | 'finance' | 'logistics' | 'sensitive'
  breakdownGroupBy: 'state',      // 'state' | 'city' | 'arena'
  sizeChartUnit: 'both',          // 'both' | 'in' | 'cm'
  filtersPopoverOpen: false,
  profilePopoverOpen: false,
  openFilterDim: 'state',         // active dimension tab inside Filters popover
  filterDimQueries: { state: '', city: '', college: '', arena: '' },
  expandedTeams: new Set(),
  revealedSensitiveTeams: new Set(),
  revealSensitive: false,         // default masked for safe screen-sharing
  sensitiveView: 'structured',    // 'structured' | 'all-columns'
  sensitiveSearch: '',
  sensitivePage: 1,
  tablePage: 1,
  tablePageSize: 12,
  isLoadingData: false,
  theme: localStorage.getItem('aira_theme') === 'dark' ? 'dark' : 'light',
};

document.documentElement.classList.toggle('dark', appState.theme === 'dark');

const filterStore = createFilterStore();
const charts = createDashboardCharts();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const styles = {
    success: 'border-emerald-500/40 bg-[#0b1f1c] text-emerald-200',
    error: 'border-rose-500/45 bg-[#221017] text-rose-200',
    info: 'border-cyan-500/40 bg-[#0c1926] text-cyan-100',
  };
  const icon = {
    success: `<svg class="w-4 h-4 text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>`,
    error: `<svg class="w-4 h-4 text-rose-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path stroke-linecap="round" d="M12 8v5m0 3.5h.01"/></svg>`,
    info: `<svg class="w-4 h-4 text-cyan-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path stroke-linecap="round" d="M12 11v5m0-8h.01"/></svg>`,
  }[type] || '';

  const el = document.createElement('div');
  el.className = `animate-modal-in flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs shadow-2xl max-w-sm ${styles[type] || styles.info}`;
  el.innerHTML = `${icon}<span class="leading-snug">${escapeHtml(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, 4000);
}

function externalLinkBadge(url, label, colorClass = 'cyan') {
  if (!url) return `<span class="text-[10px] font-mono text-slate-600">—</span>`;
  const palette =
    colorClass === 'amber'
      ? 'bg-amber-500/12 border-amber-400/35 text-amber-200 hover:bg-amber-500/22'
      : colorClass === 'violet'
        ? 'bg-violet-500/12 border-violet-400/35 text-violet-200 hover:bg-violet-500/22'
        : 'bg-cyan-500/12 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/22';

  return `
    <a
      href="${escapeHtml(url)}"
      target="_blank"
      rel="noopener noreferrer"
      onclick="event.stopPropagation()"
      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono transition ${palette}"
      title="Open ${escapeHtml(label)}"
    >
      <span>${escapeHtml(label)}</span>
      <svg class="w-2.5 h-2.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
    </a>
  `;
}

// ---------------------------------------------------------------------------
// Analytics Calculations
// ---------------------------------------------------------------------------
function computeStats(teams, expenses) {
  const expenseByCategory = {};
  for (const c of EVENT_CONFIG.expenseCategories) expenseByCategory[c] = 0;
  let totalSpending = 0;
  for (const e of expenses) {
    const amt = Number(e.amount) || 0;
    totalSpending += amt;
    const key = expenseByCategory[e.category] !== undefined ? e.category : 'Misc';
    expenseByCategory[key] += amt;
  }

  const [cat1, cat2] = EVENT_CONFIG.categories;
  const regRevenueByArena = { [cat1.name]: 0, [cat2.name]: 0 };
  const teamCountByArena = { [cat1.name]: 0, [cat2.name]: 0 };
  const memberCountByArena = { [cat1.name]: 0, [cat2.name]: 0 };

  let totalParticipants = 0;
  let regRevenueTotal = 0;
  let accommRevenue = 0;
  let totalPayable = 0;
  let totalCollected = 0;
  let verifiedCount = 0;
  let pendingCount = 0;
  let mismatchCount = 0;
  let teamsOf3 = 0;
  let teamsOf4 = 0;

  let boys = 0;
  let girls = 0;
  let dayScholars = 0;
  let veg = 0;
  let nonVeg = 0;
  const tshirtCounts = { XS: 0, S: 0, M: 0, L: 0, XL: 0 };

  for (const t of teams) {
    regRevenueTotal += Number(t.regFeeTotal) || 0;
    accommRevenue += Number(t.accomFeeTotal) || 0;
    totalPayable += Number(t.totalPayable) || 0;
    totalCollected += Number(t.transactionAmount) || 0;

    regRevenueByArena[t.arena] = (regRevenueByArena[t.arena] || 0) + (Number(t.regFeeTotal) || 0);
    teamCountByArena[t.arena] = (teamCountByArena[t.arena] || 0) + 1;
    memberCountByArena[t.arena] = (memberCountByArena[t.arena] || 0) + t.members.length;

    if (t.squadCount === 4) teamsOf4 += 1;
    else teamsOf3 += 1;

    if (t.paymentStatus === 'Verified') verifiedCount += 1;
    else if (t.paymentStatus === 'Mismatch') mismatchCount += 1;
    else pendingCount += 1;

    for (const m of t.members) {
      totalParticipants += 1;
      if (tshirtCounts[m.tshirtSize] !== undefined) tshirtCounts[m.tshirtSize] += 1;
      if (m.accom === 'Boys Hostel') boys += 1;
      else if (m.accom === 'Girls Hostel') girls += 1;
      else dayScholars += 1;
      if (m.food === 'Non-Veg') nonVeg += 1;
      else veg += 1;
    }
  }

  const totalRevenue = regRevenueTotal + accommRevenue;
  const netBalance = totalRevenue - totalSpending;
  const hostelCount = boys + girls;

  return {
    totalTeams: teams.length,
    teamsOf3,
    teamsOf4,
    totalParticipants,
    totalSpending,
    expenseByCategory,
    regRevenueTotal,
    regRevenueByArena,
    teamCountByArena,
    memberCountByArena,
    accommRevenue,
    hostelCount,
    totalRevenue,
    netBalance,
    totalPayable,
    totalCollected,
    verifiedCount,
    pendingCount,
    mismatchCount,
    boys,
    girls,
    dayScholars,
    veg,
    nonVeg,
    tshirtCounts,
  };
}

function renderThemeToggleButton() {
  const isDark = appState.theme === 'dark';
  return `
    <button
      id="btn-theme-toggle"
      type="button"
      data-action="toggle-theme"
      class="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center transition cursor-pointer shrink-0"
      aria-label="Toggle dark theme"
      aria-pressed="${isDark}"
      title="${isDark ? 'Switch to light theme' : 'Switch to dark theme'}"
    >
      <svg data-theme-icon="light" class="${isDark ? 'hidden' : ''} w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
      </svg>
      <svg data-theme-icon="dark" class="${isDark ? '' : 'hidden'} w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
      </svg>
    </button>
  `;
}

// ---------------------------------------------------------------------------
// Auth Screens (Checking Session + Clean Minimal Login)
// ---------------------------------------------------------------------------
function renderCheckingScreen() {
  charts.destroyAll();
  document.getElementById('app').innerHTML = `
    <div class="aira-dashboard min-h-screen w-full flex flex-col items-center justify-center p-4 bg-slate-50 text-slate-900">
      <div class="fixed top-4 right-4">${renderThemeToggleButton()}</div>
      <div class="mc-card rounded-2xl px-7 py-6 flex flex-col items-center gap-3 max-w-xs w-full text-center">
        <div class="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
          <svg class="w-5 h-5 text-cyan-500 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.2" class="opacity-25"/>
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
          </svg>
        </div>
        <div>
          <div class="text-sm font-semibold text-slate-100">Mission AIRA A27</div>
          <div class="text-xs font-mono text-slate-400 mt-0.5">Verifying session…</div>
        </div>
      </div>
    </div>
  `;
}

function renderLoginScreen() {
  charts.destroyAll();
  const hasErr = Boolean(appState.loginError);
  document.getElementById('app').innerHTML = `
    <div class="aira-dashboard min-h-screen w-full flex flex-col items-center justify-center p-4 bg-slate-50 text-slate-900">
      <div class="fixed top-4 right-4 z-10">${renderThemeToggleButton()}</div>

      <div class="w-full max-w-sm mc-card rounded-2xl p-6 sm:p-7 space-y-5 animate-modal-in">
        <!-- Brand -->
        <div class="flex flex-col items-center text-center gap-2.5">
          <div class="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-400/25 to-slate-900 border border-cyan-400/40 flex items-center justify-center shadow-sm">
            <svg class="w-5 h-5 text-cyan-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="4" y="8" width="16" height="11" rx="3" />
              <path d="M12 8V4" />
              <circle cx="9" cy="13.5" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="15" cy="13.5" r="1.4" fill="currentColor" stroke="none" />
              <path d="M2 12v3M22 12v3" stroke-linecap="round" />
            </svg>
          </div>
          <div>
            <h1 class="text-lg font-bold tracking-tight text-slate-100">Mission AIRA A27</h1>
            <p class="text-xs text-slate-400 mt-0.5">Command Dashboard · Authorized Sign In</p>
          </div>
        </div>

        <!-- Error Banner -->
        <div
          id="login-error-banner"
          role="alert"
          class="${hasErr ? '' : 'hidden'} rounded-lg border px-3 py-2.5 text-xs flex items-start gap-2 bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-500/40"
        >
          <svg class="w-4 h-4 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="9"/>
            <path stroke-linecap="round" d="M12 8v4.5m0 3.5h.01"/>
          </svg>
          <span id="login-error-text">${escapeHtml(appState.loginError)}</span>
        </div>

        <!-- Login Form -->
        <form id="login-form" class="space-y-4" novalidate>
          <div class="space-y-1.5">
            <label for="login-email" class="block text-xs font-medium text-slate-300">Email</label>
            <input
              id="login-email"
              name="email"
              type="email"
              autocomplete="email"
              required
              value="${escapeHtml(appState.loginEmail)}"
              placeholder="name@domain.com"
              class="w-full h-10 px-3 rounded-lg border text-sm focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 transition"
            />
          </div>

          <div class="space-y-1.5">
            <label for="login-code" class="block text-xs font-medium text-slate-300">6-digit Google Authenticator Code</label>
            <input
              id="login-code"
              name="code"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="7"
              required
              placeholder="000000"
              class="w-full h-10 px-3 rounded-lg border text-center font-mono text-base tracking-[0.28em] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 transition"
            />
          </div>

          <button
            id="btn-login-submit"
            type="submit"
            ${appState.isSigningIn ? 'disabled' : ''}
            class="w-full h-10 rounded-lg bg-cyan-600 hover:bg-cyan-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
          >
            ${
              appState.isSigningIn
                ? `<svg class="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" class="opacity-30"/><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg><span>Verifying…</span>`
                : `<span>Verify &amp; Sign In</span>`
            }
          </button>
        </form>

        <p class="text-[11px] text-center text-slate-400 leading-relaxed pt-1 border-t border-slate-800/80">
          Protected by TOTP verification and a 30-day HttpOnly session cookie.
        </p>
      </div>
    </div>
  `;

  const focusTarget = appState.loginEmail
    ? document.getElementById('login-code')
    : document.getElementById('login-email');
  focusTarget?.focus();
}

// ---------------------------------------------------------------------------
// App Shell (Fixed Viewport Header + Tab Stage + Floating Popovers)
// ---------------------------------------------------------------------------
function renderShell() {
  document.getElementById('app').innerHTML = `
    <div class="aira-dashboard min-h-screen lg:h-screen lg:w-screen lg:overflow-hidden flex flex-col bg-slate-50 text-slate-900">
      <!-- Compact Single-Row Command Header -->
      <header class="shrink-0 z-30 border-b border-slate-200 bg-white px-3 sm:px-4 shadow-sm">
        <div class="min-h-[54px] py-2 lg:py-0 lg:h-[54px] flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
          <!-- Brand + Source Badge -->
          <div class="flex items-center gap-2 shrink-0 min-w-0">
            <div class="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400/25 to-slate-900 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <svg class="w-4 h-4 text-cyan-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="4" y="8" width="16" height="11" rx="3" />
                <path d="M12 8V4" />
                <circle cx="9" cy="13.5" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="15" cy="13.5" r="1.4" fill="currentColor" stroke="none" />
                <path d="M2 12v3M22 12v3" stroke-linecap="round" />
              </svg>
            </div>
            <div class="flex items-center gap-2 min-w-0">
              <h1 class="text-sm sm:text-base font-bold tracking-tight text-slate-50 whitespace-nowrap">Mission AIRA A27</h1>
              <span id="source-badge" class="hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium border whitespace-nowrap"></span>
            </div>
          </div>

          <!-- Navigation Tabs (no scrollbar, wraps gracefully on small mobile only) -->
          <nav class="order-3 lg:order-2 w-full lg:w-auto flex flex-wrap lg:flex-nowrap items-center justify-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0" aria-label="Dashboard sections">
            ${[
              { id: 'overview', label: 'Overview' },
              { id: 'teams', label: 'Teams' },
              { id: 'finance', label: 'Finance' },
              { id: 'logistics', label: 'Logistics' },
              { id: 'sensitive', label: 'Sensitive Info', icon: 'lock' },
            ]
              .map(
                (tab) => `
              <button
                type="button"
                data-tab="${tab.id}"
                class="nav-tab-btn px-2.5 xl:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer inline-flex items-center gap-1"
              >${
                tab.icon === 'lock'
                  ? `<svg class="w-3 h-3 shrink-0 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`
                  : ''
              }<span>${tab.label}</span></button>
            `
              )
              .join('')}
          </nav>

          <!-- Right Controls: Filters, Upload, Profile, Logout, Theme (single row) -->
          <div class="order-2 lg:order-3 flex items-center gap-1.5 shrink-0 flex-nowrap relative justify-end">
            <!-- Filters Popover Trigger -->
            <div class="relative popover-anchor" id="filters-popover-anchor">
              <button
                id="btn-filters-popover"
                type="button"
                data-action="toggle-filters"
                aria-label="Filters"
                class="h-8 px-2 xl:px-2.5 rounded-lg bg-[#0c1424] hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <svg class="w-3.5 h-3.5 text-cyan-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/>
                </svg>
                <span class="hidden xl:inline">Filters</span>
                <span id="header-filter-count" class="hidden px-1.5 py-0.2 rounded-full bg-cyan-400/25 text-cyan-200 font-mono text-[10px]"></span>
              </button>
              <div id="filters-popover" class="hidden dropdown-panel absolute right-0 top-full mt-2 w-[310px] sm:w-[370px] rounded-xl p-3 z-50 animate-modal-in"></div>
            </div>

            <label
              for="file-upload-input"
              title="Upload local .xlsx / .csv file"
              aria-label="Upload local .xlsx / .csv file"
              class="h-8 px-2 2xl:px-2.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-600/60 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <svg class="w-3.5 h-3.5 text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              <span class="hidden 2xl:inline">Upload</span>
              <input id="file-upload-input" type="file" accept=".xlsx,.xls,.csv" class="hidden" />
            </label>

            <!-- Divider -->
            <span class="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" aria-hidden="true"></span>

            <!-- Profile / Account Icon with Custom Styled Tooltip/Popover -->
            <div class="relative profile-anchor shrink-0" id="profile-popover-anchor" data-open="false">
              <button
                id="btn-profile-popover"
                type="button"
                data-action="toggle-profile"
                aria-label="Account info"
                aria-expanded="false"
                aria-describedby="profile-tooltip"
                class="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M5 20a7 7 0 0 1 14 0" />
                </svg>
              </button>
              <div
                id="profile-tooltip"
                role="tooltip"
                class="profile-tooltip dropdown-panel absolute right-0 top-full mt-2 min-w-[210px] max-w-[300px] rounded-xl px-3.5 py-2.5 z-50"
              >
                <span class="absolute -top-1.5 right-3 w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-slate-200 dark:bg-slate-800 dark:border-slate-600" aria-hidden="true"></span>
                <div class="relative">
                  <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Signed in as</div>
                  <div id="profile-tooltip-email" class="text-xs font-mono font-medium text-slate-100 mt-0.5 break-all">${escapeHtml(appState.userEmail)}</div>
                </div>
              </div>
            </div>

            ${renderThemeToggleButton()}

            <button
              id="btn-logout"
              type="button"
              data-action="logout"
              ${appState.isLoggingOut ? 'disabled' : ''}
              aria-label="Log out"
              class="h-8 px-2 sm:px-2.5 rounded-lg border border-rose-300/70 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-200 text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
              <span class="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <!-- Active Tab Viewport Stage -->
      <main id="tab-stage" class="flex-1 min-h-0 overflow-hidden"></main>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Header & Popovers
// ---------------------------------------------------------------------------
function renderHeaderState() {
  const tooltipEmail = document.getElementById('profile-tooltip-email');
  if (tooltipEmail) {
    tooltipEmail.textContent = appState.userEmail || 'Unknown user';
  }
  const profileAnchor = document.getElementById('profile-popover-anchor');
  const profileBtn = document.getElementById('btn-profile-popover');
  if (profileAnchor && profileBtn) {
    profileAnchor.setAttribute('data-open', String(appState.profilePopoverOpen));
    profileBtn.setAttribute('aria-expanded', String(appState.profilePopoverOpen));
  }

  const badge = document.getElementById('source-badge');
  if (!badge) return;
  const cfg = {
    sheet: { cls: 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200', dot: 'bg-emerald-400', glow: 'rgba(16,185,129,0.55)' },
    file: { cls: 'bg-cyan-500/12 border-cyan-400/35 text-cyan-200', dot: 'bg-cyan-400', glow: 'rgba(34,211,238,0.55)' },
    none: { cls: 'bg-slate-100 border-slate-200 text-slate-600', dot: 'bg-slate-400', glow: 'rgba(100,116,139,0.35)' },
  }[appState.source.type] || { cls: 'bg-slate-100 border-slate-200 text-slate-600', dot: 'bg-slate-400', glow: 'rgba(100,116,139,0.35)' };

  badge.className = `hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium border whitespace-nowrap ${cfg.cls}`;
  badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full status-beacon ${cfg.dot}" style="--beacon-color:${cfg.glow}"></span><span>${escapeHtml(appState.source.label)}</span>`;
  document.querySelectorAll('.nav-tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === appState.activeTab;
    const isSensitive = btn.dataset.tab === 'sensitive';
    btn.className = `nav-tab-btn px-2.5 xl:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer inline-flex items-center gap-1 ${
      active
        ? isSensitive
          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 shadow-sm'
          : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 shadow-sm'
        : isSensitive
          ? 'text-slate-400 hover:text-amber-200 border border-transparent'
          : 'text-slate-400 hover:text-slate-200 border border-transparent'
    }`;
  });

  const activeCount = filterStore.getActiveCount();
  const countEl = document.getElementById('header-filter-count');
  countEl.textContent = String(activeCount);
  countEl.classList.toggle('hidden', activeCount === 0);

  const fBtn = document.getElementById('btn-filters-popover');
  fBtn.classList.toggle('border-cyan-400/50', activeCount > 0 || appState.filtersPopoverOpen);
  fBtn.classList.toggle('text-cyan-100', activeCount > 0 || appState.filtersPopoverOpen);
}

function updateThemeToggle() {
  const button = document.getElementById('btn-theme-toggle');
  if (!button) return;
  const isDark = appState.theme === 'dark';
  button.setAttribute('aria-pressed', String(isDark));
  button.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
  button.querySelector('[data-theme-icon="light"]').classList.toggle('hidden', isDark);
  button.querySelector('[data-theme-icon="dark"]').classList.toggle('hidden', !isDark);
}

function setTheme(theme) {
  appState.theme = theme === 'dark' ? 'dark' : 'light';
  localStorage.setItem('aira_theme', appState.theme);
  document.documentElement.classList.toggle('dark', appState.theme === 'dark');
  updateThemeToggle();
  if (appState.authStatus === 'authenticated') {
    renderActiveTab();
  }
}

function renderFiltersPopover() {
  const pop = document.getElementById('filters-popover');
  pop.classList.toggle('hidden', !appState.filtersPopoverOpen);
  if (!appState.filtersPopoverOpen) return;

  const activeDim = appState.openFilterDim;
  const prevActive = document.activeElement;
  const shouldRefocus = prevActive?.dataset?.popSearch === activeDim;
  const selStart = shouldRefocus ? prevActive.selectionStart : null;
  const selEnd = shouldRefocus ? prevActive.selectionEnd : null;

  const opts = filterStore.getOptions(
    appState.teams,
    activeDim,
    activeDim === 'state' ? ALL_INDIAN_STATES : []
  );
  const q = (appState.filterDimQueries[activeDim] || '').trim().toLowerCase();
  const visibleOpts = q ? opts.filter((o) => o.value.toLowerCase().includes(q)) : opts;
  const pills = filterStore.getActivePills();

  pop.innerHTML = `
    <div class="flex items-center justify-between gap-2 mb-2.5">
      <span class="text-xs font-semibold text-slate-100">Multi-Select Filters</span>
      <button type="button" id="btn-pop-clear-all" class="text-[11px] font-mono text-slate-400 hover:text-rose-300 transition cursor-pointer ${pills.length === 0 ? 'opacity-40 pointer-events-none' : ''}">
        Clear All (${pills.length})
      </button>
    </div>

    <!-- Dimension Tabs -->
    <div class="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#070c15] border border-slate-800 mb-2.5">
      ${FILTER_DIMENSIONS.map((dim) => {
        const count = filterStore.getState().selected[dim.key].size;
        const isActive = dim.key === activeDim;
        return `
          <button type="button" data-pop-dim="${dim.key}" class="py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
            isActive ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30' : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }">
            ${dim.label}${count > 0 ? ` <span class="font-mono text-[9.5px] text-cyan-300">${count}</span>` : ''}
          </button>
        `;
      }).join('')}
    </div>

    ${
      opts.length > 4
        ? `<input
            type="text"
            data-pop-search="${activeDim}"
            value="${escapeHtml(appState.filterDimQueries[activeDim] || '')}"
            placeholder="Search ${activeDim}..."
            class="w-full h-8 px-2.5 mb-2 rounded-lg bg-[#070c15] border border-slate-700/80 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70"
          />`
        : ''
    }

    <div class="max-h-52 overflow-y-auto space-y-0.5 pr-0.5">
      ${
        visibleOpts.length === 0
          ? `<div class="py-4 text-center text-xs text-slate-500">No matches</div>`
          : visibleOpts
              .map(
                (o) => `
            <label class="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-800/80 text-xs cursor-pointer transition ${o.selected ? 'bg-cyan-500/12 text-cyan-100' : 'text-slate-300'} ${o.count === 0 && !o.selected ? 'opacity-45' : ''}">
              <span class="flex items-center gap-2 min-w-0">
                <input type="checkbox" data-filter-cb="${activeDim}" value="${escapeHtml(o.value)}" ${o.selected ? 'checked' : ''} class="w-3.5 h-3.5 rounded accent-cyan-400 cursor-pointer shrink-0" />
                <span class="truncate">${escapeHtml(o.value)}</span>
              </span>
              <span class="font-mono text-[10px] text-slate-500 shrink-0">${o.count}</span>
            </label>
          `
              )
              .join('')
      }
    </div>

    ${
      pills.length > 0
        ? `<div class="flex flex-wrap gap-1 mt-2.5 pt-2.5 border-t border-slate-800/90 max-h-16 overflow-y-auto">
            ${pills
              .map(
                (p) => `
              <button type="button" data-remove-pill="${p.key}" data-remove-value="${escapeHtml(p.value)}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/12 border border-cyan-400/30 text-[10px] text-cyan-100 hover:bg-rose-500/15 hover:border-rose-400/40 transition cursor-pointer">
                <span class="truncate max-w-[120px]">${escapeHtml(p.value)}</span>
                <span>×</span>
              </button>
            `
              )
              .join('')}
          </div>`
        : ''
    }
  `;

  if (shouldRefocus) {
    const inp = pop.querySelector(`[data-pop-search="${activeDim}"]`);
    if (inp) {
      inp.focus();
      if (selStart !== null && selEnd !== null) inp.setSelectionRange(selStart, selEnd);
    }
  }
}

function renderActivePillsStrip() {
  const pills = filterStore.getActivePills();
  if (pills.length === 0) return '';
  return `
    <div class="flex items-center gap-1.5 flex-wrap">
      ${pills
        .map(
          (p) => `
        <button type="button" data-remove-pill="${p.key}" data-remove-value="${escapeHtml(p.value)}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/12 border border-cyan-400/35 text-[10.5px] text-cyan-100 hover:bg-rose-500/15 hover:border-rose-400/40 transition cursor-pointer">
          <span class="text-slate-400">${escapeHtml(p.label)}:</span>
          <span class="max-w-[130px] truncate">${escapeHtml(p.value)}</span>
          <span>×</span>
        </button>
      `
        )
        .join('')}
      <button type="button" data-action="clear-filters" class="text-[10.5px] font-mono text-rose-300 hover:underline ml-1 cursor-pointer">Clear</button>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// TAB 1: Overview (No-Scroll 6 KPIs + 2x2 Chart Grid)
// ---------------------------------------------------------------------------
function renderOverviewTab(dimTeams) {
  const s = computeStats(dimTeams, appState.expenses);
  const [cat1, cat2] = EVENT_CONFIG.categories;
  const isProfit = s.netBalance >= 0;
  const pct = (n, tot) => (tot > 0 ? ((n / tot) * 100).toFixed(0) : '0');

  const stage = document.getElementById('tab-stage');
  stage.innerHTML = `
    <div class="h-full min-h-0 flex flex-col gap-3 p-3 sm:p-4 overflow-y-auto lg:overflow-hidden">
      <!-- 6 Compact KPI Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 shrink-0">
        <div class="mc-card mc-kpi-accent rounded-xl px-3 py-2.5" style="--accent:#22d3ee">
          <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Total Teams</div>
          <div class="text-xl sm:text-2xl font-bold font-mono text-slate-50 tabular-nums leading-tight mt-0.5">${s.totalTeams}</div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5 truncate">${s.teamsOf3}×3m · ${s.teamsOf4}×4m</div>
        </div>

        <div class="mc-card mc-kpi-accent rounded-xl px-3 py-2.5" style="--accent:#f59e0b">
          <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Participants</div>
          <div class="text-xl sm:text-2xl font-bold font-mono text-slate-50 tabular-nums leading-tight mt-0.5">${s.totalParticipants}</div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5 truncate">CC ${s.memberCountByArena[cat1.name] || 0} · GG ${s.memberCountByArena[cat2.name] || 0}</div>
        </div>

        <div class="mc-card mc-kpi-accent rounded-xl px-3 py-2.5" style="--accent:#06b6d4">
          <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Reg Revenue</div>
          <div class="text-xl sm:text-2xl font-bold font-mono text-cyan-200 tabular-nums leading-tight mt-0.5">${formatINR(s.regRevenueTotal)}</div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5 truncate">₹2,400 / ₹3,200</div>
        </div>

        <div class="mc-card mc-kpi-accent rounded-xl px-3 py-2.5" style="--accent:#a78bfa">
          <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Accom Revenue</div>
          <div class="text-xl sm:text-2xl font-bold font-mono text-violet-200 tabular-nums leading-tight mt-0.5">${formatINR(s.accommRevenue)}</div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5 truncate">${s.hostelCount} stays @ ₹250</div>
        </div>

        <div class="mc-card mc-kpi-accent rounded-xl px-3 py-2.5" style="--accent:#f43f5e">
          <div class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Total Spending</div>
          <div class="text-xl sm:text-2xl font-bold font-mono text-rose-200 tabular-nums leading-tight mt-0.5">${formatINR(s.totalSpending)}</div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5 truncate">${appState.expenses.length ? `${appState.expenses.length} items (event-wide)` : 'No spending sheet connected yet'}</div>
        </div>

        <div class="mc-card mc-kpi-accent rounded-xl px-3 py-2.5" style="--accent:${isProfit ? '#10b981' : '#f43f5e'}">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[10px] font-mono uppercase tracking-wider text-slate-400">Net Balance</span>
            <span class="text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded-full border ${isProfit ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300' : 'bg-rose-500/15 border-rose-500/35 text-rose-300'}">${isProfit ? 'Surplus' : 'Deficit'}</span>
          </div>
          <div class="text-xl sm:text-2xl font-bold font-mono tabular-nums leading-tight mt-0.5 ${isProfit ? 'text-emerald-300' : 'text-rose-300'}">${isProfit ? '+' : '-'}${formatINR(Math.abs(s.netBalance))}</div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5 truncate">Rev: ${formatINR(s.totalRevenue)}</div>
        </div>
      </div>

      <!-- Compact 2x2 Chart Grid -->
      <div class="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 lg:grid-rows-2 gap-3">
        <!-- Chart 1: Revenue vs Spending -->
        <div class="mc-card rounded-xl p-3 flex flex-col min-h-[210px] lg:min-h-0">
          <div class="flex items-center justify-between gap-2 mb-1.5 shrink-0">
            <div class="text-xs font-semibold text-slate-100">Revenue vs. Spending</div>
            <span class="text-[10px] font-mono text-slate-400">INR · Filtered Rev vs Total Outflow</span>
          </div>
          <div class="relative flex-1 min-h-0 w-full">
            <canvas id="ov-chart-fin"></canvas>
          </div>
        </div>

        <!-- Chart 2: Arena / State Breakdown -->
        <div class="mc-card rounded-xl p-3 flex flex-col min-h-[210px] lg:min-h-0">
          <div class="flex items-center justify-between gap-2 mb-1.5 shrink-0">
            <div class="text-xs font-semibold text-slate-100">Teams by ${appState.breakdownGroupBy === 'arena' ? 'Arena' : appState.breakdownGroupBy === 'city' ? 'City' : 'State'}</div>
            <div class="inline-flex rounded-md bg-[#060b14] border border-slate-800 p-0.5">
              ${['state', 'city', 'arena']
                .map(
                  (m) => `
                <button type="button" data-breakdown-mode="${m}" class="px-2 py-0.5 rounded text-[10px] font-medium capitalize transition cursor-pointer ${
                  appState.breakdownGroupBy === m ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35' : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }">${m}</button>
              `
                )
                .join('')}
            </div>
          </div>
          <div class="relative flex-1 min-h-0 w-full">
            <canvas id="ov-chart-breakdown"></canvas>
          </div>
        </div>

        <!-- Chart 3: T-Shirt Sizes Bar Chart -->
        <div class="mc-card rounded-xl p-3 flex flex-col min-h-[210px] lg:min-h-0">
          <div class="flex items-center justify-between gap-2 mb-1.5 shrink-0">
            <div class="text-xs font-semibold text-slate-100">T-Shirt Sizes (XS – XL)</div>
            <button type="button" data-jump-tab="logistics" class="text-[10px] font-mono text-cyan-300 hover:underline cursor-pointer">Size Chart →</button>
          </div>
          <div class="relative flex-1 min-h-0 w-full">
            <canvas id="ov-chart-tshirt"></canvas>
          </div>
        </div>

        <!-- Chart 4: Dual Donuts (Hostel Boys/Girls + Food Veg/Non-Veg) -->
        <div class="mc-card rounded-xl p-3 grid grid-cols-2 gap-3 min-h-[210px] lg:min-h-0">
          <!-- Hostel -->
          <div class="flex flex-col min-h-0 min-w-0">
            <div class="text-xs font-semibold text-slate-100 mb-1 shrink-0 truncate">Hostel Stay</div>
            <div class="flex-1 min-h-0 flex items-center gap-2">
              <div class="relative h-full max-h-[150px] aspect-square shrink-0 mx-auto">
                <canvas id="ov-chart-accomm"></canvas>
              </div>
              <div class="hidden xl:flex flex-col gap-1.5 text-[10.5px] font-mono min-w-0 flex-1">
                <div class="flex items-center justify-between gap-1"><span class="text-cyan-300 truncate">● Boys</span><span class="text-slate-100">${s.boys}</span></div>
                <div class="flex items-center justify-between gap-1"><span class="text-violet-300 truncate">● Girls</span><span class="text-slate-100">${s.girls}</span></div>
                <div class="flex items-center justify-between gap-1"><span class="text-slate-400 truncate">● Day</span><span class="text-slate-300">${s.dayScholars}</span></div>
              </div>
            </div>
            <div class="xl:hidden flex items-center justify-center gap-2 text-[9.5px] font-mono mt-1 shrink-0">
              <span class="text-cyan-300">B:${s.boys}</span>
              <span class="text-violet-300">G:${s.girls}</span>
              <span class="text-slate-400">D:${s.dayScholars}</span>
            </div>
          </div>

          <!-- Food -->
          <div class="flex flex-col min-h-0 min-w-0 border-l border-slate-800/80 pl-3">
            <div class="text-xs font-semibold text-slate-100 mb-1 shrink-0 truncate">Food Prefs</div>
            <div class="flex-1 min-h-0 flex items-center gap-2">
              <div class="relative h-full max-h-[150px] aspect-square shrink-0 mx-auto">
                <canvas id="ov-chart-food"></canvas>
              </div>
              <div class="hidden xl:flex flex-col gap-1.5 text-[10.5px] font-mono min-w-0 flex-1">
                <div class="flex items-center justify-between gap-1"><span class="text-emerald-300 truncate">● Veg</span><span class="text-slate-100">${s.veg} <span class="text-slate-500">(${pct(s.veg, s.totalParticipants)}%)</span></span></div>
                <div class="flex items-center justify-between gap-1"><span class="text-orange-300 truncate">● Non-Veg</span><span class="text-slate-100">${s.nonVeg} <span class="text-slate-500">(${pct(s.nonVeg, s.totalParticipants)}%)</span></span></div>
              </div>
            </div>
            <div class="xl:hidden flex items-center justify-center gap-2 text-[9.5px] font-mono mt-1 shrink-0">
              <span class="text-emerald-300">V:${s.veg}</span>
              <span class="text-orange-300">NV:${s.nonVeg}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  charts.renderRevenueVsSpending('ovFin', document.getElementById('ov-chart-fin'), s);
  charts.renderBreakdown('ovBd', document.getElementById('ov-chart-breakdown'), dimTeams, appState.breakdownGroupBy);
  charts.renderTshirts('ovTee', document.getElementById('ov-chart-tshirt'), s.tshirtCounts);
  charts.renderAccommodations('ovAcc', document.getElementById('ov-chart-accomm'), s, true);
  charts.renderFood('ovFood', document.getElementById('ov-chart-food'), s, true);
}

// ---------------------------------------------------------------------------
// TAB 2: Teams (Clean operational view — zero sensitive personal/banking fields)
// ---------------------------------------------------------------------------
function renderTeamsTab() {
  const teams = filterStore.applyTeams(appState.teams);
  const memberTotal = teams.reduce((s, t) => s + t.members.length, 0);
  const totalPages = Math.max(1, Math.ceil(teams.length / appState.tablePageSize));
  if (appState.tablePage > totalPages) appState.tablePage = totalPages;
  const startIdx = (appState.tablePage - 1) * appState.tablePageSize;
  const pageTeams = teams.slice(startIdx, startIdx + appState.tablePageSize);
  const allExpanded = pageTeams.length > 0 && pageTeams.every((t) => appState.expandedTeams.has(t.registrationId));

  const [cat1] = EVENT_CONFIG.categories;
  const { key: sortKey, dir: sortDir } = filterStore.getState().sort;

  const columns = [
    { key: 'registrationId', label: 'Reg ID' },
    { key: 'teamName', label: 'Team Name' },
    { key: 'arena', label: 'Arena' },
    { key: 'squadCount', label: 'Squad' },
    { key: 'college', label: 'College / Location' },
    { key: 'totalPayable', label: 'Payable' },
    { key: 'paymentStatus', label: 'Status' },
  ];

  const rowsHtml =
    pageTeams.length === 0
      ? `<tr><td colspan="${columns.length}" class="py-12 text-center text-slate-400 text-sm">No teams match your filters or search.</td></tr>`
      : pageTeams
          .map((t) => {
            const isExp = appState.expandedTeams.has(t.registrationId);
            const isCat1 = t.arena === cat1.name;
            const statusCls =
              t.paymentStatus === 'Verified'
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                : t.paymentStatus === 'Mismatch'
                  ? 'bg-rose-500/12 border-rose-500/35 text-rose-300'
                  : 'bg-amber-500/12 border-amber-500/35 text-amber-300';
            const compCls =
              t.teamComposition === 'All Girls'
                ? 'bg-violet-500/12 border-violet-400/30 text-violet-200'
                : t.teamComposition === 'All Boys'
                  ? 'bg-cyan-500/10 border-cyan-400/30 text-cyan-200'
                  : 'bg-teal-500/12 border-teal-400/30 text-teal-200';

            const leadName = t.members.find((m) => m.isTeamLead)?.name || t.members[0]?.name || '—';

            const membersHtml = t.members
              .map((m) => {
                const accommBadge =
                  m.accom === 'Boys Hostel'
                    ? 'bg-cyan-500/12 text-cyan-200 border-cyan-400/30'
                    : m.accom === 'Girls Hostel'
                      ? 'bg-violet-500/12 text-violet-200 border-violet-400/30'
                      : 'bg-slate-700/35 text-slate-300 border-slate-600/45';
                const foodBadge =
                  m.food === 'Veg'
                    ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                    : 'text-orange-300 bg-orange-500/10 border-orange-500/25';

                return `
                  <tr class="hover:bg-slate-800/35">
                    <td class="px-3 py-1.5 whitespace-nowrap">
                      <span class="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded ${m.isTeamLead ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-200' : 'bg-slate-800 text-slate-300 border border-slate-700'}">${escapeHtml(m.role)}</span>
                    </td>
                    <td class="px-3 py-1.5 font-medium text-slate-100 whitespace-nowrap">${escapeHtml(m.name)}</td>
                    <td class="px-3 py-1.5 text-slate-300 whitespace-nowrap">${escapeHtml(m.gender)}</td>
                    <td class="px-3 py-1.5 whitespace-nowrap"><span class="font-mono font-semibold text-[10.5px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200">${escapeHtml(m.tshirtSize)}</span></td>
                    <td class="px-3 py-1.5 whitespace-nowrap"><span class="text-[10.5px] px-1.5 py-0.5 rounded border ${foodBadge}">${escapeHtml(m.food)}</span></td>
                    <td class="px-3 py-1.5 whitespace-nowrap">
                      <span class="text-[10.5px] px-1.5 py-0.5 rounded border ${accommBadge}">${escapeHtml(m.accom)}</span>
                      <span class="font-mono text-[10px] text-slate-500 ml-1">${m.accomFee > 0 ? formatINR(m.accomFee) : '₹0'}</span>
                    </td>
                  </tr>
                `;
              })
              .join('');

            return `
              <tr data-team-row="${escapeHtml(t.registrationId)}" class="cursor-pointer transition-colors ${isExp ? 'bg-cyan-950/20 hover:bg-cyan-950/30' : 'hover:bg-slate-800/45'}">
                <td class="px-3 py-2 whitespace-nowrap">
                  <div class="flex items-center gap-2">
                    <button type="button" data-toggle-team="${escapeHtml(t.registrationId)}" aria-expanded="${isExp}" class="w-5 h-5 rounded bg-slate-800/90 border border-slate-700 flex items-center justify-center text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer shrink-0">
                      <svg class="w-3 h-3 transition-transform duration-150 ${isExp ? 'rotate-90 text-cyan-300' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                    </button>
                    <span class="font-mono text-xs font-semibold text-cyan-200">${escapeHtml(t.registrationId)}</span>
                  </div>
                </td>
                <td class="px-3 py-2 min-w-[165px]">
                  <div class="font-semibold text-slate-100 leading-tight">${escapeHtml(t.teamName)}</div>
                  <div class="text-[10.5px] text-slate-500 truncate max-w-[190px]">Lead: ${escapeHtml(leadName)}</div>
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-medium border ${isCat1 ? 'bg-cyan-500/10 border-cyan-400/30 text-cyan-200' : 'bg-amber-500/10 border-amber-400/30 text-amber-200'}">
                    <span class="w-1.5 h-1.5 rounded-full ${isCat1 ? 'bg-cyan-400' : 'bg-amber-400'}"></span>${escapeHtml(t.arena)}
                  </span>
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  <span class="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-mono border ${compCls}">${t.squadCount}m · ${escapeHtml(t.teamComposition)}</span>
                </td>
                <td class="px-3 py-2 max-w-[250px]">
                  <div class="text-xs text-slate-200 truncate" title="${escapeHtml(t.college)}">${escapeHtml(t.college)}</div>
                  <div class="text-[10.5px] text-slate-500 truncate">${escapeHtml(t.city)}, ${escapeHtml(t.state)}</div>
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  <div class="font-mono text-xs font-semibold text-slate-100 tabular-nums">${formatINR(t.totalPayable)}</div>
                  <div class="text-[10px] font-mono text-slate-500">Reg ${formatINR(t.regFeeTotal)} + Stay ${formatINR(t.accomFeeTotal)}</div>
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  <span class="inline-block px-2 py-0.5 rounded-full text-[10.5px] font-mono border ${statusCls}">${escapeHtml(t.paymentStatus)}</span>
                </td>
              </tr>
              ${
                isExp
                  ? `<tr class="bg-[#060c16]">
                      <td colspan="${columns.length}" class="p-0">
                        <div class="border-l-2 border-cyan-400/70 px-3.5 py-2.5 space-y-2">
                          <div class="rounded-lg border border-slate-800/90 bg-[#091120] overflow-x-auto">
                            <table class="w-full text-left border-collapse min-w-[560px]">
                              <thead class="bg-[#0b1528] border-b border-slate-800 text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
                                <tr>
                                  <th class="px-3 py-1.5">Role</th>
                                  <th class="px-3 py-1.5">Member Name</th>
                                  <th class="px-3 py-1.5">Gender</th>
                                  <th class="px-3 py-1.5">T-Shirt</th>
                                  <th class="px-3 py-1.5">Food</th>
                                  <th class="px-3 py-1.5">Accommodation &amp; Fee</th>
                                </tr>
                              </thead>
                              <tbody class="divide-y divide-slate-800/60 text-xs">${membersHtml}</tbody>
                            </table>
                          </div>
                          <!-- Non-sensitive Mentor Summary + Link to Sensitive Info -->
                          <div class="rounded-lg border border-slate-800/80 bg-[#091120]/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span class="font-mono text-[10px] uppercase tracking-wider text-amber-300 bg-amber-500/12 border border-amber-400/30 px-1.5 py-0.5 rounded">Mentor</span>
                              <span class="font-semibold text-slate-100">${escapeHtml(t.mentor?.name || 'Not Provided')}</span>
                              <span class="text-slate-400">${escapeHtml(t.mentor?.designation || '—')}</span>
                            </div>
                            <button type="button" data-jump-tab="sensitive" data-focus-team="${escapeHtml(t.registrationId)}" class="text-[11px] font-mono text-amber-300 hover:underline cursor-pointer">
                              Contacts, IDs &amp; proofs → Sensitive Info
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>`
                  : ''
              }
            `;
          })
          .join('');

  document.getElementById('tab-stage').innerHTML = `
    <div class="h-full min-h-0 flex flex-col gap-2.5 p-3 sm:p-4 overflow-hidden">
      <!-- Compact Toolbar -->
      <div class="shrink-0 mc-card rounded-xl px-3 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
          <div class="relative flex-1 min-w-[200px] max-w-sm">
            <svg class="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input id="teams-search-input" type="search" value="${escapeHtml(filterStore.getState().search)}" placeholder="Search ID, team, member, college, city..." class="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#080d17] border border-slate-700/80 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70" />
          </div>
          ${renderActivePillsStrip()}
        </div>

        <div class="flex items-center gap-1.5 flex-wrap shrink-0">
          <span class="text-[11px] font-mono text-cyan-200 bg-cyan-500/10 border border-cyan-400/25 px-2 py-1 rounded-md">${teams.length} teams · ${memberTotal} members</span>
          <button id="btn-toggle-expand-all" type="button" class="h-8 px-2.5 rounded-lg bg-[#080e1a] hover:bg-slate-800 border border-slate-700/80 text-slate-300 text-[11px] font-medium transition cursor-pointer">
            ${allExpanded ? 'Collapse Page' : 'Expand Page'}
          </button>
          <button id="btn-export-csv" type="button" class="h-8 px-2.5 rounded-lg bg-slate-800/85 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer">
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <!-- Scrollable Table Container -->
      <div class="flex-1 min-h-0 mc-card rounded-xl flex flex-col overflow-hidden">
        <div class="flex-1 min-h-0 inner-scroll">
          <table class="w-full text-left border-collapse min-w-[820px]">
            <thead class="sticky top-0 z-10 bg-[#090f1d] border-b border-slate-800 text-[10.5px] font-mono uppercase tracking-wider text-slate-400">
              <tr>
                ${columns
                  .map((col) => {
                    if (col.nosort) return `<th class="px-3 py-2.5 font-medium">${col.label}</th>`;
                    const isSorted = sortKey === col.key;
                    const arrow = isSorted ? (sortDir === 'asc' ? '▲' : '▼') : '↕';
                    const hint = isSorted ? `Click to sort (${sortDir === 'asc' ? 'asc' : 'desc'})` : `Click to sort by ${col.label}`;
                    return `<th class="px-3 py-2.5 font-medium whitespace-nowrap"><button type="button" data-sort-key="${col.key}" title="${hint}" class="inline-flex items-center gap-1 hover:text-cyan-300 transition cursor-pointer ${isSorted ? 'text-cyan-300' : 'text-slate-400'}">${col.label} <span class="text-[9.5px] ${isSorted ? 'opacity-100' : 'opacity-60'}">${arrow}</span></button></th>`;
                  })
                  .join('')}
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/65 text-xs">${rowsHtml}</tbody>
          </table>
        </div>

        <!-- Pagination Bar -->
        <div class="shrink-0 px-3.5 py-2 border-t border-slate-800/80 bg-[#080d17] flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>Showing ${teams.length === 0 ? 0 : startIdx + 1}–${Math.min(startIdx + appState.tablePageSize, teams.length)} of ${teams.length} teams</span>
          <div class="flex items-center gap-1.5">
            <button id="btn-page-prev" type="button" ${appState.tablePage <= 1 ? 'disabled' : ''} class="h-6 px-2.5 rounded border border-slate-700 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">Prev</button>
            <span class="px-2 text-slate-200">${appState.tablePage} / ${totalPages}</span>
            <button id="btn-page-next" type="button" ${appState.tablePage >= totalPages ? 'disabled' : ''} class="h-6 px-2.5 rounded border border-slate-700 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">Next</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// TAB 3: Finance (Spending Breakdown + Payment Verification List)
// ---------------------------------------------------------------------------
function renderFinanceTab(dimTeams) {
  const s = computeStats(dimTeams, appState.expenses);
  const payments = filterStore.applyPayments(appState.teams);
  const activeFilter = filterStore.getState().paymentFilter;
  const isProfit = s.netBalance >= 0;

  const barColors = { Venue: '#f43f5e', Food: '#fb923c', 'T-Shirts/Kits': '#22d3ee', Prizes: '#f59e0b', Misc: '#94a3b8' };
  const sortedCats = [...EVENT_CONFIG.expenseCategories].sort((a, b) => (s.expenseByCategory[b] || 0) - (s.expenseByCategory[a] || 0));

  document.getElementById('tab-stage').innerHTML = `
    <div class="h-full min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 sm:p-4 overflow-y-auto lg:overflow-hidden">
      <!-- Left: Spending Breakdown -->
      <div class="lg:col-span-4 min-h-0 flex flex-col gap-3">
        <div class="grid grid-cols-2 gap-2.5 shrink-0">
          <div class="mc-card mc-kpi-accent rounded-xl p-3" style="--accent:#22d3ee">
            <div class="text-[10px] font-mono uppercase text-slate-400">Expected Payable</div>
            <div class="text-lg font-bold font-mono text-cyan-200 mt-0.5 tabular-nums">${formatINR(s.totalPayable)}</div>
          </div>
          <div class="mc-card mc-kpi-accent rounded-xl p-3" style="--accent:#10b981">
            <div class="text-[10px] font-mono uppercase text-slate-400">Tx Collected</div>
            <div class="text-lg font-bold font-mono text-emerald-300 mt-0.5 tabular-nums">${formatINR(s.totalCollected)}</div>
          </div>
          <div class="mc-card mc-kpi-accent rounded-xl p-3" style="--accent:#f43f5e">
            <div class="text-[10px] font-mono uppercase text-slate-400">Total Spending</div>
            <div class="text-lg font-bold font-mono text-rose-200 mt-0.5 tabular-nums">${formatINR(s.totalSpending)}</div>
          </div>
          <div class="mc-card mc-kpi-accent rounded-xl p-3" style="--accent:${isProfit ? '#10b981' : '#f43f5e'}">
            <div class="text-[10px] font-mono uppercase text-slate-400">Net Balance</div>
            <div class="text-lg font-bold font-mono mt-0.5 tabular-nums ${isProfit ? 'text-emerald-300' : 'text-rose-300'}">${isProfit ? '+' : '-'}${formatINR(Math.abs(s.netBalance))}</div>
          </div>
        </div>

        <div class="mc-card rounded-xl p-3.5 shrink-0 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-100">Spending Breakdown</span>
            <span class="text-[10px] font-mono text-slate-400">${appState.expenses.length ? 'Connected' : 'No spending data'}</span>
          </div>
          ${appState.expenses.length === 0
            ? '<div class="py-3 text-xs text-slate-500">No spending sheet connected yet.</div>'
            : sortedCats
            .map((cat) => {
              const amt = s.expenseByCategory[cat] || 0;
              const pct = s.totalSpending > 0 ? (amt / s.totalSpending) * 100 : 0;
              return `
                <div class="space-y-1">
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="text-slate-200 flex items-center gap-1.5"><span class="w-2 h-2 rounded-sm" style="background:${barColors[cat]}"></span>${escapeHtml(cat)}</span>
                    <span class="font-mono text-slate-300">${formatINR(amt)} <span class="text-slate-500">(${pct.toFixed(0)}%)</span></span>
                  </div>
                  <div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full rounded-full" style="width:${pct}%;background:${barColors[cat]}"></div></div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="mc-card rounded-xl p-3 flex-1 min-h-[170px] flex flex-col">
          <div class="text-xs font-semibold text-slate-100 mb-1 shrink-0">Expense Head Chart</div>
          ${appState.expenses.length === 0
            ? '<div class="flex flex-1 items-center justify-center text-xs text-slate-500">No spending sheet connected yet.</div>'
            : '<div class="relative flex-1 min-h-0"><canvas id="fin-chart-exp"></canvas></div>'}
        </div>
      </div>

      <!-- Right: Clean Team Payment Status Summary (banking/UTR moved to Sensitive Info) -->
      <div class="lg:col-span-8 min-h-[360px] lg:min-h-0 mc-card rounded-xl flex flex-col overflow-hidden">
        <div class="shrink-0 p-3 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold text-slate-100">Team Payment Status</h2>
            <p class="text-[11px] text-slate-400">
              Non-sensitive payment summary ·
              <button type="button" data-jump-tab="sensitive" class="text-amber-300 hover:underline font-mono cursor-pointer">Bank, UTR &amp; proofs in Sensitive Info →</button>
            </p>
          </div>
          <div class="flex items-center gap-1 flex-wrap">
            ${[
              { k: 'All', label: `All (${s.totalTeams})` },
              { k: 'Verified', label: `Verified (${s.verifiedCount})` },
              { k: 'Mismatch', label: `Mismatch (${s.mismatchCount})` },
              { k: 'Pending', label: `Pending (${s.pendingCount})` },
            ]
              .map(
                (p) => `
              <button type="button" data-pay-filter="${p.k}" class="px-2.5 py-1 rounded-md text-[10.5px] font-mono transition cursor-pointer ${
                activeFilter === p.k ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40' : 'bg-[#080e1a] text-slate-400 border border-slate-800 hover:text-slate-200'
              }">${p.label}</button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="flex-1 min-h-0 inner-scroll">
          <table class="w-full text-left border-collapse min-w-[620px]">
            <thead class="sticky top-0 z-10 bg-[#090f1d] border-b border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-400">
              <tr>
                <th class="px-3 py-2">Team</th>
                <th class="px-3 py-2">Arena</th>
                <th class="px-3 py-2">Squad</th>
                <th class="px-3 py-2">Tx Date</th>
                <th class="px-3 py-2">Amount / Payable</th>
                <th class="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/60 text-xs">
              ${
                payments.length === 0
                  ? `<tr><td colspan="6" class="py-10 text-center text-slate-500">No teams match this payment filter.</td></tr>`
                  : payments
                      .map((t) => {
                        const cls =
                          t.paymentStatus === 'Verified'
                            ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                            : t.paymentStatus === 'Mismatch'
                              ? 'bg-rose-500/12 border-rose-500/35 text-rose-300'
                              : 'bg-amber-500/12 border-amber-500/35 text-amber-300';
                        return `
                          <tr class="hover:bg-slate-800/35">
                            <td class="px-3 py-2 whitespace-nowrap">
                              <div class="font-mono text-[11px] font-semibold text-cyan-200">${escapeHtml(t.registrationId)}</div>
                              <div class="text-[11px] text-slate-300 truncate max-w-[180px]">${escapeHtml(t.teamName)}</div>
                            </td>
                            <td class="px-3 py-2 text-slate-300 whitespace-nowrap">${escapeHtml(t.arena)}</td>
                            <td class="px-3 py-2 font-mono text-[11px] text-slate-300 whitespace-nowrap">${t.squadCount}m · ${escapeHtml(t.teamComposition)}</td>
                            <td class="px-3 py-2 font-mono text-[11px] text-slate-300 whitespace-nowrap">${escapeHtml(t.transactionDate || '—')}</td>
                            <td class="px-3 py-2 whitespace-nowrap">
                              <div class="font-mono text-xs font-semibold ${t.transactionAmount < t.totalPayable ? 'text-rose-300' : 'text-emerald-300'}">${formatINR(t.transactionAmount)}</div>
                              <div class="text-[10px] font-mono text-slate-500">of ${formatINR(t.totalPayable)}</div>
                            </td>
                            <td class="px-3 py-2 whitespace-nowrap"><span class="px-2 py-0.5 rounded-full text-[10px] font-mono border ${cls}">${escapeHtml(t.paymentStatus)}</span></td>
                          </tr>
                        `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  if (appState.expenses.length > 0) {
    charts.renderExpenseBreakdown('finExp', document.getElementById('fin-chart-exp'), s);
  }
}

// ---------------------------------------------------------------------------
// TAB 4: Logistics (T-Shirt Counts + Inline Size Chart + Hostel + Food)
// ---------------------------------------------------------------------------
function renderLogisticsTab(dimTeams) {
  const s = computeStats(dimTeams, appState.expenses);
  const pct = (n) => (s.totalParticipants > 0 ? ((n / s.totalParticipants) * 100).toFixed(1) : '0.0');
  const u = appState.sizeChartUnit;

  const sizeHeaders =
    u === 'both'
      ? `<tr><th class="px-2.5 py-2">Size</th><th class="px-2.5 py-2 text-cyan-300">Chest (in/cm)</th><th class="px-2.5 py-2 text-amber-300">Length (in/cm)</th><th class="px-2.5 py-2 text-violet-300">Shoulder (in/cm)</th></tr>`
      : `<tr><th class="px-2.5 py-2">Size</th><th class="px-2.5 py-2 text-cyan-300">Chest (${u})</th><th class="px-2.5 py-2 text-amber-300">Length (${u})</th><th class="px-2.5 py-2 text-violet-300">Shoulder (${u})</th></tr>`;

  const sizeRows = TSHIRT_SIZE_CHART.map((row) =>
    u === 'both'
      ? `<tr class="hover:bg-slate-800/40"><td class="px-2.5 py-2 font-bold text-slate-100">${row.size}</td><td class="px-2.5 py-2 text-slate-200">${row.chestIn}" <span class="text-slate-500">/ ${row.chestCm}</span></td><td class="px-2.5 py-2 text-slate-200">${row.lengthIn}" <span class="text-slate-500">/ ${row.lengthCm}</span></td><td class="px-2.5 py-2 text-slate-200">${row.shoulderIn.toFixed(1)}" <span class="text-slate-500">/ ${row.shoulderCm.toFixed(1)}</span></td></tr>`
      : `<tr class="hover:bg-slate-800/40"><td class="px-2.5 py-2 font-bold text-slate-100">${row.size}</td><td class="px-2.5 py-2 text-slate-200">${u === 'in' ? row.chestIn + '"' : row.chestCm + ' cm'}</td><td class="px-2.5 py-2 text-slate-200">${u === 'in' ? row.lengthIn + '"' : row.lengthCm + ' cm'}</td><td class="px-2.5 py-2 text-slate-200">${(u === 'in' ? row.shoulderIn : row.shoulderCm).toFixed(1)}${u === 'in' ? '"' : ' cm'}</td></tr>`
  ).join('');

  document.getElementById('tab-stage').innerHTML = `
    <div class="h-full min-h-0 flex flex-col gap-3 p-3 sm:p-4 overflow-y-auto lg:overflow-hidden">
      <!-- Top Row: T-Shirt Counts + Inline Size Measurement Chart -->
      <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
        <!-- T-Shirt Counts & Bar Chart -->
        <div class="lg:col-span-7 mc-card rounded-xl p-3.5 flex flex-col gap-2.5 min-h-[250px] lg:min-h-0">
          <div class="flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 class="text-sm font-semibold text-slate-100">T-Shirt Size Counts (XS – XL)</h2>
              <p class="text-[11px] text-slate-400">Live count of ${s.totalParticipants} filtered participants</p>
            </div>
            <div class="flex items-center gap-1.5">
              ${EVENT_CONFIG.tshirtSizes
                .map(
                  (sz) => `
                <div class="px-2 py-1 rounded-md bg-[#080e1a] border border-slate-800 text-center min-w-[44px]">
                  <div class="text-[9.5px] font-mono text-slate-400">${sz}</div>
                  <div class="text-xs font-bold font-mono text-cyan-200">${s.tshirtCounts[sz] || 0}</div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
          <div class="relative flex-1 min-h-0"><canvas id="log-chart-tshirt"></canvas></div>
        </div>

        <!-- Inline Size Measurement Chart -->
        <div class="lg:col-span-5 mc-card rounded-xl p-3.5 flex flex-col gap-2.5 min-h-[250px] lg:min-h-0">
          <div class="flex items-center justify-between gap-2 shrink-0">
            <h2 class="text-sm font-semibold text-slate-100">Size Measurement Chart</h2>
            <div class="inline-flex rounded-md bg-[#060b14] border border-slate-800 p-0.5">
              ${['both', 'in', 'cm']
                .map(
                  (unit) => `
                <button type="button" data-unit="${unit}" class="px-2 py-0.5 rounded text-[10px] font-mono uppercase transition cursor-pointer ${
                  u === unit ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35' : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }">${unit}</button>
              `
                )
                .join('')}
            </div>
          </div>
          <div class="flex-1 min-h-0 inner-scroll rounded-lg border border-slate-800/90 bg-[#080e1a]">
            <table class="w-full text-left border-collapse font-mono text-[11px]">
              <thead class="bg-[#0b1322] border-b border-slate-800 text-[9.5px] uppercase text-slate-400 sticky top-0">${sizeHeaders}</thead>
              <tbody class="divide-y divide-slate-800/60">${sizeRows}</tbody>
            </table>
          </div>
          <div class="shrink-0 flex items-center gap-3 text-[10.5px] text-slate-400 bg-[#080e1a] border border-slate-800/80 rounded-lg px-3 py-1.5">
            <svg class="w-10 h-9 shrink-0 text-slate-500" viewBox="0 0 140 120" fill="none">
              <path d="M46 16 L20 26 L8 50 L28 58 L36 44 L36 106 L104 106 L104 44 L112 58 L132 50 L120 26 L94 16 C90 25 79 29 70 29 C61 29 50 25 46 16 Z" stroke="currentColor" stroke-width="4" fill="rgba(34,211,238,0.08)"/>
              <line x1="38" y1="54" x2="102" y2="54" stroke="#22d3ee" stroke-width="4"/>
              <line x1="88" y1="24" x2="88" y2="104" stroke="#f59e0b" stroke-width="4"/>
              <line x1="46" y1="12" x2="94" y2="12" stroke="#a78bfa" stroke-width="4"/>
            </svg>
            <div class="leading-snug">
              <span class="text-cyan-300 font-mono">Chest</span> · <span class="text-amber-300 font-mono">Length</span> · <span class="text-violet-300 font-mono">Shoulder</span> — Unisex regular fit (±0.5 in tolerance)
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Row: Hostel Accommodations + Food Preferences -->
      <div class="shrink-0 lg:h-[42%] min-h-[215px] grid grid-cols-1 md:grid-cols-2 gap-3">
        <!-- Hostel Accommodations -->
        <div class="mc-card rounded-xl p-3.5 flex flex-col gap-2 min-h-[200px] lg:min-h-0">
          <div class="flex items-center justify-between shrink-0">
            <h3 class="text-sm font-semibold text-slate-100">Hostel Accommodations</h3>
            <span class="text-[10.5px] font-mono text-violet-300">${s.hostelCount} beds @ ₹250</span>
          </div>
          <div class="flex-1 min-h-0 flex items-center gap-4">
            <div class="relative h-full max-h-[160px] aspect-square shrink-0"><canvas id="log-chart-accomm"></canvas></div>
            <div class="flex-1 space-y-2.5 text-xs min-w-0">
              <div class="flex items-center justify-between gap-2"><span class="text-cyan-200 flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-cyan-400"></span>Boys Hostel</span><span class="font-mono text-slate-100">${s.boys} <span class="text-slate-500">(${pct(s.boys)}%)</span></span></div>
              <div class="flex items-center justify-between gap-2"><span class="text-violet-200 flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-violet-400"></span>Girls Hostel</span><span class="font-mono text-slate-100">${s.girls} <span class="text-slate-500">(${pct(s.girls)}%)</span></span></div>
              <div class="flex items-center justify-between gap-2"><span class="text-slate-300 flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-slate-500"></span>Day Scholars</span><span class="font-mono text-slate-100">${s.dayScholars} <span class="text-slate-500">(${pct(s.dayScholars)}%)</span></span></div>
              <div class="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono">
                <span class="text-slate-400">Hostel Revenue</span>
                <span class="text-violet-300 font-semibold">${formatINR(s.accommRevenue)}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Food Preferences -->
        <div class="mc-card rounded-xl p-3.5 flex flex-col gap-2 min-h-[200px] lg:min-h-0">
          <div class="flex items-center justify-between shrink-0">
            <h3 class="text-sm font-semibold text-slate-100">Food Preferences</h3>
            <span class="text-[10.5px] font-mono text-emerald-300">${s.totalParticipants} total meals</span>
          </div>
          <div class="flex-1 min-h-0 flex items-center gap-4">
            <div class="relative h-full max-h-[160px] aspect-square shrink-0"><canvas id="log-chart-food"></canvas></div>
            <div class="flex-1 space-y-3 text-xs min-w-0">
              <div class="space-y-1">
                <div class="flex items-center justify-between"><span class="text-emerald-200 flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-400"></span>Vegetarian</span><span class="font-mono text-emerald-300">${s.veg} <span class="text-slate-500">(${pct(s.veg)}%)</span></span></div>
                <div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full bg-emerald-400" style="width:${pct(s.veg)}%"></div></div>
              </div>
              <div class="space-y-1">
                <div class="flex items-center justify-between"><span class="text-orange-200 flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-orange-400"></span>Non-Vegetarian</span><span class="font-mono text-orange-300">${s.nonVeg} <span class="text-slate-500">(${pct(s.nonVeg)}%)</span></span></div>
                <div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full bg-orange-400" style="width:${pct(s.nonVeg)}%"></div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  charts.renderTshirts('logTee', document.getElementById('log-chart-tshirt'), s.tshirtCounts);
  charts.renderAccommodations('logAcc', document.getElementById('log-chart-accomm'), s, false);
  charts.renderFood('logFood', document.getElementById('log-chart-food'), s, false);
}

// ---------------------------------------------------------------------------
// TAB 5: Sensitive Info (100% raw columns + masked by default)
// ---------------------------------------------------------------------------
function renderMaskedOrValue(value, header, isRevealed) {
  const str = String(value ?? '').trim();
  if (!str) return `<span class="text-slate-500">—</span>`;

  const sensitive = isSensitiveHeader(header);
  const url = safeUrl(str);

  if (sensitive && !isRevealed) {
    return `<span class="font-mono text-[11px] text-slate-400 select-none">${escapeHtml(maskGenericValue(str, header))}</span>`;
  }

  if (url) {
    return externalLinkBadge(url, 'Open Link', 'cyan');
  }

  if (sensitive && (String(header).toLowerCase().includes('aadhaar') || String(header).toLowerCase().includes('aadhar'))) {
    return `<span class="font-mono text-[11px] text-amber-300">${escapeHtml(formatAadhaar(str))}</span>`;
  }

  return `<span class="${sensitive ? 'font-mono text-[11px] text-amber-200' : 'text-slate-200'}">${escapeHtml(str)}</span>`;
}

function getFilteredSensitiveTeams() {
  const dimTeams = filterStore.applyDimensions(appState.teams);
  const q = appState.sensitiveSearch.trim().toLowerCase();
  if (!q) return dimTeams;

  return dimTeams.filter((t) => {
    const idHit =
      (t.registrationId || '').toLowerCase().includes(q) ||
      (t.teamName || '').toLowerCase().includes(q) ||
      (t.college || '').toLowerCase().includes(q) ||
      (t.city || '').toLowerCase().includes(q) ||
      (t.state || '').toLowerCase().includes(q) ||
      (t.arena || '').toLowerCase().includes(q);
    if (idHit) return true;
    return (t.members || []).some((m) => (m.name || '').toLowerCase().includes(q));
  });
}

function getSensitiveFieldCount() {
  if (appState.rawHeaders.length > 0) return appState.rawHeaders.length;
  const firstRaw = appState.teams[0]?.raw;
  return firstRaw ? Object.keys(firstRaw).length : 0;
}

function renderSensitiveTab() {
  const filtered = getFilteredSensitiveTeams();
  const totalPages = Math.max(1, Math.ceil(filtered.length / appState.tablePageSize));
  if (appState.sensitivePage > totalPages) appState.sensitivePage = totalPages;
  const startIdx = (appState.sensitivePage - 1) * appState.tablePageSize;
  const pageTeams = filtered.slice(startIdx, startIdx + appState.tablePageSize);

  // Derive 100% column list preserving sheet order
  let allHeaders = appState.rawHeaders;
  if (!allHeaders || allHeaders.length === 0) {
    const set = new Set();
    allHeaders = [];
    for (const t of appState.teams) {
      for (const k of Object.keys(t.raw || {})) {
        if (!set.has(k)) {
          set.add(k);
          allHeaders.push(k);
        }
      }
    }
  }

  const colCount = allHeaders.length;
  const globalShown = appState.revealSensitive;

  // Keys already displayed cleanly in the Structured cards (to auto-list any extras underneath!)
  const coreStructuredKeys = new Set([
    'registration id', 'submitted at', 'arena', 'team name', 'college', 'city', 'state',
    'contact email', 'squad count', 'reg fee total', 'accom count', 'accom fee total',
    'total payable', 'account holder name', 'bank name', 'transaction date',
    'transaction amount', 'utr / reference', 'payment proof url', 'team drive folder url',
    'mentor name', 'mentor phone', 'mentor email', 'mentor college id image url', 'mentor designation',
  ]);
  for (const p of ['lead', 'm2', 'm3', 'm4']) {
    for (const suf of ['name', 'phone', 'aadhaar', 'aadhar', 'food', 'accom', 'gender', 'tshirt size', 't-shirt', 't-shirt size', 'photo url', 'cutout url']) {
      coreStructuredKeys.add(`${p} ${suf}`);
    }
  }

  let bodyContent = '';
  if (pageTeams.length === 0) {
    bodyContent = `<div class="py-12 text-center text-slate-400 text-sm">No teams match your search or filters.</div>`;
  } else if (appState.sensitiveView === 'all-columns') {
    bodyContent = `
      <table class="w-full text-left border-collapse whitespace-nowrap">
        <thead class="sticky top-0 z-20 bg-[#090f1d] border-b border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-400">
          <tr>
            <th class="sticky left-0 z-30 bg-[#090f1d] px-3 py-2.5 border-r border-slate-800">Reveal</th>
            ${allHeaders
              .map((h) => {
                const sens = isSensitiveHeader(h);
                return `<th class="px-3 py-2.5 ${sens ? 'text-amber-300' : 'text-slate-400'}">${escapeHtml(h)}${sens ? ' <span title="Sensitive field">•</span>' : ''}</th>`;
              })
              .join('')}
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-800/60 text-xs">
          ${pageTeams
            .map((t) => {
              const rowRevealed = globalShown || appState.revealedSensitiveTeams.has(t.registrationId);
              return `
                <tr class="hover:bg-slate-800/35">
                  <td class="sticky left-0 z-10 bg-[#0b1322] px-3 py-2 border-r border-slate-800">
                    <button
                      type="button"
                      data-toggle-sensitive-team="${escapeHtml(t.registrationId)}"
                      title="${rowRevealed ? 'Hide values for this team' : 'Show values for this team'}"
                      class="px-2 py-0.5 rounded border text-[10px] font-mono transition cursor-pointer ${rowRevealed ? 'bg-amber-500/20 border-amber-400/45 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-cyan-400/40'}"
                    >${rowRevealed ? 'Hide' : 'Show'}</button>
                  </td>
                  ${allHeaders
                    .map((h) => `<td class="px-3 py-2 max-w-[260px] truncate" title="${rowRevealed || !isSensitiveHeader(h) ? escapeHtml(t.raw?.[h] ?? '') : 'Masked — click Show'}">${renderMaskedOrValue(t.raw?.[h] ?? '', h, rowRevealed)}</td>`)
                    .join('')}
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  } else {
    // Structured view grouped by team: Banking/UTR + Members Contacts/IDs + Mentor + Extra raw columns
    bodyContent = `
      <div class="p-3 space-y-3">
        ${pageTeams
          .map((t) => {
            const rowRevealed = globalShown || appState.revealedSensitiveTeams.has(t.registrationId);
            const extraEntries = Object.entries(t.raw || {}).filter(
              ([k, v]) => !coreStructuredKeys.has(k.trim().toLowerCase()) && String(v ?? '').trim() !== ''
            );

            return `
              <div class="rounded-xl border border-slate-800/90 bg-[#080f1d]/80 overflow-hidden">
                <!-- Team Card Header -->
                <div class="px-3.5 py-2.5 border-b border-slate-800/80 bg-[#0b1426] flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2 min-w-0">
                    <span class="font-mono text-xs font-semibold text-cyan-200">${escapeHtml(t.registrationId)}</span>
                    <span class="font-semibold text-sm text-slate-100 truncate">${escapeHtml(t.teamName)}</span>
                    <span class="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">${escapeHtml(t.arena)}</span>
                    <span class="text-[11px] text-slate-400 truncate">${escapeHtml(t.college)} · ${escapeHtml(t.city)}, ${escapeHtml(t.state)}</span>
                  </div>
                  <button
                    type="button"
                    data-toggle-sensitive-team="${escapeHtml(t.registrationId)}"
                    class="h-7 px-2.5 rounded-md border text-[11px] font-mono inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                      rowRevealed
                        ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                        : 'bg-[#080d17] border-slate-700 text-slate-300 hover:border-cyan-400/50'
                    }"
                  >
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      ${
                        rowRevealed
                          ? `<path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`
                          : `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`
                      }
                    </svg>
                    <span>${rowRevealed ? 'Hide Row' : 'Show Row'}</span>
                  </button>
                </div>

                <!-- Grid: Banking & Payment + Mentor -->
                <div class="p-3 grid grid-cols-1 xl:grid-cols-12 gap-3 text-xs">
                  <!-- Banking / Transaction -->
                  <div class="xl:col-span-7 rounded-lg border border-slate-800/80 bg-[#091120] p-2.5 space-y-2">
                    <div class="text-[10px] font-mono uppercase tracking-wider text-amber-300">Banking &amp; Payment Verification</div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                      <div><div class="text-[10px] text-slate-500">Account Holder</div><div>${renderMaskedOrValue(t.accountHolderName, 'Account Holder Name', rowRevealed)}</div></div>
                      <div><div class="text-[10px] text-slate-500">Bank Name</div><div>${renderMaskedOrValue(t.bankName, 'Bank Name', rowRevealed)}</div></div>
                      <div><div class="text-[10px] text-slate-500">UTR / Reference</div><div>${renderMaskedOrValue(t.utrReference, 'UTR / Reference', rowRevealed)}</div></div>
                      <div><div class="text-[10px] text-slate-500">Tx Amount / Date</div><div class="font-mono text-[11px] text-slate-200">${formatINR(t.transactionAmount)} <span class="text-slate-500">${t.transactionDate ? `· ${escapeHtml(t.transactionDate)}` : ''}</span></div></div>
                      <div><div class="text-[10px] text-slate-500">Contact Email</div><div>${renderMaskedOrValue(t.contactEmail, 'Contact Email', rowRevealed)}</div></div>
                      <div><div class="text-[10px] text-slate-500">Proof &amp; Drive</div><div class="flex items-center gap-1.5 flex-wrap mt-0.5">${renderMaskedOrValue(t.paymentProofUrl, 'Payment Proof URL', rowRevealed)}${t.teamDriveFolderUrl ? ` ${renderMaskedOrValue(t.teamDriveFolderUrl, 'Team Drive Folder URL', rowRevealed)}` : ''}</div></div>
                    </div>
                  </div>

                  <!-- Mentor -->
                  <div class="xl:col-span-5 rounded-lg border border-slate-800/80 bg-[#091120] p-2.5 space-y-2">
                    <div class="text-[10px] font-mono uppercase tracking-wider text-violet-300">Mentor Details &amp; ID Proof</div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                      <div><div class="text-[10px] text-slate-500">Name &amp; Role</div><div class="text-slate-100 font-medium">${escapeHtml(t.mentor?.name || '—')} <span class="text-slate-500 font-normal text-[11px]">${t.mentor?.designation ? `(${escapeHtml(t.mentor.designation)})` : ''}</span></div></div>
                      <div><div class="text-[10px] text-slate-500">Mentor Phone</div><div>${renderMaskedOrValue(t.mentor?.phone, 'Mentor Phone', rowRevealed)}</div></div>
                      <div><div class="text-[10px] text-slate-500">Mentor Email</div><div>${renderMaskedOrValue(t.mentor?.email, 'Mentor Email', rowRevealed)}</div></div>
                      <div><div class="text-[10px] text-slate-500">College ID Image</div><div>${renderMaskedOrValue(t.mentor?.collegeIdImageUrl, 'Mentor College ID Image URL', rowRevealed)}</div></div>
                    </div>
                  </div>

                  <!-- Member Contacts, Aadhaar & Media -->
                  <div class="xl:col-span-12 rounded-lg border border-slate-800/80 bg-[#091120] overflow-x-auto">
                    <table class="w-full text-left border-collapse min-w-[660px] text-xs">
                      <thead class="bg-[#0c1629] border-b border-slate-800 text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
                        <tr>
                          <th class="px-2.5 py-1.5">Role</th>
                          <th class="px-2.5 py-1.5">Member Name</th>
                          <th class="px-2.5 py-1.5">Phone</th>
                          <th class="px-2.5 py-1.5">Aadhaar / ID</th>
                          <th class="px-2.5 py-1.5">Photo URL</th>
                          <th class="px-2.5 py-1.5">Cutout URL</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-800/60">
                        ${t.members
                          .map(
                            (m) => `
                          <tr class="hover:bg-slate-800/30">
                            <td class="px-2.5 py-1.5"><span class="font-mono text-[10px] px-1.5 py-0.5 rounded ${m.isTeamLead ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-200' : 'bg-slate-800 text-slate-300 border border-slate-700'}">${escapeHtml(m.role)}</span></td>
                            <td class="px-2.5 py-1.5 font-medium text-slate-100 whitespace-nowrap">${escapeHtml(m.name)}</td>
                            <td class="px-2.5 py-1.5 whitespace-nowrap">${renderMaskedOrValue(m.phone, `${m.role} Phone`, rowRevealed)}</td>
                            <td class="px-2.5 py-1.5 whitespace-nowrap">${renderMaskedOrValue(m.aadhaar, `${m.role} Aadhaar`, rowRevealed)}</td>
                            <td class="px-2.5 py-1.5 whitespace-nowrap">${renderMaskedOrValue(m.photoUrl, `${m.role} Photo URL`, rowRevealed)}</td>
                            <td class="px-2.5 py-1.5 whitespace-nowrap">${renderMaskedOrValue(m.cutoutUrl, `${m.role} Cutout URL`, rowRevealed)}</td>
                          </tr>
                        `
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>

                  ${
                    extraEntries.length > 0
                      ? `<div class="xl:col-span-12 rounded-lg border border-slate-800/80 bg-[#091120] p-2.5">
                          <div class="text-[10px] font-mono uppercase tracking-wider text-cyan-300 mb-2">Additional Sheet Columns (${extraEntries.length})</div>
                          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-2">
                            ${extraEntries
                              .map(
                                ([k, v]) => `
                              <div class="min-w-0">
                                <div class="text-[10px] font-mono text-slate-500 truncate" title="${escapeHtml(k)}">${escapeHtml(k)}</div>
                                <div class="truncate">${renderMaskedOrValue(v, k, rowRevealed)}</div>
                              </div>
                            `
                              )
                              .join('')}
                          </div>
                        </div>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  document.getElementById('tab-stage').innerHTML = `
    <div class="h-full min-h-0 flex flex-col gap-2.5 p-3 sm:p-4 overflow-hidden">
      <!-- Subtle Privacy Notice -->
      <div class="shrink-0 rounded-lg border px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/35 dark:border-amber-500/35 dark:text-amber-200">
        <div class="flex items-center gap-2">
          <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
          <span><strong>Restricted Tab:</strong> Sensitive fields default to masked (<span class="font-mono">••••1234</span>) for safe presenting &amp; screen-sharing.</span>
        </div>
        <span class="font-mono text-[10px] opacity-80">${colCount} total sheet columns preserved</span>
      </div>

      <!-- Toolbar -->
      <div class="shrink-0 mc-card rounded-xl px-3 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
          <div class="relative flex-1 min-w-[200px] max-w-sm">
            <svg class="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input id="sensitive-search-input" type="search" value="${escapeHtml(appState.sensitiveSearch)}" placeholder="Search by Team Name, Reg ID, member..." class="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#080d17] border border-slate-700/80 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70" />
          </div>
          ${renderActivePillsStrip()}
        </div>

        <div class="flex items-center gap-1.5 flex-wrap shrink-0">
          <!-- Sub-view toggle -->
          <div class="inline-flex rounded-lg bg-[#060b14] border border-slate-800 p-0.5">
            <button type="button" data-sensitive-view="structured" class="px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${appState.sensitiveView === 'structured' ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35' : 'text-slate-400 hover:text-slate-200 border border-transparent'}">Structured</button>
            <button type="button" data-sensitive-view="all-columns" class="px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${appState.sensitiveView === 'all-columns' ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35' : 'text-slate-400 hover:text-slate-200 border border-transparent'}">All Columns (${colCount})</button>
          </div>

          <!-- Master Masking Toggle -->
          <button
            id="btn-toggle-sensitive"
            type="button"
            data-action="toggle-sensitive-all"
            class="h-8 px-3 rounded-lg border text-[11px] font-mono font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
              globalShown
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-[#080e1a] border-slate-700 text-slate-200 hover:border-amber-400/50'
            }"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              ${
                globalShown
                  ? `<path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`
                  : `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`
              }
            </svg>
            <span>${globalShown ? 'Hide Sensitive Values' : 'Show Sensitive Values'}</span>
          </button>
        </div>
      </div>

      <!-- Scrollable Records Area -->
      <div class="flex-1 min-h-0 mc-card rounded-xl flex flex-col overflow-hidden">
        <div class="flex-1 min-h-0 inner-scroll">${bodyContent}</div>

        <!-- Pagination -->
        <div class="shrink-0 px-3.5 py-2 border-t border-slate-800/80 bg-[#080d17] flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>Showing ${filtered.length === 0 ? 0 : startIdx + 1}–${Math.min(startIdx + appState.tablePageSize, filtered.length)} of ${filtered.length} teams · ${getSensitiveFieldCount()} columns</span>
          <div class="flex items-center gap-1.5">
            <button id="btn-sens-prev" type="button" ${appState.sensitivePage <= 1 ? 'disabled' : ''} class="h-6 px-2.5 rounded border border-slate-700 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">Prev</button>
            <span class="px-2 text-slate-200">${appState.sensitivePage} / ${totalPages}</span>
            <button id="btn-sens-next" type="button" ${appState.sensitivePage >= totalPages ? 'disabled' : ''} class="h-6 px-2.5 rounded border border-slate-700 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">Next</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Active Render Coordinator
// ---------------------------------------------------------------------------
function renderActiveTab() {
  if (appState.authStatus !== 'authenticated') return;
  charts.destroyAll();
  renderHeaderState();
  renderFiltersPopover();

  const dimTeams = filterStore.applyDimensions(appState.teams);
  if (appState.activeTab === 'overview') renderOverviewTab(dimTeams);
  else if (appState.activeTab === 'teams') renderTeamsTab();
  else if (appState.activeTab === 'finance') renderFinanceTab(dimTeams);
  else if (appState.activeTab === 'logistics') renderLogisticsTab(dimTeams);
  else if (appState.activeTab === 'sensitive') renderSensitiveTab();
}

function resetDashboardState() {
  charts.destroyAll();
  appState.authStatus = 'unauthenticated';
  appState.userEmail = '';
  appState.teams = [];
  appState.rawHeaders = [];
  appState.expenses = [];
  appState.source = {
    type: 'none',
    label: 'No data connected',
    detail: 'Waiting for authenticated sheet sync.',
  };
  appState.activeTab = 'overview';
  appState.filtersPopoverOpen = false;
  appState.profilePopoverOpen = false;
  appState.expandedTeams.clear();
  appState.revealedSensitiveTeams.clear();
  appState.revealSensitive = false;
  appState.sensitiveView = 'structured';
  appState.sensitiveSearch = '';
  appState.sensitivePage = 1;
  appState.tablePage = 1;
  appState.filterDimQueries = { state: '', city: '', college: '', arena: '' };
  filterStore.setPaymentFilter('All');
  filterStore.clearAll();
  localStorage.removeItem('aira_sheet_url');
}

function applyDataset(dataset) {
  appState.teams = dataset.teams;
  appState.rawHeaders = dataset.rawHeaders || [];
  appState.expenses = dataset.expenses;
  appState.source = dataset.source;
  appState.tablePage = 1;
  appState.sensitivePage = 1;
  appState.expandedTeams.clear();
  appState.revealedSensitiveTeams.clear();
  appState.revealSensitive = false;
  filterStore.syncWithDataset(appState.teams);
  renderActiveTab();
}

function setLoadingState(loading) {
  appState.isLoadingData = loading;
}

// ---------------------------------------------------------------------------
// Authenticated API Flow
// ---------------------------------------------------------------------------
async function fetchDashboardData({ initial = false, notify = false } = {}) {
  if (!initial) setLoadingState(true);
  try {
    const res = await fetch('/api/data', {
      method: 'GET',
      credentials: 'include',
    });

    if (res.status === 401) {
      resetDashboardState();
      appState.authStatus = 'unauthenticated';
      if (!initial) {
        appState.loginError = 'Your session expired. Please sign in again.';
      }
      renderLoginScreen();
      return false;
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(payload.error || `Failed to load data (HTTP ${res.status}).`);
    }

    const dataset = loadFromApiValues(payload.values || []);
    appState.userEmail = String(payload.email || appState.userEmail || '').trim();
    const wasAuthenticated = appState.authStatus === 'authenticated';
    appState.authStatus = 'authenticated';
    appState.loginError = '';

    if (!wasAuthenticated) {
      renderShell();
    }
    applyDataset(dataset);
    if (notify) {
      showToast(`Refreshed Live Sheet (${dataset.teams.length} teams).`, 'success');
    }
    return true;
  } catch (err) {
    if (initial) {
      resetDashboardState();
      appState.authStatus = 'unauthenticated';
      appState.loginError = err.message || 'Unable to verify session. Please sign in.';
      renderLoginScreen();
    } else {
      showToast(err.message || 'Failed to load data from server.', 'error');
    }
    return false;
  } finally {
    if (!initial) setLoadingState(false);
  }
}

async function handleLoginSubmit(form) {
  const email = String(form.querySelector('#login-email')?.value || '').trim();
  const code = String(form.querySelector('#login-code')?.value || '').replace(/\s+/g, '');

  appState.loginEmail = email;

  if (!email || !/^\d{6}$/.test(code)) {
    appState.loginError = 'Enter a valid email and 6-digit Google Authenticator code.';
    renderLoginScreen();
    return;
  }

  appState.isSigningIn = true;
  appState.loginError = '';
  renderLoginScreen();

  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      appState.isSigningIn = false;
      appState.loginError = data.error || 'Authentication failed. Please check your email and code.';
      renderLoginScreen();
      return;
    }

    appState.isSigningIn = false;
    appState.userEmail = String(data.email || email).trim();
    appState.loginError = '';
    renderCheckingScreen();
    const ok = await fetchDashboardData({ initial: true });
    if (ok) {
      showToast(`Signed in as ${appState.userEmail}.`, 'success');
    }
  } catch (err) {
    appState.isSigningIn = false;
    appState.loginError = err.message || 'Network error while signing in.';
    renderLoginScreen();
  }
}

async function handleLogout() {
  if (appState.isLoggingOut) return;
  appState.isLoggingOut = true;
  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.disabled = true;

  try {
    await fetch('/api/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Still clear client state even if network request fails
  } finally {
    appState.isLoggingOut = false;
    resetDashboardState();
    appState.authStatus = 'unauthenticated';
    appState.loginError = '';
    renderLoginScreen();
    showToast('Signed out.', 'info');
  }
}

// ---------------------------------------------------------------------------
// Events (Delegated once on document so auth/dashboard swaps never double-bind)
// ---------------------------------------------------------------------------
function wireEvents() {
  // Login form submission
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'login-form') {
      e.preventDefault();
      void handleLoginSubmit(e.target);
    }
  });

  // Delegated click handler
  document.addEventListener('click', (e) => {
    const t = e.target;

    // Theme toggle (works on both login screen and dashboard)
    if (t.closest('[data-action="toggle-theme"]')) {
      setTheme(appState.theme === 'dark' ? 'light' : 'dark');
      return;
    }

    // Log out button
    if (t.closest('[data-action="logout"]')) {
      void handleLogout();
      return;
    }

    // Profile icon popover toggle (tap/click support alongside hover/focus)
    if (t.closest('[data-action="toggle-profile"]')) {
      appState.profilePopoverOpen = !appState.profilePopoverOpen;
      if (appState.profilePopoverOpen) {
        appState.filtersPopoverOpen = false;
      }
      renderHeaderState();
      renderFiltersPopover();
      return;
    }

    // Filters popover toggle
    if (t.closest('[data-action="toggle-filters"]')) {
      appState.filtersPopoverOpen = !appState.filtersPopoverOpen;
      if (appState.filtersPopoverOpen) {
        appState.profilePopoverOpen = false;
      }
      renderHeaderState();
      renderFiltersPopover();
      return;
    }

    if (appState.authStatus !== 'authenticated') return;

    // Navigation tab switch (supports optional data-focus-team jump to Sensitive Info)
    const navBtn = t.closest('[data-tab], [data-jump-tab]');
    if (navBtn) {
      const next = navBtn.dataset.tab || navBtn.dataset.jumpTab;
      const focusTeam = navBtn.dataset.focusTeam;
      if (focusTeam) {
        appState.sensitiveSearch = focusTeam;
        appState.sensitivePage = 1;
      }
      if (next && (next !== appState.activeTab || focusTeam)) {
        appState.activeTab = next;
        renderActiveTab();
      }
      return;
    }

    // Filters popover dimension switch
    const popDim = t.closest('[data-pop-dim]');
    if (popDim) {
      appState.openFilterDim = popDim.dataset.popDim;
      renderFiltersPopover();
      return;
    }

    // Clear all filters
    if (t.closest('#btn-pop-clear-all') || t.closest('[data-action="clear-filters"]')) {
      appState.tablePage = 1;
      filterStore.clearAll();
      return;
    }

    // Remove pill
    const pill = t.closest('[data-remove-pill]');
    if (pill) {
      appState.tablePage = 1;
      filterStore.toggle(pill.dataset.removePill, pill.dataset.removeValue);
      return;
    }

    // Overview breakdown mode
    const bdBtn = t.closest('[data-breakdown-mode]');
    if (bdBtn) {
      appState.breakdownGroupBy = bdBtn.dataset.breakdownMode;
      renderActiveTab();
      return;
    }

    // Logistics unit toggle
    const unitBtn = t.closest('[data-unit]');
    if (unitBtn) {
      appState.sizeChartUnit = unitBtn.dataset.unit;
      renderActiveTab();
      return;
    }

    // Finance payment filter
    const payBtn = t.closest('[data-pay-filter]');
    if (payBtn) {
      filterStore.setPaymentFilter(payBtn.dataset.payFilter);
      return;
    }

    // Sensitive tab sub-view toggle
    const sensViewBtn = t.closest('[data-sensitive-view]');
    if (sensViewBtn) {
      appState.sensitiveView = sensViewBtn.dataset.sensitiveView;
      renderSensitiveTab();
      return;
    }

    // Master masking toggle in Sensitive Info tab
    if (t.closest('[data-action="toggle-sensitive-all"]')) {
      appState.revealSensitive = !appState.revealSensitive;
      if (!appState.revealSensitive) appState.revealedSensitiveTeams.clear();
      renderSensitiveTab();
      return;
    }

    // Per-team reveal toggle in Sensitive Info tab
    const sensTeamBtn = t.closest('[data-toggle-sensitive-team]');
    if (sensTeamBtn) {
      const id = sensTeamBtn.dataset.toggleSensitiveTeam;
      if (appState.revealedSensitiveTeams.has(id)) appState.revealedSensitiveTeams.delete(id);
      else appState.revealedSensitiveTeams.add(id);
      renderSensitiveTab();
      return;
    }

    // Sensitive tab pagination
    if (t.closest('#btn-sens-prev')) {
      if (appState.sensitivePage > 1) {
        appState.sensitivePage -= 1;
        renderSensitiveTab();
      }
      return;
    }
    if (t.closest('#btn-sens-next')) {
      const total = getFilteredSensitiveTeams().length;
      const max = Math.max(1, Math.ceil(total / appState.tablePageSize));
      if (appState.sensitivePage < max) {
        appState.sensitivePage += 1;
        renderSensitiveTab();
      }
      return;
    }

    // Expand/collapse page button
    if (t.closest('#btn-toggle-expand-all')) {
      const teams = filterStore.applyTeams(appState.teams);
      const startIdx = (appState.tablePage - 1) * appState.tablePageSize;
      const pageTeams = teams.slice(startIdx, startIdx + appState.tablePageSize);
      const allExp = pageTeams.length > 0 && pageTeams.every((tm) => appState.expandedTeams.has(tm.registrationId));
      for (const tm of pageTeams) {
        if (allExp) appState.expandedTeams.delete(tm.registrationId);
        else appState.expandedTeams.add(tm.registrationId);
      }
      renderTeamsTab();
      return;
    }

    // Export CSV
    if (t.closest('#btn-export-csv')) {
      const rows = filterStore.applyTeams(appState.teams);
      if (!rows.length) return showToast('No teams to export.', 'error');
      exportTeamsCsv(rows);
      showToast(`Exported ${rows.length} teams (exact sheet schema).`, 'success');
      return;
    }

    // Pagination
    if (t.closest('#btn-page-prev')) {
      if (appState.tablePage > 1) {
        appState.tablePage -= 1;
        renderTeamsTab();
      }
      return;
    }
    if (t.closest('#btn-page-next')) {
      const total = filterStore.applyTeams(appState.teams).length;
      const max = Math.max(1, Math.ceil(total / appState.tablePageSize));
      if (appState.tablePage < max) {
        appState.tablePage += 1;
        renderTeamsTab();
      }
      return;
    }

    // Sort header
    const sortBtn = t.closest('[data-sort-key]');
    if (sortBtn) {
      filterStore.toggleSort(sortBtn.dataset.sortKey);
      return;
    }

    // Expand/collapse team row
    const teamRow = t.closest('[data-toggle-team], [data-team-row]');
    if (teamRow && !t.closest('a')) {
      const id = teamRow.dataset.toggleTeam || teamRow.dataset.teamRow;
      if (appState.expandedTeams.has(id)) appState.expandedTeams.delete(id);
      else appState.expandedTeams.add(id);
      renderTeamsTab();
      return;
    }

    // Close popovers on outside click
    if (appState.filtersPopoverOpen && !t.closest('#filters-popover-anchor')) {
      appState.filtersPopoverOpen = false;
      renderHeaderState();
      renderFiltersPopover();
    }
    if (appState.profilePopoverOpen && !t.closest('#profile-popover-anchor')) {
      appState.profilePopoverOpen = false;
      renderHeaderState();
    }
  });

  // Checkbox filter changes & optional local file upload
  document.addEventListener('change', async (e) => {
    const target = e.target;

    if (target.id === 'file-upload-input') {
      const file = target.files?.[0];
      if (!file) return;
      try {
        const ds = await loadFromFile(file);
        applyDataset(ds);
        showToast(`Loaded "${file.name}" (${ds.teams.length} teams).`, 'success');
      } catch (err) {
        showToast(err.message || 'Failed to parse file.', 'error');
      } finally {
        target.value = '';
      }
      return;
    }

    const cb = target.closest('[data-filter-cb]');
    if (cb) {
      appState.tablePage = 1;
      filterStore.toggle(cb.dataset.filterCb, cb.value);
    }
  });

  // Inputs (dropdown search + teams search + OTP formatting)
  document.addEventListener('input', (e) => {
    if (e.target.id === 'login-email') {
      appState.loginEmail = e.target.value;
      return;
    }
    if (e.target.id === 'login-code') {
      e.target.value = e.target.value.replace(/[^\d\s]/g, '').slice(0, 7);
      return;
    }

    const popSearch = e.target.closest('[data-pop-search]');
    if (popSearch) {
      appState.filterDimQueries[popSearch.dataset.popSearch] = popSearch.value;
      renderFiltersPopover();
      return;
    }
    if (e.target.id === 'sensitive-search-input') {
      const val = e.target.value;
      const pos = e.target.selectionStart;
      appState.sensitiveSearch = val;
      appState.sensitivePage = 1;
      renderSensitiveTab();
      const nextInp = document.getElementById('sensitive-search-input');
      if (nextInp) {
        nextInp.focus();
        if (pos !== null) nextInp.setSelectionRange(pos, pos);
      }
      return;
    }
    if (e.target.id === 'teams-search-input') {
      const val = e.target.value;
      const pos = e.target.selectionStart;
      appState.tablePage = 1;
      filterStore.setSearch(val);
      const nextInp = document.getElementById('teams-search-input');
      if (nextInp) {
        nextInp.focus();
        if (pos !== null) nextInp.setSelectionRange(pos, pos);
      }
    }
  });

  // Escape closes popovers
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (appState.filtersPopoverOpen || appState.profilePopoverOpen)) {
      appState.filtersPopoverOpen = false;
      appState.profilePopoverOpen = false;
      renderHeaderState();
      renderFiltersPopover();
    }
  });

  // Filter store reactive updates
  filterStore.subscribe(() => {
    if (appState.authStatus === 'authenticated') {
      renderActiveTab();
    }
  });
}

// ---------------------------------------------------------------------------
// Bootstrap: Check existing session via GET /api/data
// ---------------------------------------------------------------------------
wireEvents();
renderCheckingScreen();
void fetchDashboardData({ initial: true });
