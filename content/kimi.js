// Runs at document_start in world: MAIN
// Patches window.fetch to intercept Kimi (Moonshot AI) SSE streams
(function patchKimi() {
  const PLATFORM = 'kimi';
  const CHARS_PER_TOKEN = 4.0;

  function estimateTokens(text) {
    return text ? Math.max(1, Math.round(text.length / CHARS_PER_TOKEN)) : 0;
  }

  function extractInputText(bodyStr) {
    try {
      const body = JSON.parse(bodyStr);
      if (body.messages) {
        return body.messages.map(m => typeof m.content === 'string' ? m.content : '').join('\n');
      }
      if (body.content) return typeof body.content === 'string' ? body.content : '';
      return '';
    } catch {
      return bodyStr || '';
    }
  }

  function parseSSELine(line) {
    if (line.startsWith('data:')) {
      try { return JSON.parse(line.slice(5).trim()); } catch { return null; }
    }
    return null;
  }

  async function readStream(stream, inputTokens, url) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let outputChars = 0;
    const sessionId = 'km-' + Date.now() + '-' + Math.random().toString(36).slice(2);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const parsed = parseSSELine(line.trim());
          if (!parsed) continue;

          // Kimi uses event types: 'cmpl' for content, 'all_done' for end
          if (parsed.event === 'cmpl' && parsed.text) {
            outputChars += parsed.text.length;
          } else if (parsed.event === 'all_done' || parsed.event === 'done') {
            const outputTokens = Math.max(1, Math.round(outputChars / CHARS_PER_TOKEN));
            window.postMessage({
              type: 'ESG_TOKENS',
              platform: PLATFORM,
              inputTokens,
              outputTokens,
              sessionId,
              url,
            }, '*');
            return;
          }

          // OpenAI-compatible fallback
          if (parsed.choices && parsed.choices[0]) {
            const delta = parsed.choices[0].delta;
            if (delta && delta.content) outputChars += delta.content.length;
            if (parsed.choices[0].finish_reason === 'stop') {
              const outputTokens = Math.max(1, Math.round(outputChars / CHARS_PER_TOKEN));
              window.postMessage({
                type: 'ESG_TOKENS',
                platform: PLATFORM,
                inputTokens,
                outputTokens,
                sessionId,
                url,
              }, '*');
              return;
            }
          }
        }
      }
    } catch {
      // Never break page functionality
    }
  }

  const originalFetch = window.fetch;
  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';

    if (!url.includes('/completion/stream') && !url.includes('/chat/completions')) {
      return originalFetch.call(this, input, init);
    }

    const bodyStr = init && init.body ? (typeof init.body === 'string' ? init.body : '') : '';
    const inputText = extractInputText(bodyStr);
    const inputTokens = estimateTokens(inputText);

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
})();
