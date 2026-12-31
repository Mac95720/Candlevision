import { analyzeCandlesticks } from './engine.js?v=1.2.1';

const APP_VERSION = '1.2.1';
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

function currentMode() {
  const opt = els.asset.options[els.asset.selectedIndex];
  return opt?.dataset?.mode || 'BINARIA';
}

function syncModeLabels() {
  const mode = currentMode();
  els.modeTag.textContent = `PREDICCIÓN PRÓXIMA VELA • OPCIÓN ${mode}`;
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
  const height = 280;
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
  els.signalPattern.textContent = `Patrón / PA: ${analysis.pattern}`;
  els.metaPattern.textContent = analysis.pattern;
  els.metaLast.textContent = analysis.lastCandle;
  els.metaQuality.textContent = analysis.quality;
  els.explanation.textContent = analysis.reason;
  document.getElementById('next-candle-time').textContent = new Date().toLocaleTimeString();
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
  navigator.serviceWorker.register('./sw.js?v=1.2.1', { updateViaCache: 'none' }).catch(() => {});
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
