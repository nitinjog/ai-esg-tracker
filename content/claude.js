// Runs at document_start in world: MAIN
// Patches window.fetch to intercept Claude.ai SSE message streams
(function patchClaude() {
  const PLATFORM = 'claude';
  const CHARS_PER_TOKEN = 3.8;

  function estimateTokens(text) {
    return text ? Math.max(1, Math.round(text.length / CHARS_PER_TOKEN)) : 0;
  }

  function getBodyStr(body) {
    if (!body) return '';
    if (typeof body === 'string') return body;
    if (body instanceof Uint8Array) return new TextDecoder().decode(body);
    if (body instanceof ArrayBuffer) return new TextDecoder().decode(body);
    return '';
  }

  function extractInputText(bodyStr) {
    try {
      const body = JSON.parse(bodyStr);
      if (!body.messages) return bodyStr;
      return body.messages.map(m => {
        if (typeof m.content === 'string') return m.content;
        if (Array.isArray(m.content)) return m.content.map(p => p.text || '').join('');
        return '';
      }).join('\n');
    } catch {
      return bodyStr || '';
    }
  }

  function parseSSELine(line) {
    if (line.startsWith('data: ')) {
      try { return JSON.parse(line.slice(6)); } catch { return null; }
    }
    return null;
  }

  async function readStream(stream, inputTokens, url) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let outputChars = 0;
    const sessionId = 'cl-' + Date.now() + '-' + Math.random().toString(36).slice(2);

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

          if (parsed.type === 'content_block_delta' && parsed.delta) {
            if (parsed.delta.type === 'text_delta' && parsed.delta.text) {
              outputChars += parsed.delta.text.length;
            }
          }

          // message_delta carries actual token counts from Claude's API — use them if present
          if (parsed.type === 'message_delta' && parsed.usage && parsed.usage.output_tokens) {
            window.postMessage({
              type: 'ESG_TOKENS',
              platform: PLATFORM,
              inputTokens: (parsed.usage.input_tokens) || inputTokens,
              outputTokens: parsed.usage.output_tokens,
              sessionId,
              url,
            }, '*');
            return;
          }

          if (parsed.type === 'message_stop') {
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
      // Stream ended without message_stop
      if (outputChars > 0) {
        const outputTokens = Math.max(1, Math.round(outputChars / CHARS_PER_TOKEN));
        window.postMessage({
          type: 'ESG_TOKENS',
          platform: PLATFORM,
          inputTokens,
          outputTokens,
          sessionId,
          url,
        }, '*');
      }
    } catch {
      // Never break page functionality
    }
  }

  const originalFetch = window.fetch;
  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = (init && init.method || 'GET').toUpperCase();

    // Only intercept POST requests — GET/HEAD calls are not chat completions
    if (method !== 'POST') return originalFetch.call(this, input, init);

    // Match Claude.ai conversation/completion endpoints.
    // Endpoint formats seen: /api/organizations/{id}/chat_conversations/{id}/completion
    //                        /api/append_message  (older)
    //                        /api/organizations/{id}/projects/{id}/chat_conversations/{id}/completion
    const isClaudeMsg =
      url.includes('/chat_conversations/') ||
      url.includes('/api/organizations/') ||
      url.includes('/api/append_message');

    if (!isClaudeMsg) return originalFetch.call(this, input, init);

    const bodyStr = getBodyStr(init && init.body);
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

  console.debug('[ESG] Claude tracker active');
})();
