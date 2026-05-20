'use strict';

// Energy calculation constants (mirrors utils/env-calc.js — duplicated to avoid import)
const ENERGY_PER_1000_TOKENS_KWH = 0.003;
const CO2_PER_KWH_KG = 0.23;

function calcEnergy(totalTokens) {
  return (totalTokens / 1000) * ENERGY_PER_1000_TOKENS_KWH;
}

function formatBadgeText(tokens) {
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1)}M`;
  if (tokens >= 1000)    return `${(tokens / 1000).toFixed(1)}k`;
  return String(tokens);
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

// In-memory dedup set; resets when service worker restarts (acceptable)
const seenSessions = new Set();

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: '#22c55e' });
  chrome.action.setBadgeText({ text: '' });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action !== 'tokenUpdate') return false;

  const { platform, inputTokens, outputTokens, totalTokens, sessionId, url, timestamp } = msg;

  // Dedup: skip if this exact session was already stored
  if (seenSessions.has(sessionId)) {
    sendResponse({ ok: true, deduped: true });
    return false;
  }
  seenSessions.add(sessionId);

  const energyKwh = calcEnergy(totalTokens);
  const co2Kg = energyKwh * CO2_PER_KWH_KG;

  const record = {
    sessionId,
    platform,
    timestamp: timestamp || Date.now(),
    inputTokens,
    outputTokens,
    totalTokens,
    energyKwh,
    co2Kg,
    url: url || '',
  };

  const today = getTodayKey();

  chrome.storage.local.get(['sessions', 'dailyTotals'], data => {
    const sessions = data.sessions || [];
    sessions.push(record);

    const dailyTotals = data.dailyTotals || {};
    if (!dailyTotals[today]) dailyTotals[today] = { tokens: 0, energy: 0, co2: 0 };
    dailyTotals[today].tokens += totalTokens;
    dailyTotals[today].energy += energyKwh;
    dailyTotals[today].co2   += co2Kg;

    chrome.storage.local.set({ sessions, dailyTotals }, () => {
      // Update extension icon badge with today's total
      const todayTotal = dailyTotals[today].tokens;
      chrome.action.setBadgeText({ text: formatBadgeText(todayTotal) });
    });
  });

  sendResponse({ ok: true });
  return false;
});
