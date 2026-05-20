'use strict';

function getAllSessions() {
  return new Promise(resolve => {
    chrome.storage.local.get(['sessions'], data => {
      resolve(data.sessions || []);
    });
  });
}

function appendSession(record) {
  return new Promise(resolve => {
    chrome.storage.local.get(['sessions', 'dailyTotals'], data => {
      const sessions = data.sessions || [];
      sessions.push(record);

      const dailyTotals = data.dailyTotals || {};
      const day = new Date(record.timestamp).toISOString().slice(0, 10);
      if (!dailyTotals[day]) dailyTotals[day] = { tokens: 0, energy: 0, co2: 0 };
      dailyTotals[day].tokens += record.totalTokens;
      dailyTotals[day].energy += record.energyKwh;
      dailyTotals[day].co2   += record.co2Kg;

      chrome.storage.local.set({ sessions, dailyTotals }, resolve);
    });
  });
}

function getDailyTotals() {
  return new Promise(resolve => {
    chrome.storage.local.get(['dailyTotals'], data => {
      resolve(data.dailyTotals || {});
    });
  });
}

function getTodayTotals() {
  return new Promise(resolve => {
    const today = new Date().toISOString().slice(0, 10);
    chrome.storage.local.get(['dailyTotals'], data => {
      const totals = (data.dailyTotals || {})[today] || { tokens: 0, energy: 0, co2: 0 };
      resolve(totals);
    });
  });
}

function clearAllData() {
  return new Promise(resolve => {
    chrome.storage.local.remove(['sessions', 'dailyTotals'], resolve);
  });
}
