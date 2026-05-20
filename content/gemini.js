// Runs at document_start in world: MAIN
// Patches window.fetch to intercept Gemini streaming JSON responses
// Gemini uses newline-delimited JSON arrays (not standard SSE)
(function patchGemini() {
  const PLATFORM = 'gemini';
  const CHARS_PER_TOKEN = 4.1;

  function estimateTokens(text) {
    return text ? Math.max(1, Math.round(text.length / CHARS_PER_TOKEN)) : 0;
  }

  function extractTextFromContents(contents) {
    if (!Array.isArray(contents)) return '';
    return contents.map(c => {
      if (!c.parts) return '';
      return c.parts.map(p => p.text || '').join('');
    }).join('\n');
  }

  function extractInputText(bodyStr) {
    try {
      const body = JSON.parse(bodyStr);
      if (body.contents) return extractTextFromContents(body.contents);
      return '';
    } catch {
      return bodyStr || '';
    }
  }

  function extractOutputText(chunk) {
    try {
      if (chunk.candidates && chunk.candidates[0]) {
        const content = chunk.candidates[0].content;
        if (content && content.parts) {
          return content.parts.map(p => p.text || '').join('');
        }
      }
      return '';
    } catch {
      return '';
    }
  }

  async function readStream(stream, inputTokens, url) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let outputChars = 0;
    const sessionId = 'gm-' + Date.now() + '-' + Math.random().toString(36).slice(2);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Gemini streams newline-delimited JSON; try to parse complete objects
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === '[' || trimmed === ']' || trimmed === ',') continue;
          // Strip leading comma if inside a JSON array stream
          const jsonStr = trimmed.replace(/^,/, '');
          try {
            const parsed = JSON.parse(jsonStr);
            outputChars += extractOutputText(parsed).length;

            // Gemini may include usageMetadata in the final chunk
            if (parsed.usageMetadata) {
              window.postMessage({
                type: 'ESG_TOKENS',
                platform: PLATFORM,
                inputTokens: parsed.usageMetadata.promptTokenCount || inputTokens,
                outputTokens: parsed.usageMetadata.candidatesTokenCount || Math.round(outputChars / CHARS_PER_TOKEN),
                sessionId,
                url,
              }, '*');
              return;
            }
          } catch {
            // Partial JSON line, continue accumulating
          }
        }
      }

      // Stream ended without usageMetadata — use estimates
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

    const isGeminiStream = (
      url.includes('generativelanguage.googleapis.com') ||
      url.includes('/$rpc/google.ai') ||
      (url.includes('gemini.google.com') && url.includes('generate'))
    );
    if (!isGeminiStream) return originalFetch.call(this, input, init);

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
