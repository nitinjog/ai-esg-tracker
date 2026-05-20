# AI ESG Tracker

A browser extension for Chrome and Edge that tracks your token usage across AI chat platforms and estimates the environmental impact — then suggests practical ways to offset it.

---

## What It Does

Every time you use an AI chat tool, GPU servers consume electricity. This extension estimates how much, shows it on a live dashboard, and tells you exactly what you can do to compensate — like turning off your AC for a few minutes or planting a fraction of a tree.

**Tracked platforms:**
- ChatGPT (chatgpt.com)
- Claude (claude.ai)
- Gemini (gemini.google.com)
- DeepSeek (chat.deepseek.com)
- Kimi (kimi.moonshot.cn)

**Dashboard features:**
- Live token count badge on every AI site
- Extension popup: today's tokens, energy, CO₂, and a compensation tip
- Full dashboard: per-platform charts, timeline, session log, CSV/JSON export
- Dynamic compensation suggestions: AC off time, trees to plant, LED hours, car km avoided

**Privacy:** All data is stored locally in your browser only. No server, no account, no telemetry.

---

## Installation

This extension is not yet on the Chrome Web Store. Install it in developer mode in under a minute.

### Step 1 — Download

**Option A — Download ZIP (easiest):**
1. Click the green **Code** button on this page
2. Click **Download ZIP**
3. Extract the ZIP to any folder on your computer (e.g., `Documents/ai-esg-tracker`)

**Option B — Clone with git:**
```bash
git clone https://github.com/nitinjog/ai-esg-tracker.git
```

### Step 2 — Load in Chrome or Edge

1. Open your browser and go to:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
2. Enable **Developer mode** using the toggle in the top-right corner
3. Click **Load unpacked**
4. Select the folder you downloaded/extracted (the one that contains `manifest.json`)
5. The extension loads and a green icon appears in your toolbar

> **Note:** You may need to pin the extension by clicking the puzzle-piece icon in your toolbar and pinning "AI ESG Tracker".

### Step 3 — Use it

1. Go to any supported AI platform (ChatGPT, Claude, Gemini, etc.)
2. Send a message — the green token badge appears in the bottom-right corner of the page
3. Click the **AI ESG Tracker** icon in your toolbar to see today's usage summary
4. Click **View Full Dashboard** for detailed charts, history, and export options

---

## How Token Tracking Works

The extension intercepts network requests in the browser's main JavaScript context (using Chrome's `world: MAIN` content script API). It patches `window.fetch` before the page loads, reads the SSE streaming response, and estimates tokens from character count (approximately 1 token per 4 characters for English text).

No content from your conversations is stored — only token counts and metadata (platform name, timestamp, URL).

---

## Energy Estimates

All energy and CO₂ figures are **estimates** based on published research. The extension uses mid-range values; actual usage varies significantly by data center, model, and infrastructure.

| Constant | Value | Source |
|---|---|---|
| Energy per 1,000 tokens | 0.003 kWh | IEA 2024, Goldman Sachs 2024 |
| CO₂ per kWh | 0.23 kg | IEA 2023 global average grid intensity |
| Range in literature | 0.001–0.010 kWh/1k tokens | Patterson et al. 2021 |

**Research sources:**
- IEA (2024). *Electricity 2024: Analysis and Forecast to 2026.* International Energy Agency.
- Goldman Sachs Research (2024). *AI is set to drive 160% increase in data center power demand.*
- Patterson, D. et al. (2021). *Carbon and the Cloud: Energy and Policy Considerations for Deep Learning.*

---

## Compensation Calculations

| Action | Formula |
|---|---|
| Turn off AC | `(kWh / 1.5) × 60` minutes (1500W unit) |
| Plant trees | `CO₂_kg / 0.06` trees (~60g CO₂ absorbed per tree per day) |
| Switch off LED lights | `kWh / 0.01` hours (10W bulb) |
| Avoid car travel | `CO₂_kg / 0.12` km (120g CO₂/km average) |

---

## Project Structure

```
ai-esg-tracker/
├── manifest.json               Extension entry point (Manifest V3)
├── generate-icons.js           Run once to regenerate icons: node generate-icons.js
├── icons/                      Extension icons (16px, 48px, 128px)
├── background/
│   └── background.js           Service worker — stores sessions, updates badge
├── content/
│   ├── chatgpt.js              Fetch interceptor for ChatGPT
│   ├── claude.js               Fetch interceptor for Claude
│   ├── gemini.js               Fetch interceptor for Gemini
│   ├── deepseek.js             Fetch interceptor for DeepSeek
│   └── kimi.js                 Fetch interceptor for Kimi
├── badge/
│   └── badge.js                Live token badge injected on AI sites
├── utils/
│   ├── tokenizer.js            Token estimation helpers
│   ├── env-calc.js             Energy and CO₂ formulas
│   └── storage.js              chrome.storage.local helpers
├── popup/
│   ├── popup.html/css/js       Extension toolbar popup
└── dashboard/
    ├── dashboard.html/css/js   Full-page analytics dashboard
    └── chart.min.js            Chart.js v4 (vendored)
```

---

## Adding New AI Platforms

1. Create `content/newplatform.js` following the pattern in any existing content script
2. Add a `content_scripts` entry in `manifest.json` with the platform's domain
3. Add the domain to `host_permissions` in `manifest.json`
4. Add a color and label for the platform in `dashboard/dashboard.js` and `popup/popup.js`

---

## Rebuilding Icons

The icons are pre-built PNGs included in the repo. If you want to regenerate them (e.g., change the color), run:

```bash
node generate-icons.js
```

This requires Node.js and uses no npm packages — it writes PNGs directly using built-in `zlib` and `fs`.

---

## License

MIT — see [LICENSE](LICENSE).

---

## Contributing

Pull requests are welcome. For significant changes, please open an issue first to discuss the approach.

When adding a new platform, please include:
- The endpoint URL pattern you're intercepting
- The SSE/streaming format it uses
- A note in this README's supported platforms list
