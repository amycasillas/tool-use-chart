const PALETTE = [
  '#6366f1','#a78bfa','#34d399','#f59e0b',
  '#f87171','#38bdf8','#fb923c','#e879f9',
  '#4ade80','#facc15','#818cf8','#2dd4bf',
];

Chart.defaults.color       = '#6b6b8a';
Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

// ---- Top tool by total weekly usage ----
function topTool(data) {
  if (!data) return '—';
  const sorted = data.tools
    .map(t => ({ name: t.name, total: t.values.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total);
  return sorted[0] ? sorted[0].name : '—';
}

const PAID_SUBSET = ['Export', 'Combine', 'Edit PDF', 'Create PDF'];

function topToolSubset(data, names) {
  if (!data) return '—';
  const sorted = data.tools
    .filter(t => names.includes(t.name))
    .map(t => ({ name: t.name, total: t.values.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total);
  return sorted[0] ? sorted[0].name : '—';
}

function secondTool(data) {
  if (!data) return '—';
  const sorted = data.tools
    .map(t => ({ name: t.name, total: t.values.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total);
  return sorted[1] ? sorted[1].name : '—';
}

document.getElementById('stat-all').textContent    = topTool(typeof WEEKLY_DATA      !== 'undefined' ? WEEKLY_DATA      : null);
document.getElementById('stat-second').textContent = secondTool(typeof WEEKLY_DATA    !== 'undefined' ? WEEKLY_DATA      : null);
document.getElementById('stat-paid').textContent   = topToolSubset(typeof WEEKLY_DATA_PAID !== 'undefined' ? WEEKLY_DATA_PAID : null, PAID_SUBSET);

// ---- Weekly line chart builder ----
function buildWeeklyChart(canvasId, data) {
  const ctx    = document.getElementById(canvasId);
  const maxVal = data ? Math.max(...data.tools.flatMap(t => t.values)) + 10000 : 0;
  const labels = data ? data.weeks : [];
  const datasets = data
    ? data.tools.map((tool, i) => {
        const color = tool.color || PALETTE[i % PALETTE.length];
        return {
          label:            tool.name,
          data:             tool.values,
          borderColor:      color,
          backgroundColor:  color + '22',
          borderWidth:      2,
          pointRadius:      3,
          pointHoverRadius: 8,
          fill:             false,
          tension:          0.3,
        };
      })
    : [];

  return new Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive:          true,
      maintainAspectRatio: false,
      indexAxis:           'y',
      animation:           { duration: 500, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: false },
        tooltip: {
          mode:            'nearest',
          intersect:       true,
          backgroundColor: '#1a1a2e',
          borderColor:     'rgba(255,255,255,0.12)',
          borderWidth:     1,
          titleColor:      '#b0b3b8',
          bodyColor:       '#ffffff',
          padding:         12,
          cornerRadius:    10,
          displayColors:   true,
          callbacks: {
            title: () => '',
            label: ctx => {
              const v = ctx.parsed.x;
              const formatted = v >= 1000000
                ? (v / 1000000).toFixed(2) + 'M'
                : v >= 1000
                  ? (v / 1000).toFixed(1) + 'K'
                  : v.toLocaleString();
              return `  ${ctx.dataset.label}: ${formatted}`;
            },
          },
        },
      },
      scales: {
        y: {
          title: { display: true, text: 'Week', color: '#6b6b8a', font: { size: 13, weight: '600' } },
          grid:  { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#ffffff', font: { size: 12 } },
        },
        x: {
          title: { display: true, text: 'Tool Use', color: '#6b6b8a', font: { size: 13, weight: '600' } },
          beginAtZero: true,
          max:   maxVal,
          grid:  { color: 'rgba(255,255,255,0.06)' },
          ticks: {
            color: '#6b6b8a',
            font:  { size: 12 },
            callback: v => v >= 1000000 ? (v/1000000).toFixed(1)+'M' : v >= 1000 ? (v/1000).toFixed(0)+'K' : v,
          },
        },
      },
    },
  });
}

// ---- Custom checkbox legend ----
function buildCustomLegend(chart, canvasId, tools) {
  const section  = document.getElementById(canvasId).closest('.chart-section');
  const existing = section.querySelector('.custom-legend');
  if (existing) existing.remove();

  const legend = document.createElement('div');
  legend.className = 'custom-legend';

  tools.forEach((tool, i) => {
    const color = tool.color || PALETTE[i % PALETTE.length];

    const label = document.createElement('label');
    label.className = 'legend-item';

    const cb = document.createElement('input');
    cb.type    = 'checkbox';
    cb.checked = true;
    cb.style.setProperty('--cb-color', color);
    cb.addEventListener('change', () => {
      chart.setDatasetVisibility(i, cb.checked);
      chart.update();
    });

    const name = document.createElement('span');
    name.textContent = tool.name;
    name.style.color = '#e4e4f0';

    cb.addEventListener('change', () => {
      name.style.color = cb.checked ? '#e4e4f0' : '#6b6b8a';
    });

    label.appendChild(cb);
    label.appendChild(name);
    legend.appendChild(label);
  });

  const chartArea = section.querySelector('.chart-area');
  section.insertBefore(legend, chartArea);
}

// ---- Init ----
const weeklyChart     = buildWeeklyChart('weekly-chart-canvas',      typeof WEEKLY_DATA      !== 'undefined' ? WEEKLY_DATA      : null);
const weeklyChartFree = buildWeeklyChart('weekly-chart-free-canvas', typeof WEEKLY_DATA_FREE !== 'undefined' ? WEEKLY_DATA_FREE : null);
const weeklyChartPaid = buildWeeklyChart('weekly-chart-paid-canvas', typeof WEEKLY_DATA_PAID !== 'undefined' ? WEEKLY_DATA_PAID : null);

if (typeof WEEKLY_DATA      !== 'undefined') buildCustomLegend(weeklyChart,     'weekly-chart-canvas',      WEEKLY_DATA.tools);
if (typeof WEEKLY_DATA_FREE !== 'undefined') buildCustomLegend(weeklyChartFree, 'weekly-chart-free-canvas', WEEKLY_DATA_FREE.tools);
if (typeof WEEKLY_DATA_PAID !== 'undefined') buildCustomLegend(weeklyChartPaid, 'weekly-chart-paid-canvas', WEEKLY_DATA_PAID.tools);
