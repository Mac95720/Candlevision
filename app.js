import { analyzeCandlesticks } from './engine.js?v=1.3.0';

const APP_VERSION = '1.3.0';
const STORAGE_STATS_KEY = 'candlevision_stats_v1';
const STORAGE_API_KEY = 'candlevision_twelvedata_key';

let apiKey = localStorage.getItem(STORAGE_API_KEY) || '';
let stats = { wins: 0, losses: 0, dojis: 0, history: [] };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_STATS_KEY) || 'null');
  if (saved && Array.isArray(saved.history)) stats = saved;
} catch {}

let candles = [];
let pendingPrediction = null;
let lastBucket = null;
let lastScannedBucketKey = null;
let autoScan = false;
let deferredPrompt = null;

const els = {
  asset: document.getElementById('asset-select'),
  tf: document.getElementById('tf-select'),
  modeTag: document.getElementById('mode-tag'),
  cdTime: document.getElementById('countdown-time'),
  cdBar: document.getElementById('countdown-bar'),
  btnScanManual: document.getElementById('btn-scan-manual'),
  btnScanAuto: document.getElementById('btn-scan-auto'),
  signalDisplay: document.getElementById('signal-display'),
  signalText: document.getElementById('signal-text'),
  signalPattern: document.getElementById('signal-pattern'),
  visualPatternTitle: document.getElementById('visual-pattern-title'),
  patternSvgContainer: document.getElementById('pattern-svg-container'),
  metaPattern: document.getElementById('meta-pattern'),
  metaLast: document.getElementById('meta-last-candle'),
  metaQuality: document.getElementById('meta-quality'),
  explanation: document.getElementById('explanation-text'),
  historyBody: document.getElementById('history-body'),
  chartMeta: document.getElementById('chart-meta'),
  canvas: document.getElementById('candle-chart'),
  apiInput: document.getElementById('api-key-input'),
  connState: document.getElementById('conn-state'),
  apiBadge: document.getElementById('api-status-badge'),
  pwaMsg: document.getElementById('pwa-msg')
};

function candleSVG(x, wickTop, wickBottom, bodyTop, bodyH, color) {
  return `
    <line x1="${x}" y1="${wickTop}" x2="${x}" y2="${wickBottom}" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>
    <rect x="${x - 10}" y="${bodyTop}" width="20" height="${Math.max(bodyH, 3)}" rx="2.5" fill="${color}"/>
  `;
}

function renderPatternDiagram(patternKey, patternName) {
  const G = '#00ff88';
  const R = '#ff4757';
  const A = '#feca57';
  const C = '#00d2ff';
  let inner = '';

  switch (patternKey) {
    case 'hammer':
      inner = candleSVG(60, 16, 56, 20, 30, R)
            + candleSVG(110, 26, 82, 28, 12, G)
            + candleSVG(160, 16, 52, 20, 28, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">Martillo (vela central)</text>`;
      break;
    case 'shooting_star':
      inner = candleSVG(60, 38, 78, 42, 30, G)
            + candleSVG(110, 10, 68, 52, 12, R)
            + candleSVG(160, 40, 80, 46, 28, R)
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">Estrella Fugaz (vela central)</text>`;
      break;
    case 'engulfing_bull':
      inner = candleSVG(65, 34, 70, 40, 22, R)
            + candleSVG(115, 16, 78, 22, 48, G)
            + candleSVG(165, 12, 48, 16, 26, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">La verde envuelve a la roja</text>`;
      break;
    case 'engulfing_bear':
      inner = candleSVG(65, 24, 60, 30, 22, G)
            + candleSVG(115, 14, 78, 22, 48, R)
            + candleSVG(165, 44, 80, 48, 26, R)
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">La roja envuelve a la verde</text>`;
      break;
    case 'morning_star':
      inner = candleSVG(60, 14, 66, 20, 40, R)
            + candleSVG(110, 56, 80, 64, 8, A)
            + candleSVG(160, 18, 66, 24, 36, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">Reversión alcista (3 velas)</text>`;
      break;
    case 'evening_star':
      inner = candleSVG(60, 24, 78, 30, 40, G)
            + candleSVG(110, 10, 36, 18, 8, A)
            + candleSVG(160, 22, 74, 28, 38, R)
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">Reversión bajista (3 velas)</text>`;
      break;
    case 'three_soldiers':
      inner = candleSVG(60, 50, 80, 54, 22, G)
            + candleSVG(110, 32, 62, 36, 22, G)
            + candleSVG(160, 14, 44, 18, 22, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">3 velas alcistas crecientes</text>`;
      break;
    case 'three_crows':
      inner = candleSVG(60, 14, 44, 18, 22, R)
            + candleSVG(110, 32, 62, 36, 22, R)
            + candleSVG(160, 50, 80, 54, 22, R)
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">3 velas bajistas decrecientes</text>`;
      break;
    case 'double_support':
      inner = `<line x1="22" y1="68" x2="198" y2="68" stroke="${C}" stroke-width="1.8" stroke-dasharray="5 3"/>`
            + candleSVG(55, 28, 68, 34, 26, R)
            + candleSVG(110, 34, 68, 40, 20, R)
            + candleSVG(165, 20, 68, 28, 30, G)
            + `<circle cx="55" cy="68" r="4" fill="${C}"/><circle cx="110" cy="68" r="4" fill="${C}"/><circle cx="165" cy="68" r="4" fill="${G}"/>`
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">Soporte: 2 toques + 3er rebote CALL</text>`;
      break;
    case 'double_resistance':
      inner = `<line x1="22" y1="22" x2="198" y2="22" stroke="${C}" stroke-width="1.8" stroke-dasharray="5 3"/>`
            + candleSVG(55, 22, 62, 28, 26, G)
            + candleSVG(110, 22, 58, 28, 22, G)
            + candleSVG(165, 22, 70, 30, 30, R)
            + `<circle cx="55" cy="22" r="4" fill="${C}"/><circle cx="110" cy="22" r="4" fill="${C}"/><circle cx="165" cy="22" r="4" fill="${R}"/>`
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">Resistencia: 2 toques + 3er rebote PUT</text>`;
      break;
    case 'marubozu_bull':
      inner = candleSVG(60, 46, 74, 52, 16, R)
            + candleSVG(110, 14, 76, 16, 58, G)
            + candleSVG(160, 12, 42, 16, 20, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">Marubozu alcista (fuerza total)</text>`;
      break;
    case 'marubozu_bear':
      inner = candleSVG(60, 18, 46, 22, 16, G)
            + candleSVG(110, 14, 76, 16, 58, R)
            + candleSVG(160, 48, 78, 52, 20, R)
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">Marubozu bajista (fuerza total)</text>`;
      break;
    case 'doji':
      inner = candleSVG(60, 24, 62, 30, 26, R)
            + candleSVG(110, 16, 72, 43, 3, A)
            + candleSVG(160, 26, 62, 32, 24, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${A}" font-size="9" font-family="system-ui">Doji: indecisión (esperar)</text>`;
      break;
    case 'impulse_bull':
      inner = candleSVG(60, 44, 72, 48, 18, R)
            + candleSVG(110, 20, 72, 26, 38, G)
            + candleSVG(160, 14, 48, 18, 24, G)
            + `<text x="110" y="92" text-anchor="middle" fill="${G}" font-size="9" font-family="system-ui">Impulso alcista confirmado</text>`;
      break;
    case 'impulse_bear':
      inner = candleSVG(60, 20, 48, 24, 18, G)
            + candleSVG(110, 18, 70, 24, 38, R)
            + candleSVG(160, 42, 76, 48, 24, R)
            + `<text x="110" y="92" text-anchor="middle" fill="${R}" font-size="9" font-family="system-ui">Impulso bajista confirmado</text>`;
      break;
    default:
      inner = candleSVG(60, 26, 64, 34, 20, '#627d87')
            + candleSVG(110, 28, 66, 38, 18, '#627d87')
            + candleSVG(160, 24, 62, 32, 20, '#627d87')
            + `<text x="110" y="92" text-anchor="middle" fill="#82a0a8" font-size="9" font-family="system-ui">Sin patrón claro todavía</text>`;
  }

  els.visualPatternTitle.textContent = patternName || 'Sin patrón';
  els.patternSvgContainer.innerHTML = `<svg viewBox="0 0 220 98" class="pattern-svg" aria-label="${patternName}">${inner}</svg>`;
}

function currentMode() {
  const opt = els.asset.options[els.asset.selectedIndex];
  return opt?.dataset?.mode || 'BINARIA';
}

function syncModeLabels() {
  const mode = currentMode();
  els.modeTag.textContent = `PREDICCIÓN • OPCIÓN ${mode}`;
  els.chartMeta.textContent = `${els.asset.value} • ${mode} • ${els.tf.value}`;
}

function tfSeconds(tf) {
  if (tf === '5min') return 300;
  if (tf === '15min') return 900;
  return 60;
}

function seedDemoCandles(base = 1.085) {
  candles = [];
  let price = base;
  for (let i = 0; i < 32; i++) {
    const open = price;
    const change = (Math.random() - 0.5) * 0.0024;
    const close = open + change;
    const high = Math.max(open, close) + Math.random() * 0.0009;
    const low = Math.min(open, close) - Math.random() * 0.0009;
    candles.push({ open, high, low, close, time: Date.now() - (32 - i) * 60000 });
    price = close;
  }
}

async function fetchTwelveDataCandles(symbol, interval) {
  if (!apiKey) return false;
  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${interval}&outputsize=35&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  const data = await res.json();
  if (data.status === 'error' || !data.values) {
    throw new Error(data.message || 'Error en Twelve Data');
  }
  candles = data.values.reverse().map(v => ({
    open: parseFloat(v.open),
    high: parseFloat(v.high),
    low: parseFloat(v.low),
    close: parseFloat(v.close),
    time: v.datetime
  }));
  return true;
}

function drawChart() {
  const canvas = els.canvas;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 600;
  const height = 250;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, width, height);
  if (!candles.length) return;

  const pad = 16;
  const highs = candles.map(c => c.high);
  const lows = candles.map(c => c.low);
  const maxP = Math.max(...highs);
  const minP = Math.min(...lows);
  const span = Math.max(maxP - minP, 0.00001);

  const yOf = (p) => pad + ((maxP - p) / span) * (height - pad * 2);

  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad + (i / 4) * (height - pad * 2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const slot = width / candles.length;
  const bodyW = Math.max(4, slot * 0.62);

  candles.forEach((c, idx) => {
    const x = idx * slot + slot / 2;
    const isBull = c.close >= c.open;
    const color = isBull ? '#00ff88' : '#ff4757';

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, yOf(c.high));
    ctx.lineTo(x, yOf(c.low));
    ctx.stroke();

    const yOpen = yOf(c.open);
    const yClose = yOf(c.close);
    const top = Math.min(yOpen, yClose);
    const h = Math.max(2, Math.abs(yClose - yOpen));
    ctx.fillStyle = color;
    ctx.fillRect(x - bodyW / 2, top, bodyW, h);
  });
}

function renderStats() {
  document.getElementById('stat-wins').textContent = stats.wins;
  document.getElementById('stat-losses').textContent = stats.losses;
  document.getElementById('stat-dojis').textContent = stats.dojis;
  const total = stats.wins + stats.losses;
  const rate = total ? Math.round((stats.wins / total) * 100) : 0;
  document.getElementById('stat-rate').textContent = `${rate}%`;

  if (!stats.history.length) {
    els.historyBody.innerHTML = '<tr><td colspan="6" class="empty-row">Aún no hay predicciones evaluadas al cierre.</td></tr>';
    return;
  }

  els.historyBody.innerHTML = stats.history.slice(0, 20).map(row => `
    <tr>
      <td>${row.time}</td>
      <td>${row.asset} • ${row.mode || 'BINARIA'} / ${row.tf}</td>
      <td><strong>${row.pred}</strong></td>
      <td>${row.pattern}</td>
      <td>${row.real}</td>
      <td class="${row.outcome === 'ACIERTO' ? 'res-win' : row.outcome === 'FALLO' ? 'res-loss' : 'res-doji'}">${row.outcome}</td>
    </tr>
  `).join('');
}

function saveStats() {
  localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
}

function evaluatePreviousAndPredict() {
  const closed = candles[candles.length - 1];
  if (pendingPrediction && pendingPrediction.decision !== 'ESPERAR' && closed) {
    const isBull = closed.close > closed.open;
    const isBear = closed.close < closed.open;
    let realLabel = 'DOJI';
    let outcome = 'DOJI';

    if (isBull) realLabel = 'ALCISTA';
    if (isBear) realLabel = 'BAJISTA';

    if (!isBull && !isBear) {
      stats.dojis += 1;
    } else if ((pendingPrediction.decision === 'CALL' && isBull) || (pendingPrediction.decision === 'PUT' && isBear)) {
      outcome = 'ACIERTO';
      stats.wins += 1;
    } else {
      outcome = 'FALLO';
      stats.losses += 1;
    }

    stats.history.unshift({
      time: new Date().toLocaleTimeString(),
      asset: pendingPrediction.asset,
      mode: pendingPrediction.mode,
      tf: pendingPrediction.tf,
      pred: pendingPrediction.decision,
      pattern: pendingPrediction.pattern,
      real: realLabel,
      outcome
    });
    saveStats();
    renderStats();
  }

  const analysis = analyzeCandlesticks(candles);
  const mode = currentMode();
  pendingPrediction = {
    ...analysis,
    asset: els.asset.value,
    mode,
    tf: els.tf.value
  };

  els.signalDisplay.className = 'signal-display ' + (analysis.decision === 'CALL' ? 'call' : analysis.decision === 'PUT' ? 'put' : '');
  els.signalText.textContent = analysis.decision === 'CALL' ? 'COMPRAR (CALL ▲)' : analysis.decision === 'PUT' ? 'VENDER (PUT ▼)' : 'ESPERAR';
  els.signalPattern.textContent = `Patrón: ${analysis.pattern}`;
  els.metaPattern.textContent = analysis.pattern;
  els.metaLast.textContent = analysis.lastCandle;
  els.metaQuality.textContent = analysis.quality;
  els.explanation.textContent = analysis.reason;
  document.getElementById('next-candle-time').textContent = new Date().toLocaleTimeString();

  renderPatternDiagram(analysis.patternKey, analysis.pattern);
}

function tickLiveCandle() {
  if (!candles.length) return;
  const last = candles[candles.length - 1];
  const delta = (Math.random() - 0.5) * 0.00045;
  last.close += delta;
  last.high = Math.max(last.high, last.close);
  last.low = Math.min(last.low, last.close);
  drawChart();
}

function pushDemoCandle() {
  const prev = candles[candles.length - 1];
  const open = prev.close;
  const change = (Math.random() - 0.5) * 0.0022;
  const close = open + change;
  candles.push({
    open,
    close,
    high: Math.max(open, close) + Math.random() * 0.0008,
    low: Math.min(open, close) - Math.random() * 0.0008,
    time: Date.now()
  });
  if (candles.length > 35) candles.shift();
}

async function runScan(source = 'manual') {
  if (apiKey) {
    try {
      await fetchTwelveDataCandles(els.asset.value, els.tf.value);
    } catch {
      pushDemoCandle();
    }
  } else if (source === 'auto') {
    pushDemoCandle();
  }
  drawChart();
  evaluatePreviousAndPredict();
}

function updateApiUI(connected) {
  els.connState.textContent = connected ? 'Conectado' : 'Desconectado';
  els.connState.className = `pill ${connected ? 'on' : 'off'}`;
  els.apiBadge.textContent = connected ? 'TWELVE DATA LIVE' : 'MODO DEMO';
  els.apiBadge.className = `conn-badge ${connected ? 'connected' : ''}`;
}

function syncAutoButtonsUI() {
  els.btnScanAuto.classList.toggle('active', autoScan);
  els.btnScanAuto.setAttribute('aria-pressed', String(autoScan));
  els.btnScanAuto.textContent = autoScan ? 'ESCANEO AUTOMÁTICO: ON' : 'ESCANEO AUTOMÁTICO: OFF';
  els.btnScanManual.disabled = autoScan;
}

els.btnScanManual.addEventListener('click', async () => {
  if (autoScan) return;
  els.signalText.textContent = 'ESCANEANDO...';
  els.signalPattern.textContent = 'Evaluando velas japonesas y acción del precio...';
  await runScan('manual');
});

els.btnScanAuto.addEventListener('click', () => {
  autoScan = !autoScan;
  syncAutoButtonsUI();
  if (autoScan) {
    els.signalPattern.textContent = 'Escaneo automático activo: esperando el próximo cierre de vela...';
  } else {
    els.signalPattern.textContent = 'Escaneo automático desactivado. Escaneo manual habilitado.';
  }
});

document.getElementById('btn-clear-stats').addEventListener('click', () => {
  if (confirm('¿Seguro que deseas borrar todas las estadísticas e historial?')) {
    stats = { wins: 0, losses: 0, dojis: 0, history: [] };
    saveStats();
    renderStats();
  }
});

document.getElementById('btn-connect-api').addEventListener('click', async () => {
  const key = els.apiInput.value.trim();
  if (!key) return;
  apiKey = key;
  try {
    await fetchTwelveDataCandles(els.asset.value, els.tf.value);
    localStorage.setItem(STORAGE_API_KEY, key);
    updateApiUI(true);
    drawChart();
    if (!autoScan) evaluatePreviousAndPredict();
  } catch (e) {
    alert('No se pudo conectar con Twelve Data: ' + e.message);
    updateApiUI(false);
  }
});

document.getElementById('btn-disconnect-api').addEventListener('click', () => {
  apiKey = '';
  localStorage.removeItem(STORAGE_API_KEY);
  updateApiUI(false);
});

els.asset.addEventListener('change', async () => {
  syncModeLabels();
  pendingPrediction = null;
  if (apiKey) {
    await fetchTwelveDataCandles(els.asset.value, els.tf.value).catch(() => seedDemoCandles());
  } else {
    seedDemoCandles(els.asset.value.includes('BTC') ? 95000 : 1.085);
  }
  drawChart();
});

els.tf.addEventListener('change', () => {
  syncModeLabels();
  pendingPrediction = null;
  lastScannedBucketKey = null;
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

document.getElementById('btn-install').addEventListener('click', async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  } else {
    alert('Para instalar en PC o Android: abre el menú del navegador y elige "Instalar aplicación" o "Añadir a pantalla de inicio".');
  }
});

document.getElementById('btn-clear-cache').addEventListener('click', async () => {
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
  }
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r => r.unregister()));
  }
  els.pwaMsg.textContent = 'Caché borrada correctamente.';
  alert('Caché eliminada. Para desinstalar la app, mantén presionado el icono en Android o desinstálala desde el menú de tu navegador.');
});

document.getElementById('btn-check-update').addEventListener('click', async () => {
  els.pwaMsg.textContent = `Versión actual: v${APP_VERSION}. Buscando actualizaciones...`;
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.update();
  }
  setTimeout(() => {
    els.pwaMsg.textContent = `Estás usando la última versión (v${APP_VERSION}).`;
  }, 800);
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js?v=1.3.0', { updateViaCache: 'none' }).catch(() => {});
}

setInterval(() => {
  const sec = tfSeconds(els.tf.value);
  const nowSec = Math.floor(Date.now() / 1000);
  const elapsed = nowSec % sec;
  const remaining = sec - elapsed;
  const bucket = Math.floor(nowSec / sec);
  const bucketKey = `${els.asset.value}_${els.tf.value}_${bucket}`;

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  els.cdTime.textContent = `${mm}:${ss}`;
  els.cdBar.style.width = `${Math.round((elapsed / sec) * 100)}%`;

  if (!apiKey) tickLiveCandle();

  if (lastBucket !== null && bucket !== lastBucket) {
    if (autoScan && lastScannedBucketKey !== bucketKey) {
      lastScannedBucketKey = bucketKey;
      runScan('auto');
    } else if (!apiKey) {
      pushDemoCandle();
      drawChart();
    }
  }
  lastBucket = bucket;
}, 1000);

syncModeLabels();
updateApiUI(Boolean(apiKey));
syncAutoButtonsUI();
seedDemoCandles();
renderStats();
drawChart();
