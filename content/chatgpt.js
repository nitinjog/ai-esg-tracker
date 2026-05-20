// Runs at document_start in world: MAIN
// Patches window.fetch to intercept ChatGPT SSE conversation streams
// Works on both chatgpt.com and chat.openai.com
(function patchChatGPT() {
  const PLATFORM = 'chatgpt';
  const CHARS_PER_TOKEN = 4.0;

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

  function parseSSEChunk(line) {
    if (!line.startsWith('data: ')) return null;
    const raw = line.slice(6).trim();
    if (raw === '[DONE]') return '[DONE]';
    try { return JSON.parse(raw); } catch { return null; }
  }

  // Extract only the delta text from a chunk — never the full accumulated text
  function extractDelta(parsed) {
    if (!parsed || parsed === '[DONE]') return '';

    // Format A: {"v": "delta text"} — ChatGPT web interface
    if (typeof parsed.v === 'string') return parsed.v;

    // Format B: OpenAI API format {"choices":[{"delta":{"content":"text"}}]}
    if (parsed.choices && parsed.choices[0]) {
      const delta = parsed.choices[0].delta;
      if (delta && typeof delta.content === 'string') return delta.content;
    }

    // NOTE: We intentionally skip parsed.message.content.parts because it
    // contains the full accumulated text (not a delta) and would double-count.
    return '';
  }

  async function readStream(stream, inputTokens, url) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let outputChars = 0;
    const sessionId = 'cg-' + Date.now() + '-' + Math.random().toString(36).slice(2);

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
          outputChars += extractDelta(parsed).length;
        }
      }
      // Stream ended without [DONE] — still report if we got output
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

    // Match both chatgpt.com and chat.openai.com conversation endpoints
    const isConversation =
      url.includes('/backend-api/conversation') ||
      url.includes('/backend-anon/conversation') ||
      url.includes('/backend-api/f/') ||   // newer ChatGPT endpoint variants
      (url.includes('chatgpt.com') && url.includes('/conversation'));

    if (!isConversation) return originalFetch.call(this, input, init);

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

  console.debug('[ESG] ChatGPT tracker active on', location.hostname);
})();
