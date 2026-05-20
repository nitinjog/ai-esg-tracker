// Runs at document_idle in world: ISOLATED
// Receives ESG_TOKENS postMessage from MAIN-world content scripts
// Updates floating badge DOM and relays to service worker via chrome.runtime

(function initBadge() {
  let sessionTokens = 0;
  let badgeEl = null;

  function createBadge() {
    if (document.getElementById('esg-tracker-badge')) return;

    badgeEl = document.createElement('div');
    badgeEl.id = 'esg-tracker-badge';
    badgeEl.setAttribute('aria-label', 'AI ESG Tracker — session token count');
    badgeEl.style.cssText = [
      'position: fixed',
      'bottom: 20px',
      'right: 20px',
      'z-index: 2147483647',
      'background: #22c55e',
      'color: #fff',
      'font-family: system-ui, -apple-system, sans-serif',
      'font-size: 12px',
      'font-weight: 600',
      'padding: 4px 10px',
      'border-radius: 999px',
      'box-shadow: 0 2px 8px rgba(0,0,0,0.2)',
      'cursor: default',
      'user-select: none',
      'transition: opacity 0.2s',
      'opacity: 0.85',
      'line-height: 1.5',
      'pointer-events: none',
    ].join(';');
    badgeEl.textContent = '0 tokens';

    document.body.appendChild(badgeEl);
  }

  function formatTokens(n) {
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000)    return `${(n / 1000).toFixed(1)}k`;
    return String(n);
  }

  function updateBadge(total) {
    if (!badgeEl) return;
    badgeEl.textContent = `~${formatTokens(total)} tokens`;
  }

  window.addEventListener('message', event => {
    if (!event.data || event.data.type !== 'ESG_TOKENS') return;

    const { platform, inputTokens, outputTokens, sessionId, url } = event.data;
    const totalTokens = (inputTokens || 0) + (outputTokens || 0);
    sessionTokens += totalTokens;
    updateBadge(sessionTokens);

    // Relay to service worker
    try {
      chrome.runtime.sendMessage({
        action: 'tokenUpdate',
        platform,
        inputTokens: inputTokens || 0,
        outputTokens: outputTokens || 0,
        totalTokens,
        sessionId,
        url: url || window.location.href,
        timestamp: Date.now(),
      });
    } catch {
      // Service worker may be inactive; message will be lost but storage is persistent
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createBadge);
  } else {
    createBadge();
  }
})();
