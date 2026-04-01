/* ============================================================
   Tool Usage Chart — app.js
   Handles standard spreadsheets AND the Acrobat analytics
   export format (comment rows starting with #, month headers
   in a separate row, prefixed action names).
   ============================================================ */

const PALETTE = [
  '#6366f1','#a78bfa','#34d399','#f59e0b',
  '#f87171','#38bdf8','#fb923c','#e879f9',
  '#4ade80','#facc15','#818cf8','#2dd4bf',
];

const MONTH_RE = /january|february|march|april|may|june|july|august|september|october|november|december/i;

let workbook      = null;
let chartInstance = null;

// Elements
const fileInput     = document.getElementById('file-input');
const uploadZone    = document.getElementById('upload-zone');
const uploadLabel   = document.getElementById('upload-label');
const browseBtn     = document.getElementById('browse-btn');
const sheetSelect   = document.getElementById('sheet-select');
const chartTypeEl   = document.getElementById('chart-type');
const stackedToggle = document.getElementById('stacked-toggle');
const clearBtn      = document.getElementById('clear-btn');
const summaryCards     = document.getElementById('summary-cards');
const controls         = document.getElementById('controls');
const emptyState       = document.getElementById('empty-state');
const canvas           = document.getElementById('chart-canvas');
const errorMsg         = document.getElementById('error-msg');
const highlightSelect  = document.getElementById('highlight-select');
const monthSelect      = document.getElementById('month-select');

// ---- Upload triggers ----
uploadZone.addEventListener('click', () => fileInput.click());
browseBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => { if (fileInput.files[0]) loadFile(fileInput.files[0]); });

document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file) loadFile(file);
});

// ---- Controls ----
chartTypeEl.addEventListener('change', renderChart);
stackedToggle.addEventListener('change', renderChart);
monthSelect.addEventListener('change', renderChart);
highlightSelect.addEventListener('change', applyHighlight);
clearBtn.addEventListener('click', reset);

// ---- File loading ----
function loadFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    try {
      workbook = XLSX.read(e.target.result, { type: 'array' });
      populateSheetSelect();
      uploadLabel.textContent = file.name;
      showError('');
      renderChart();
    } catch (err) {
      showError('Could not read file: ' + err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}

function populateSheetSelect() {
  sheetSelect.innerHTML = '';
  workbook.SheetNames.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    sheetSelect.appendChild(opt);
  });
}

// ---- Parse sheet ----
function parseSheet(sheetName) {
  const sheet = workbook.Sheets[sheetName];
  const rows  = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

  // Strip pure comment rows (first cell starts with # or ===) and fully blank rows
  const cleaned = rows.filter(row => {
    if (row.every(c => c === '')) return false;
    const first = String(row[0]).trim();
    return !first.startsWith('#') && !first.startsWith('=');
  });

  // Detect months row: any row where columns 1–3 contain month names
  let monthsRowIdx = -1;
  let dataStartIdx = -1;

  for (let i = 0; i < cleaned.length; i++) {
    const row = cleaned[i];
    const col1 = String(row[1]).trim();

    if (monthsRowIdx < 0 && MONTH_RE.test(col1)) {
      monthsRowIdx = i;
      continue;
    }

    // First row after months header where col 0 is a string and col 1 is a number
    if (monthsRowIdx >= 0 && String(row[0]).trim() && !isNaN(parseFloat(row[1]))) {
      dataStartIdx = i;
      break;
    }
  }

  if (monthsRowIdx >= 0 && dataStartIdx >= 0) {
    // Analytics export format
    const monthsRow = cleaned[monthsRowIdx];
    const months = [monthsRow[1], monthsRow[2], monthsRow[3]]
      .map(m => String(m).trim())
      .filter(Boolean);

    const tools = cleaned.slice(dataStartIdx).map(row => ({
      name:   cleanToolName(String(row[0]).trim()),
      values: months.map((_, i) => { const v = parseFloat(row[i + 1]); return isNaN(v) ? 0 : v; }),
    })).filter(t => t.name && t.values.some(v => v > 0));

    return { months, tools };
  }

  // ---- Fallback: standard format (row 0 = headers, col 0 = labels) ----
  if (cleaned.length < 2) throw new Error('Sheet has no data.');
  const headers = cleaned[0].map(h => String(h).trim());
  const months  = headers.slice(1).filter(Boolean);

  const tools = cleaned.slice(1).map(row => ({
    name:   String(row[0]).trim(),
    values: months.map((_, i) => { const v = parseFloat(row[i + 1]); return isNaN(v) ? 0 : v; }),
  })).filter(t => t.name);

  return { months, tools };
}

// Strip "Viewer:Quick toolbar:" and similar prefixes; keep readable label
function cleanToolName(raw) {
  return raw
    .replace(/^Viewer:Quick toolbar:All Tools:/i, '')
    .replace(/^Viewer:Quick toolbar:/i, '')
    .replace(/^Viewer:/i, '')
    .replace(/^All Tools Tool Opened$/i, 'Open More Tools')
    .replace(/^All Tools Tool Closed$/i, 'Close More Tools')
    .replace(/ Tool Tapped$/i, '')
    .replace(/ Tapped$/i, '')
    .replace(/ Opened$/i, '')
    .replace(/ Closed$/i, '')
    .replace(/^Commenting Text$/i, 'Add Text')
    .replace(/^Comment Quick$/i, 'Add Comment')
    .trim();
}

// ---- Render chart (from workbook or preloaded data) ----
function renderChart() {
  if (workbook) {
    let parsed;
    try { parsed = parseSheet(sheetSelect.value); }
    catch (err) { showError(err.message); return; }
    renderChartFromData(parsed);
  } else if (typeof PRELOADED_DATA !== 'undefined') {
    const parsed = {
      months: PRELOADED_DATA.months,
      tools:  PRELOADED_DATA.tools.map(t => ({ name: cleanToolName(t.name), values: t.values })),
    };
    renderChartFromData(parsed);
  }
}

// ---- Render chart from data object { months, tools } ----
function renderChartFromData({ months, tools }) {
  const type    = chartTypeEl.value;
  const stacked = stackedToggle.checked;
  const isPie   = type === 'doughnut';

  // Show UI
  summaryCards.style.display = 'grid';
  controls.style.display     = 'flex';
  emptyState.style.display   = 'none';
  canvas.style.display       = 'block';

  // Summary stats
  const toolTotals = tools.map(t => ({ name: t.name, total: t.values.reduce((a,b)=>a+b,0) }));

  const sorted = [...toolTotals].sort((a,b) => b.total - a.total);
  document.getElementById('stat-top').textContent    = sorted[0] ? sorted[0].name : '—';
  document.getElementById('stat-second').textContent = sorted[1] ? sorted[1].name : '—';
  document.getElementById('stat-tools').textContent  = tools.length;

  // Populate month menu
  const prevMonth = monthSelect.value;
  monthSelect.innerHTML = '<option value="">— All months —</option>';
  months.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    if (m === prevMonth) opt.selected = true;
    monthSelect.appendChild(opt);
  });

  // Filter to selected month
  const selectedMonth = monthSelect.value;
  const filteredMonths = selectedMonth ? [selectedMonth] : months;
  const filteredTools  = tools.map(t => ({
    name:   t.name,
    values: selectedMonth
      ? [t.values[months.indexOf(selectedMonth)]]
      : t.values,
  }));

  // Populate highlight menu
  const prevHighlight = highlightSelect.value;
  highlightSelect.innerHTML = '<option value="">— All tools —</option>';
  filteredTools.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.name;
    opt.textContent = t.name;
    if (t.name === prevHighlight) opt.selected = true;
    highlightSelect.appendChild(opt);
  });

  // Build datasets
  // x-axis = tool names, one dataset per month, months shown at top
  let datasets, labels;

  if (isPie) {
    labels   = toolTotals.map(t => t.name);
    datasets = [{
      data:            toolTotals.map(t => t.total),
      backgroundColor: toolTotals.map((_, i) => PALETTE[i % PALETTE.length]),
      borderColor:     '#13131f',
      borderWidth:     3,
      hoverOffset:     8,
    }];
  } else {
    // Sort months chronologically (oldest first)
    const monthOrder = filteredMonths
      .map((m, i) => ({ label: m, idx: i }))
      .sort((a, b) => new Date(a.label) - new Date(b.label));

    // x-axis = all tool names, one dataset per month (chronological)
    labels   = filteredTools.map(t => t.name);
    datasets = monthOrder.map((month, i) => ({
      label:            month.label,
      data:             filteredTools.map(t => t.values[month.idx]),
      backgroundColor:  PALETTE[i % PALETTE.length] + (type === 'line' ? '30' : 'cc'),
      borderColor:      PALETTE[i % PALETTE.length],
      borderWidth:      type === 'line' ? 2.5 : 0,
      fill:             type === 'line',
      tension:          0.4,
      pointRadius:      type === 'line' ? 5 : 0,
      pointHoverRadius: type === 'line' ? 7 : 0,
      borderRadius:     type === 'bar' ? 6 : 0,
    }));
  }

  if (chartInstance) chartInstance.destroy();

  Chart.defaults.color       = '#6b6b8a';
  Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  chartInstance = new Chart(canvas, {
    type: isPie ? 'doughnut' : type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 500, easing: 'easeOutQuart' },
      plugins: {
        legend: {
          position: isPie ? 'right' : 'top',
          labels: {
            color: '#e4e4f0',
            padding: 16,
            usePointStyle: true,
            pointStyleWidth: 10,
            font: { size: 13 },
          },
        },
        tooltip: {
          backgroundColor: '#1a1a2e',
          borderColor:     'rgba(255,255,255,0.08)',
          borderWidth:     1,
          titleColor:      '#e4e4f0',
          bodyColor:       '#a0a0b8',
          padding:         12,
          cornerRadius:    10,
          callbacks: {
            label: ctx => {
              const val = ctx.parsed.y ?? ctx.parsed;
              return `  ${ctx.dataset.label ?? ctx.label}: ${Number(val).toLocaleString()}`;
            },
          },
        },
      },
      scales: isPie ? {} : {
        x: {
          stacked,
          position: 'bottom',
          grid:  { color: 'rgba(255,255,255,0.04)' },
          ticks: {
            color: '#ffffff',
            font:  { size: 12 },
            maxRotation: 35,
            minRotation: 35,
          },
        },
        y: {
          type: 'logarithmic',
          stacked,
          grid:  { color: 'rgba(255,255,255,0.06)' },
          ticks: {
            color: '#6b6b8a',
            font:  { size: 12 },
            autoSkip: false,
            maxTicksLimit: 100,
            callback: v => {
              // Only label powers of 10 and quarter-million steps that are clean
              const quarters = [25000,50000,100000,250000,500000,750000,1000000,1250000,1500000,1750000,2000000,2500000,3000000,4000000,5000000,6000000,7000000,8000000,9000000];
              if (quarters.includes(v)) {
                return v >= 1000000 ? (v/1000000).toFixed(2).replace(/\.?0+$/,'')+'M' : (v/1000)+'K';
              }
              return null;
            },
          },
        },
      },
    },
  });

  applyHighlight();
  showError('');
}

// ---- Highlight a single tool (dim all others) ----
function applyHighlight() {
  if (!chartInstance) return;
  const selected = highlightSelect.value;
  const labels   = chartInstance.data.labels;

  chartInstance.data.datasets.forEach(ds => {
    if (!selected) {
      // Reset all to full opacity
      ds.backgroundColor = ds.backgroundColor.map
        ? ds.backgroundColor.map(c => setAlpha(c, 'cc'))
        : setAlpha(ds.backgroundColor, 'cc');
      ds.borderColor = ds.borderColor;
    } else {
      ds.backgroundColor = labels.map((label, i) => {
        const base = Array.isArray(ds.backgroundColor)
          ? ds.backgroundColor[i]
          : ds.borderColor;
        return label === selected ? setAlpha(base.slice(0,7), 'ff') : setAlpha(base.slice(0,7), '22');
      });
    }
  });

  chartInstance.update('none');
}

function setAlpha(hex, alpha) {
  return hex.slice(0, 7) + alpha;
}

// ---- Reset ----
function reset() {
  workbook = null;
  if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
  fileInput.value         = '';
  uploadLabel.textContent = 'Import Excel';
  sheetSelect.innerHTML     = '';
  monthSelect.innerHTML     = '<option value="">— All months —</option>';
  highlightSelect.innerHTML = '<option value="">— All tools —</option>';
  summaryCards.style.display = 'none';
  controls.style.display     = 'none';
  canvas.style.display       = 'none';
  emptyState.style.display   = '';
  showError('');
}

function showError(msg) { errorMsg.textContent = msg; }


Chart.defaults.color       = '#6b6b8a';
Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

// ---- Auto-load preloaded data on startup ----
if (typeof PRELOADED_DATA !== 'undefined') {
  renderChart();
}
