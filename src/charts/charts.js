/**
 * Mission AIRA A27 — Chart.js Visualization Manager
 * Compact single-viewport scaling + inline bar labels & donut center readouts.
 */

import Chart from 'chart.js/auto';
import { normalizeState } from '../data/dataLoader.js';
import { EVENT_CONFIG } from '../data/mockData.js';

const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
const FONT_SANS = '"Space Grotesk", "Inter", ui-sans-serif, system-ui, sans-serif';

Chart.defaults.font.family = FONT_SANS;
Chart.defaults.animation.duration = 280;

function getChartTheme() {
  const dark = document.documentElement.classList.contains('dark');
  return dark
    ? {
        text: '#e2e8f0',
        secondary: '#94a3b8',
        grid: 'rgba(148, 163, 184, 0.2)',
        tooltipBackground: '#1e293b',
        tooltipTitle: '#f8fafc',
        tooltipBody: '#cbd5e1',
        tooltipBorder: '#475569',
        canvas: '#1e293b',
      }
    : {
        text: '#334155',
        secondary: '#64748b',
        grid: 'rgba(148, 163, 184, 0.2)',
        tooltipBackground: '#ffffff',
        tooltipTitle: '#0f172a',
        tooltipBody: '#334155',
        tooltipBorder: '#cbd5e1',
        canvas: '#ffffff',
      };
}

function updateChartDefaults() {
  const theme = getChartTheme();
  Chart.defaults.color = theme.secondary;
  Chart.defaults.borderColor = theme.grid;
}

export function formatINR(value, compact = false) {
  const num = Number(value) || 0;
  if (compact) {
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
    return `${sign}₹${abs}`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

const barValueLabelsPlugin = {
  id: 'barValueLabels',
  afterDatasetsDraw(chart, args, opts) {
    if (!opts || !opts.enabled) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = `600 ${opts.fontSize || 10.5}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    chart.data.datasets.forEach((dataset, dsIndex) => {
      const meta = chart.getDatasetMeta(dsIndex);
      if (meta.hidden) return;
      meta.data.forEach((bar, i) => {
        const val = dataset.data[i];
        if (val === null || val === undefined || (val === 0 && opts.hideZero)) return;
        const label = opts.formatter ? opts.formatter(val, dataset, i) : String(val);
        ctx.fillStyle = opts.color || getChartTheme().text;
        ctx.fillText(label, bar.x, bar.y - 4);
      });
    });

    ctx.restore();
  },
};

const centerTextPlugin = {
  id: 'centerText',
  afterDraw(chart, args, opts) {
    if (!opts || !opts.enabled) return;
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data || meta.data.length === 0) return;
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    const cx = (chartArea.left + chartArea.right) / 2;
    const cy = (chartArea.top + chartArea.bottom) / 2;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `700 ${opts.valueSize || 19}px ${FONT_MONO}`;
    const theme = getChartTheme();
    ctx.fillStyle = opts.valueColor || theme.text;
    ctx.fillText(opts.value ?? '0', cx, cy - 6);

    ctx.font = `500 ${opts.labelSize || 9}px ${FONT_SANS}`;
    ctx.fillStyle = opts.labelColor || theme.secondary;
    ctx.fillText((opts.label || '').toUpperCase(), cx, cy + 10);
    ctx.restore();
  },
};

Chart.register(barValueLabelsPlugin, centerTextPlugin);

function baseTooltip() {
  const theme = getChartTheme();
  return {
    backgroundColor: theme.tooltipBackground,
    titleColor: theme.tooltipTitle,
    bodyColor: theme.tooltipBody,
    borderColor: theme.tooltipBorder,
    borderWidth: 1,
    padding: 9,
    cornerRadius: 8,
    titleFont: { family: FONT_SANS, weight: '600', size: 11.5 },
    bodyFont: { family: FONT_MONO, size: 11 },
    boxPadding: 4,
  };
}

export function createDashboardCharts() {
  const instances = {};

  function mount(key, canvas, config) {
    if (!canvas) return null;
    updateChartDefaults();
    if (instances[key]) {
      instances[key].destroy();
    }
    instances[key] = new Chart(canvas, config);
    return instances[key];
  }

  return {
    /** Overview grouped comparison: Spending vs Reg Revenue vs Accom Revenue */
    renderRevenueVsSpending(key, canvas, stats) {
      return mount(key, canvas, {
        type: 'bar',
        data: {
          labels: ['Spending', 'Reg. Revenue', 'Accom. Revenue'],
          datasets: [
            {
              label: 'Amount (INR)',
              data: [stats.totalSpending, stats.regRevenueTotal, stats.accommRevenue],
              backgroundColor: [
                'rgba(244, 63, 94, 0.82)',
                'rgba(34, 211, 238, 0.82)',
                'rgba(167, 139, 250, 0.82)',
              ],
              borderColor: ['#f43f5e', '#22d3ee', '#a78bfa'],
              borderWidth: 1.5,
              borderRadius: 7,
              maxBarThickness: 64,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 20, right: 6, left: 0, bottom: 0 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip(),
              callbacks: {
                label: (ctx) => ` ${formatINR(ctx.raw)}`,
                afterBody: (items) => {
                  const lbl = items[0]?.label;
                  if (lbl === 'Reg. Revenue') {
                    const [c1, c2] = EVENT_CONFIG.categories;
                    return [
                      ` • ${c1.short}: ${formatINR(stats.regRevenueByArena[c1.name] || 0)} (${stats.teamCountByArena[c1.name] || 0}t)`,
                      ` • ${c2.short}: ${formatINR(stats.regRevenueByArena[c2.name] || 0)} (${stats.teamCountByArena[c2.name] || 0}t)`,
                    ];
                  }
                  if (lbl === 'Accom. Revenue') {
                    return [` • ${stats.hostelCount} hostel stays @ ${formatINR(EVENT_CONFIG.accommodationFee)}`];
                  }
                  return [];
                },
              },
            },
            barValueLabels: {
              enabled: true,
              fontSize: 10.5,
              formatter: (val) => formatINR(val, true),
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: getChartTheme().text, font: { size: 11, weight: '500' } },
            },
            y: {
              beginAtZero: true,
              suggestedMax: Math.max(stats.totalSpending, stats.regRevenueTotal, stats.accommRevenue, 1000) * 1.22,
              grid: { color: getChartTheme().grid },
              ticks: {
                color: getChartTheme().secondary,
                font: { family: FONT_MONO, size: 10 },
                callback: (v) => formatINR(v, true),
              },
            },
          },
        },
      });
    },

    /** Finance expense breakdown bar chart */
    renderExpenseBreakdown(key, canvas, stats) {
      const labels = EVENT_CONFIG.expenseCategories;
      const values = labels.map((c) => stats.expenseByCategory[c] || 0);
      const colors = ['#f43f5e', '#fb923c', '#22d3ee', '#f59e0b', '#94a3b8'];

      return mount(key, canvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Spending',
              data: values,
              backgroundColor: colors.map((c) => `${c}cc`),
              borderColor: colors,
              borderWidth: 1.5,
              borderRadius: 6,
              maxBarThickness: 42,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 18 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip(),
              callbacks: {
                label: (ctx) => {
                  const pct = stats.totalSpending > 0 ? ((ctx.raw / stats.totalSpending) * 100).toFixed(1) : '0.0';
                  return ` ${formatINR(ctx.raw)} (${pct}%)`;
                },
              },
            },
            barValueLabels: {
              enabled: true,
              fontSize: 9.5,
              formatter: (val) => formatINR(val, true),
            },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: getChartTheme().text, font: { size: 9.5 } } },
            y: {
              beginAtZero: true,
              grid: { color: getChartTheme().grid },
              ticks: { color: getChartTheme().secondary, font: { family: FONT_MONO, size: 9.5 }, callback: (v) => formatINR(v, true) },
            },
          },
        },
      });
    },

    /** Arena / State stacked bar chart (counts teams or members cleanly) */
    renderBreakdown(key, canvas, teams, groupBy = 'state') {
      const [cat1, cat2] = EVENT_CONFIG.categories;

      if (groupBy === 'arena') {
        const c1 = teams.filter((t) => t.arena === cat1.name).length;
        const c2 = teams.filter((t) => t.arena === cat2.name).length;
        return mount(key, canvas, {
          type: 'bar',
          data: {
            labels: [cat1.name, cat2.name],
            datasets: [
              {
                label: 'Teams',
                data: [c1, c2],
                backgroundColor: ['rgba(34, 211, 238, 0.82)', 'rgba(245, 158, 11, 0.82)'],
                borderColor: ['#22d3ee', '#f59e0b'],
                borderWidth: 1.5,
                borderRadius: 7,
                maxBarThickness: 72,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 20 } },
            plugins: {
              legend: { display: false },
              tooltip: {
                ...baseTooltip(),
                callbacks: {
                  label: (ctx) => {
                    const members = teams
                      .filter((t) => t.arena === ctx.label)
                      .reduce((s, t) => s + t.members.length, 0);
                    return ` ${ctx.raw} teams (${members} members)`;
                  },
                },
              },
              barValueLabels: { enabled: true, fontSize: 11, formatter: (v) => `${v}t` },
            },
            scales: {
              x: { grid: { display: false }, ticks: { color: getChartTheme().text, font: { size: 11 } } },
              y: {
                beginAtZero: true,
                grid: { color: getChartTheme().grid },
                ticks: { precision: 0, color: getChartTheme().secondary, font: { family: FONT_MONO, size: 10 } },
              },
            },
          },
        });
      }

      const field = groupBy === 'city' ? 'city' : 'state';
      const buckets = new Map();
      for (const t of teams) {
        const name = normalizeState(t[field]) || 'Unspecified';
        if (!buckets.has(name)) buckets.set(name, { c1: 0, c2: 0, total: 0 });
        const b = buckets.get(name);
        if (t.arena === cat1.name) b.c1 += 1;
        else if (t.arena === cat2.name) b.c2 += 1;
        b.total += 1;
      }
      const sorted = [...buckets.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 7);
      const labels = sorted.map(([n]) => (n.length > 13 ? `${n.slice(0, 12)}…` : n));
      const fullLabels = sorted.map(([n]) => n);

      return mount(key, canvas, {
        type: 'bar',
        data: {
          labels: labels.length ? labels : ['No Matches'],
          datasets: [
            {
              label: cat1.short,
              data: labels.length ? sorted.map(([, b]) => b.c1) : [0],
              backgroundColor: 'rgba(34, 211, 238, 0.82)',
              borderColor: '#22d3ee',
              borderWidth: 1,
              maxBarThickness: 36,
            },
            {
              label: cat2.short,
              data: labels.length ? sorted.map(([, b]) => b.c2) : [0],
              backgroundColor: 'rgba(245, 158, 11, 0.82)',
              borderColor: '#f59e0b',
              borderWidth: 1,
              borderRadius: { topLeft: 4, topRight: 4 },
              maxBarThickness: 36,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: getChartTheme().text, usePointStyle: true, pointStyle: 'rectRounded', padding: 8, boxWidth: 8, font: { size: 10.5 } },
            },
            tooltip: {
              ...baseTooltip(),
              mode: 'index',
              intersect: false,
              callbacks: {
                title: (items) => fullLabels[items[0]?.dataIndex] || '',
                footer: (items) => `Total: ${items.reduce((s, i) => s + (Number(i.raw) || 0), 0)} teams`,
              },
            },
          },
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { color: getChartTheme().text, font: { size: 10 }, maxRotation: 25, minRotation: 0 } },
            y: { stacked: true, beginAtZero: true, grid: { color: getChartTheme().grid }, ticks: { precision: 0, color: getChartTheme().secondary, font: { family: FONT_MONO, size: 10 } } },
          },
        },
      });
    },

    /** T-Shirt Sizes bar chart (XS–XL) */
    renderTshirts(key, canvas, counts) {
      const labels = EVENT_CONFIG.tshirtSizes;
      const values = labels.map((sz) => counts[sz] || 0);
      const colors = ['#38bdf8', '#22d3ee', '#14b8a6', '#818cf8', '#a78bfa'];

      return mount(key, canvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'T-Shirts',
              data: values,
              backgroundColor: colors.map((c) => `${c}cc`),
              borderColor: colors,
              borderWidth: 1.5,
              borderRadius: 7,
              maxBarThickness: 56,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 20 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...baseTooltip(),
              callbacks: {
                title: (items) => `Size ${items[0].label}`,
                label: (ctx) => {
                  const total = values.reduce((a, b) => a + b, 0);
                  const pct = total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : '0.0';
                  return ` ${ctx.raw} pcs (${pct}%)`;
                },
              },
            },
            barValueLabels: { enabled: true, fontSize: 11, formatter: (v) => `${v}` },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: getChartTheme().text, font: { family: FONT_MONO, size: 11.5, weight: '600' } } },
            y: {
              beginAtZero: true,
              suggestedMax: Math.max(...values, 4) * 1.22,
              grid: { color: getChartTheme().grid },
              ticks: { precision: 0, color: getChartTheme().secondary, font: { family: FONT_MONO, size: 10 } },
            },
          },
        },
      });
    },

    /** Accommodations Donut (Boys Hostel / Girls Hostel / Day Scholars) */
    renderAccommodations(key, canvas, { boys, girls, dayScholars }, compact = false) {
      const total = boys + girls + dayScholars;
      const isEmpty = total === 0;
      return mount(key, canvas, {
        type: 'doughnut',
        data: {
          labels: ['Boys Hostel', 'Girls Hostel', 'Day Scholars'],
          datasets: [
            {
              data: isEmpty ? [1] : [boys, girls, dayScholars],
              backgroundColor: isEmpty
                ? ['rgba(203, 213, 225, 0.55)']
                : ['rgba(34, 211, 238, 0.85)', 'rgba(167, 139, 250, 0.85)', 'rgba(100, 116, 139, 0.72)'],
              borderColor: getChartTheme().canvas,
              borderWidth: 2.5,
              hoverOffset: isEmpty ? 0 : 5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '68%',
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: !isEmpty,
              ...baseTooltip(),
              callbacks: {
                label: (ctx) => ` ${ctx.raw} (${total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : '0.0'}%)`,
              },
            },
            centerText: {
              enabled: true,
              value: String(total),
              label: compact ? 'Stay' : 'People',
              valueSize: compact ? 16 : 22,
              labelSize: compact ? 8 : 9.5,
            },
          },
        },
      });
    },

    /** Food Preferences Donut (Veg vs Non-Veg) */
    renderFood(key, canvas, { veg, nonVeg }, compact = false) {
      const total = veg + nonVeg;
      const isEmpty = total === 0;
      return mount(key, canvas, {
        type: 'doughnut',
        data: {
          labels: ['Veg', 'Non-Veg'],
          datasets: [
            {
              data: isEmpty ? [1] : [veg, nonVeg],
              backgroundColor: isEmpty
                ? ['rgba(203, 213, 225, 0.55)']
                : ['rgba(16, 185, 129, 0.85)', 'rgba(249, 115, 22, 0.85)'],
              borderColor: getChartTheme().canvas,
              borderWidth: 2.5,
              hoverOffset: isEmpty ? 0 : 5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '68%',
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: !isEmpty,
              ...baseTooltip(),
              callbacks: {
                label: (ctx) => ` ${ctx.raw} (${total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : '0.0'}%)`,
              },
            },
            centerText: {
              enabled: true,
              value: String(total),
              label: 'Meals',
              valueSize: compact ? 16 : 22,
              labelSize: compact ? 8 : 9.5,
            },
          },
        },
      });
    },

    destroy(keys) {
      for (const k of keys) {
        if (instances[k]) {
          instances[k].destroy();
          delete instances[k];
        }
      }
    },

    destroyAll() {
      for (const k of Object.keys(instances)) {
        instances[k]?.destroy();
        delete instances[k];
      }
    },
  };
}
