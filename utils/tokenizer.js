'use strict';

const CHARS_PER_TOKEN = {
  chatgpt:  4.0,
  claude:   3.8,
  gemini:   4.1,
  deepseek: 4.0,
  kimi:     4.0,
  default:  4.0,
};

function estimateTokens(text, platform) {
  if (!text || typeof text !== 'string') return 0;
  const ratio = CHARS_PER_TOKEN[platform] || CHARS_PER_TOKEN.default;
  return Math.max(1, Math.round(text.length / ratio));
}

function estimateTokensFromMessages(messages, platform) {
  if (!Array.isArray(messages)) return 0;
  let total = 0;
  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      total += estimateTokens(msg.content, platform);
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part && typeof part.text === 'string') {
          total += estimateTokens(part.text, platform);
        }
      }
    }
  }
  return total;
}

function generateSessionId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

if (typeof module !== 'undefined') {
  module.exports = { estimateTokens, estimateTokensFromMessages, generateSessionId };
}
