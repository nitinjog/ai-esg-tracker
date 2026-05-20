// Runs at document_start in world: MAIN
// Patches window.fetch to intercept DeepSeek SSE streams (OpenAI-compatible format)
(function patchDeepSeek() {
  const PLATFORM = 'deepseek';
  const CHARS_PER_TOKEN = 4.0;

  function estimateTokens(text) {
    return text ? Math.max(1, Math.round(text.length / CHARS_PER_TOKEN)) : 0;
  }

  function extractInputText(bodyStr) {
    try {
      const body = JSON.parse(bodyStr);
      if (!body.messages) return '';
      return body.messages.map(m => typeof m.content === 'string' ? m.content : '').join('\n');
    } catch {
      return bodyStr || '';
    }
  }

  function parseSSEChunk(line) {
    if (!line.startsWith('data: ')) return null;
    const raw = line.slice(6).trim();
    if (raw === '[DONE]') return '[DONE]';
    try { return JSON.parse(raw); } catch { return null; }
  }

  async function readStream(stream, inputTokens, url) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let outputChars = 0;
    const sessionId = 'ds-' + Date.now() + '-' + Math.random().toString(36).slice(2);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const parsed = parseSSEChunk(line.trim());
          if (parsed === '[DONE]') {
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
          if (parsed && parsed.choices && parsed.choices[0]) {
            const delta = parsed.choices[0].delta;
            if (delta && delta.content) outputChars += delta.content.length;
            // If usage info is provided in the final chunk
            if (parsed.usage) {
              window.postMessage({
                type: 'ESG_TOKENS',
                platform: PLATFORM,
                inputTokens: parsed.usage.prompt_tokens || inputTokens,
                outputTokens: parsed.usage.completion_tokens || Math.round(outputChars / CHARS_PER_TOKEN),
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

    if (!url.includes('/chat/completions') && !url.includes('/api/chat')) {
      return originalFetch.call(this, input, init);
    }

    const method = (init && init.method || '').toUpperCase();
    if (method && method !== 'POST') return originalFetch.call(this, input, init);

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
