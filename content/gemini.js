// Runs at document_start in world: MAIN
// Two-strategy Gemini tracker:
// 1. fetch interception covering generativelanguage API + internal BardChatUi endpoints
// 2. DOM MutationObserver fallback for any endpoints we miss (batchexecute, gRPC-Web, etc.)
(function patchGemini() {
  const PLATFORM = 'gemini';
  const CHARS_PER_TOKEN = 4.1;

  // Shared timestamp: prevents DOM observer from double-counting when fetch already fired
  let lastFetchPost = 0;

  function estimateTokens(text) {
    return text ? Math.max(1, Math.round(text.length / CHARS_PER_TOKEN)) : 0;
  }

  function extractInputText(bodyStr) {
    if (!bodyStr) return '';
    try {
      const body = JSON.parse(bodyStr);
      if (body.contents) {
        return body.contents.map(c => {
          if (!c.parts) return '';
          return c.parts.map(p => p.text || '').join('');
        }).join('\n');
      }
      return bodyStr;
    } catch {
      return bodyStr;
    }
  }

  function extractChunk(line) {
    const trimmed = line.trim().replace(/^,/, '');
    if (!trimmed || trimmed === '[' || trimmed === ']') return { text: '', usage: null };
    try {
      const parsed = JSON.parse(trimmed);
      let text = '';
      if (parsed.candidates && parsed.candidates[0]) {
        const content = parsed.candidates[0].content;
        if (content && content.parts) {
          text = content.parts.map(p => p.text || '').join('');
        }
      }
      return { text, usage: parsed.usageMetadata || null };
    } catch {
      return { text: '', usage: null };
    }
  }

  async function readStream(stream, inputTokens, url) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let outputChars = 0;
    let usageMeta = null;
    const sessionId = 'gm-' + Date.now() + '-' + Math.random().toString(36).slice(2);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const { text, usage } = extractChunk(line);
          outputChars += text.length;
          if (usage) usageMeta = usage;
        }
      }

      let finalInput = inputTokens;
      let finalOutput;
      if (usageMeta) {
        finalInput = usageMeta.promptTokenCount || inputTokens;
        finalOutput = usageMeta.candidatesTokenCount || Math.max(1, Math.round(outputChars / CHARS_PER_TOKEN));
      } else {
        finalOutput = outputChars > 0 ? Math.max(1, Math.round(outputChars / CHARS_PER_TOKEN)) : 0;
      }

      if (finalOutput > 0) {
        lastFetchPost = Date.now();
        window.postMessage({
          type: 'ESG_TOKENS',
          platform: PLATFORM,
          inputTokens: finalInput,
          outputTokens: finalOutput,
          sessionId,
          url,
        }, '*');
      }
    } catch {
      // Never break page functionality
    }
  }

  // ── Strategy 1: fetch interception ──────────────────────────────────────────

  const originalFetch = window.fetch;
  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = ((init && init.method) || 'GET').toUpperCase();

    if (method !== 'POST') return originalFetch.call(this, input, init);

    // Cover:
    //   generativelanguage.googleapis.com  — public Gemini API (AI Studio etc.)
    //   /$rpc/google.ai                    — gRPC-Web transcoded endpoint
    //   /_/BardChatUi/data/batchexecute    — Gemini web UI (primary internal endpoint)
    //   gemini.google.com + /api/ or /generate or /stream — any web-UI REST paths
    const isGemini = (
      url.includes('generativelanguage.googleapis.com') ||
      url.includes('/$rpc/google.ai') ||
      url.includes('/_/BardChatUi/') ||
      (url.includes('gemini.google.com') && (
        url.includes('/api/') ||
        url.includes('generate') ||
        url.includes('batchexecute') ||
        url.includes('stream')
      ))
    );

    if (!isGemini) return originalFetch.call(this, input, init);

    const bodyRaw = init && init.body;
    const bodyStr = typeof bodyRaw === 'string' ? bodyRaw
      : bodyRaw instanceof Uint8Array ? new TextDecoder().decode(bodyRaw)
      : bodyRaw instanceof ArrayBuffer ? new TextDecoder().decode(bodyRaw)
      : '';

    const inputText = extractInputText(bodyStr);
    const inputTokens = estimateTokens(inputText || bodyStr);

    const response = await originalFetch.call(this, input, init);
    if (!response.body) return response;

    const [streamForPage, streamForUs] = response.body.tee();
    readStream(streamForUs, inputTokens, url);

    return new Response(streamForPage, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };

  // ── Strategy 2: DOM observer fallback ───────────────────────────────────────
  // Reads directly from rendered response text — works regardless of API format
  // (batchexecute binary, gRPC-Web protobuf, etc.)

  function setupDomObserver() {
    let activeSession = null;
    let activeText = '';
    let settleTimer = null;

    function flush() {
      if (!activeSession || !activeText) return;
      // Fetch already handled this response — skip to avoid double-counting
      if (Date.now() - lastFetchPost < 5000) {
        activeSession = null;
        activeText = '';
        return;
      }
      const outputTokens = estimateTokens(activeText);
      if (outputTokens < 5) {
        activeSession = null;
        activeText = '';
        return;
      }
      lastFetchPost = Date.now();
      window.postMessage({
        type: 'ESG_TOKENS',
        platform: PLATFORM,
        // Rough input estimate: typically ~25% of output length for chat
        inputTokens: Math.max(1, Math.round(outputTokens * 0.25)),
        outputTokens,
        sessionId: activeSession,
        url: location.href,
      }, '*');
      activeSession = null;
      activeText = '';
    }

    const observer = new MutationObserver(() => {
      // Gemini renders model responses in <model-response> custom elements.
      // Try a range of selectors that have been used across Gemini UI versions.
      const selectors = [
        'model-response',
        '.model-response-text',
        '[data-response-index]',
        'message-content[model]',
        '[class*="ModelResponse"]',
        '[class*="model-response"]',
        '.response-container',
      ];

      let responseEl = null;
      for (const sel of selectors) {
        const els = document.querySelectorAll(sel);
        if (els.length) { responseEl = els[els.length - 1]; break; }
      }
      if (!responseEl) return;

      const text = (responseEl.innerText || responseEl.textContent || '').trim();
      if (!text || text.length <= activeText.length) return;

      if (!activeSession) {
        activeSession = 'gm-dom-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      }
      activeText = text;
      clearTimeout(settleTimer);
      // Fire 2.5 s after text stops growing — indicates streaming has finished
      settleTimer = setTimeout(flush, 2500);
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupDomObserver);
  } else {
    setupDomObserver();
  }

  console.debug('[ESG] Gemini tracker active');
})();
