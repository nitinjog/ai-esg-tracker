'use strict';

const ENERGY_PER_1000_TOKENS_KWH = 0.003;
const CO2_PER_KWH_KG = 0.23;

const PLATFORM_LABELS = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  kimi: 'Kimi',
};

const COMPENSATION_TIPS = [
  (e, c) => `Turn off your AC for ${tip(((e / 1.5) * 60), 'min', 1)} to offset today's AI usage.`,
  (e, c) => `Switch off a 10W LED light for ${tip((e / 0.01), 'hr', 1)} to offset today's usage.`,
  (e, c) => `Plant ${tip((c / 0.06), 'tree', 2)} to absorb today's ~${fmt(c * 1000, 'g')} CO₂ over time.`,
  (e, c) => `Skip ${tip((c / 0.12), 'km', 1)} of car travel to offset today's CO₂ equivalent.`,
];

function tip(val, unit, dec) {
  const v = val.toFixed(dec);
  return `${v} ${unit}${parseFloat(v) !== 1 ? 's' : ''}`;
}

function fmt(val, unit) {
  return `${val.toFixed(2)}${unit}`;
}

function formatTokens(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000)    return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatEnergy(kwh) {
  if (kwh < 0.000001) return '< 0.001 µWh';
  if (kwh < 0.001)    return `${(kwh * 1000000).toFixed(2)} µWh`;
  if (kwh < 1)        return `${(kwh * 1000).toFixed(3)} Wh`;
  return `${kwh.toFixed(4)} kWh`;
}

function formatCO2(kg) {
  if (kg < 0.000001) return '< 0.001 µg';
  if (kg < 0.001)    return `${(kg * 1000000).toFixed(2)} µg`;
  if (kg < 1)        return `${(kg * 1000).toFixed(3)} g`;
  return `${kg.toFixed(4)} kg`;
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getTopPlatform(sessions, todayKey) {
  const counts = {};
  for (const s of sessions) {
    const day = new Date(s.timestamp).toISOString().slice(0, 10);
    if (day !== todayKey) continue;
    counts[s.platform] = (counts[s.platform] || 0) + s.totalTokens;
  }
  const entries = Object.entries(counts);
  if (!entries.length) return null;
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

function renderTip(energy, co2) {
  const dayOfWeek = new Date().getDay();
  const tipFn = COMPENSATION_TIPS[dayOfWeek % COMPENSATION_TIPS.length];
  return tipFn(energy, co2);
}

function render(todayTotals, sessions) {
  const today = getTodayKey();
  const { tokens = 0, energy = 0, co2 = 0 } = todayTotals;

  document.getElementById('stat-tokens').textContent = tokens > 0 ? formatTokens(tokens) : '0';
  document.getElementById('stat-energy').textContent = tokens > 0 ? formatEnergy(energy) : '—';
  document.getElementById('stat-co2').textContent    = tokens > 0 ? formatCO2(co2) : '—';

  const topPlatform = getTopPlatform(sessions, today);
  const platformRow = document.getElementById('top-platform-row');
  if (topPlatform) {
    document.getElementById('top-platform-name').textContent = PLATFORM_LABELS[topPlatform] || topPlatform;
    platformRow.style.display = 'flex';
  } else {
    platformRow.style.display = 'none';
  }

  const tipEl = document.getElementById('tip-text');
  if (tokens > 0) {
    tipEl.textContent = renderTip(energy, co2);
  } else {
    tipEl.textContent = 'Send a message on any AI platform to start tracking.';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const today = getTodayKey();

  chrome.storage.local.get(['sessions', 'dailyTotals'], data => {
    const sessions = data.sessions || [];
    const todayTotals = (data.dailyTotals || {})[today] || { tokens: 0, energy: 0, co2: 0 };
    render(todayTotals, sessions);
  });

  document.getElementById('btn-dashboard').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
    window.close();
  });

  document.getElementById('btn-clear').addEventListener('click', () => {
    if (confirm('Clear all tracked data? This cannot be undone.')) {
      chrome.storage.local.remove(['sessions', 'dailyTotals'], () => {
        chrome.action.setBadgeText({ text: '' });
        render({ tokens: 0, energy: 0, co2: 0 }, []);
      });
    }
  });
});
