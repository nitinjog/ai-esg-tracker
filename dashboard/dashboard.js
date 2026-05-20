'use strict';

// Energy constants
const ENERGY_PER_1000_TOKENS_KWH = 0.003;
const CO2_PER_KWH_KG = 0.23;

const PLATFORM_LABELS = {
  chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini',
  deepseek: 'DeepSeek', kimi: 'Kimi',
};

const PLATFORM_COLORS = {
  chatgpt:  '#22c55e',
  claude:   '#f59e0b',
  gemini:   '#3b82f6',
  deepseek: '#8b5cf6',
  kimi:     '#ec4899',
};

// ── Formatting helpers ────────────────────────────────────────────────────────

function fmtTokens(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

function fmtEnergy(kwh) {
  if (kwh < 1e-6) return '< 0.001 µWh';
  if (kwh < 0.001) return `${(kwh * 1e6).toFixed(2)} µWh`;
  if (kwh < 1)    return `${(kwh * 1000).toFixed(3)} Wh`;
  return `${kwh.toFixed(4)} kWh`;
}

function fmtCO2(kg) {
  if (kg < 1e-6) return '< 0.001 µg';
  if (kg < 0.001) return `${(kg * 1e6).toFixed(2)} µg`;
  if (kg < 1)    return `${(kg * 1000).toFixed(3)} g`;
  return `${kg.toFixed(4)} kg`;
}

function fmtDate(ts) {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Date filtering ────────────────────────────────────────────────────────────

function getCutoff(range) {
  const now = Date.now();
  if (range === 'today') {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (range === '7d')  return now - 7  * 86400000;
  if (range === '30d') return now - 30 * 86400000;
  return 0; // all time
}

function filterSessions(sessions, range) {
  const cutoff = getCutoff(range);
  return sessions.filter(s => s.timestamp >= cutoff);
}

// ── Aggregation ───────────────────────────────────────────────────────────────

function aggregateByPlatform(sessions) {
  const agg = {};
  for (const s of sessions) {
    if (!agg[s.platform]) agg[s.platform] = { tokens: 0, energy: 0, co2: 0 };
    agg[s.platform].tokens += s.totalTokens;
    agg[s.platform].energy += s.energyKwh;
    agg[s.platform].co2   += s.co2Kg;
  }
  return agg;
}

function aggregateByDay(sessions) {
  const agg = {};
  for (const s of sessions) {
    const day = new Date(s.timestamp).toISOString().slice(0, 10);
    if (!agg[day]) agg[day] = { energy: 0, co2: 0 };
    agg[day].energy += s.energyKwh;
    agg[day].co2   += s.co2Kg;
  }
  return agg;
}

// ── Charts ────────────────────────────────────────────────────────────────────

let chartPlatforms = null;
let chartTimeline  = null;

function renderPlatformChart(sessions) {
  const ctx = document.getElementById('chart-platforms').getContext('2d');
  const agg = aggregateByPlatform(sessions);
  const platforms = Object.keys(agg);

  if (chartPlatforms) chartPlatforms.destroy();

  if (!platforms.length) {
    chartPlatforms = new Chart(ctx, {
      type: 'bar',
      data: { labels: ['No data'], datasets: [{ data: [0], backgroundColor: '#e2e8f0' }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
    });
    return;
  }

  chartPlatforms = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: platforms.map(p => PLATFORM_LABELS[p] || p),
      datasets: [{
        label: 'Tokens',
        data: platforms.map(p => agg[p].tokens),
        backgroundColor: platforms.map(p => PLATFORM_COLORS[p] || '#94a3b8'),
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${fmtTokens(ctx.parsed.y)} tokens`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: v => fmtTokens(v),
            font: { size: 11 },
          },
          grid: { color: '#f1f5f9' },
        },
        x: { ticks: { font: { size: 12 } }, grid: { display: false } },
      },
    },
  });
}

function renderTimelineChart(sessions) {
  const ctx = document.getElementById('chart-timeline').getContext('2d');
  const agg = aggregateByDay(sessions);
  const days = Object.keys(agg).sort();

  if (chartTimeline) chartTimeline.destroy();

  if (!days.length) {
    chartTimeline = new Chart(ctx, {
      type: 'line',
      data: { labels: ['No data'], datasets: [{ data: [0], borderColor: '#e2e8f0' }] },
      options: { plugins: { legend: { display: false } } },
    });
    return;
  }

  chartTimeline = new Chart(ctx, {
    type: 'line',
    data: {
      labels: days.map(d => {
        const [,m,day] = d.split('-');
        return `${parseInt(m)}/${parseInt(day)}`;
      }),
      datasets: [
        {
          label: 'Energy (Wh)',
          data: days.map(d => +(agg[d].energy * 1000).toFixed(6)),
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245,158,11,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: days.length > 14 ? 0 : 3,
          yAxisID: 'y',
        },
        {
          label: 'CO₂ (mg)',
          data: days.map(d => +(agg[d].co2 * 1e6).toFixed(4)),
          borderColor: '#22c55e',
          backgroundColor: 'rgba(34,197,94,0.06)',
          fill: true,
          tension: 0.3,
          pointRadius: days.length > 14 ? 0 : 3,
          yAxisID: 'y1',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { font: { size: 11 }, boxWidth: 12, padding: 10 },
        },
      },
      scales: {
        y:  {
          type: 'linear', position: 'left', beginAtZero: true,
          ticks: { font: { size: 10 }, callback: v => `${v}Wh` },
          grid: { color: '#f1f5f9' },
        },
        y1: {
          type: 'linear', position: 'right', beginAtZero: true,
          ticks: { font: { size: 10 }, callback: v => `${v}mg` },
          grid: { drawOnChartArea: false },
        },
        x: { ticks: { font: { size: 10 }, maxTicksLimit: 10 }, grid: { display: false } },
      },
    },
  });
}

// ── Compensation suggestions ──────────────────────────────────────────────────

function renderCompensation(energyKwh, co2Kg) {
  const acMin   = ((energyKwh / 1.5) * 60).toFixed(1);
  const trees   = (co2Kg / 0.06).toFixed(2);
  const ledHr   = (energyKwh / 0.01).toFixed(1);
  const carKm   = (co2Kg / 0.12).toFixed(1);

  document.getElementById('comp-ac').textContent    = energyKwh > 0 ? `${acMin} min` : '—';
  document.getElementById('comp-trees').textContent = co2Kg > 0    ? `${trees} trees` : '—';
  document.getElementById('comp-led').textContent   = energyKwh > 0 ? `${ledHr} hrs` : '—';
  document.getElementById('comp-car').textContent   = co2Kg > 0    ? `${carKm} km` : '—';
}

// ── Session table ─────────────────────────────────────────────────────────────

function renderTable(sessions) {
  const tbody = document.getElementById('session-tbody');
  const empty = document.getElementById('table-empty');
  const table = document.getElementById('session-table');

  tbody.innerHTML = '';

  if (!sessions.length) {
    table.style.display = 'none';
    empty.style.display = 'block';
    document.getElementById('session-count').textContent = '0 records';
    return;
  }

  table.style.display = '';
  empty.style.display = 'none';

  const sorted = [...sessions].sort((a, b) => b.timestamp - a.timestamp);
  document.getElementById('session-count').textContent = `${sorted.length} record${sorted.length !== 1 ? 's' : ''}`;

  for (const s of sorted) {
    const tr = document.createElement('tr');
    const label = PLATFORM_LABELS[s.platform] || s.platform;
    tr.innerHTML = `
      <td>${fmtDate(s.timestamp)}</td>
      <td><span class="platform-badge platform-${s.platform}">${label}</span></td>
      <td>${s.inputTokens.toLocaleString()}</td>
      <td>${s.outputTokens.toLocaleString()}</td>
      <td><strong>${fmtTokens(s.totalTokens)}</strong></td>
      <td>${fmtEnergy(s.energyKwh)}</td>
      <td>${fmtCO2(s.co2Kg)}</td>
    `;
    tbody.appendChild(tr);
  }
}

// ── Export ────────────────────────────────────────────────────────────────────

function exportCSV(sessions) {
  const headers = 'platform,timestamp,inputTokens,outputTokens,totalTokens,energyKwh,co2Kg,url,sessionId';
  const rows = sessions.map(s =>
    [s.platform, s.timestamp, s.inputTokens, s.outputTokens, s.totalTokens,
     s.energyKwh.toFixed(10), s.co2Kg.toFixed(10),
     `"${(s.url || '').replace(/"/g, '""')}"`, s.sessionId].join(',')
  );
  download('ai-esg-tracker.csv', [headers, ...rows].join('\n'), 'text/csv');
}

function exportJSON(sessions) {
  download('ai-esg-tracker.json', JSON.stringify(sessions, null, 2), 'application/json');
}

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Main render ───────────────────────────────────────────────────────────────

let allSessions = [];
let currentRange = 'today';

function renderAll(range) {
  const sessions = filterSessions(allSessions, range);

  const totalTokens = sessions.reduce((s, r) => s + r.totalTokens, 0);
  const totalEnergy = sessions.reduce((s, r) => s + r.energyKwh, 0);
  const totalCO2    = sessions.reduce((s, r) => s + r.co2Kg, 0);

  document.getElementById('total-tokens').textContent  = fmtTokens(totalTokens);
  document.getElementById('total-energy').textContent  = fmtEnergy(totalEnergy);
  document.getElementById('total-co2').textContent     = fmtCO2(totalCO2);
  document.getElementById('total-sessions').textContent = `${sessions.length} session${sessions.length !== 1 ? 's' : ''}`;

  renderPlatformChart(sessions);
  renderTimelineChart(sessions);
  renderCompensation(totalEnergy, totalCO2);
  renderTable(sessions);
}

// ── Init ──────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get(['sessions'], data => {
    allSessions = data.sessions || [];
    renderAll(currentRange);
  });

  // Filter tabs
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentRange = tab.dataset.range;
      renderAll(currentRange);
    });
  });

  // Export buttons
  document.getElementById('btn-export-csv').addEventListener('click', () => {
    exportCSV(filterSessions(allSessions, currentRange));
  });
  document.getElementById('btn-export-json').addEventListener('click', () => {
    exportJSON(filterSessions(allSessions, currentRange));
  });

  // Clear data
  document.getElementById('btn-clear').addEventListener('click', () => {
    if (confirm('Clear all tracked data? This cannot be undone.')) {
      chrome.storage.local.remove(['sessions', 'dailyTotals'], () => {
        allSessions = [];
        renderAll(currentRange);
      });
    }
  });
});
