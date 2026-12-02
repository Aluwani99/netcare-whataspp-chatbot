const instruments = {
  XAUUSD: { name: 'Gold / U.S. Dollar', base: 2650, decimals: 2, seed: 71 },
  NAS100: { name: 'Nasdaq 100 CFD', base: 21900, decimals: 2, seed: 193 },
};
const timeframeMs = { '15m': 15 * 60_000, '1h': 60 * 60_000, '4h': 4 * 60 * 60_000 };
const timeframeNames = { '15m': '15-minute', '1h': '1-hour', '4h': '4-hour' };
const appState = { market: 'XAUUSD', timeframe: '1h', dataMode: 'demo', imported: null };
let toastTimer;

const byId = (id) => document.getElementById(id);
const formatPrice = (value) => Number.isFinite(value)
  ? value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '—';
const pctChange = (values) => values.length > 1
  ? ((values.at(-1) / values[0] - 1) * 100)
  : 0;

function showToast(message) {
  const toast = byId('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3600);
}

function makeDemoCandles(symbol, timeframe) {
  const instrument = instruments[symbol];
  const step = timeframeMs[timeframe];
  let seed = instrument.seed + step / 60_000;
  const random = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const candles = [];
  let close = instrument.base;
  const now = Date.now();
  for (let i = 119; i >= 0; i--) {
    const open = close;
    const drift = Math.sin(i / 12) * instrument.base * 0.00006;
    close = Math.max(1, open + (random() - 0.49) * instrument.base * 0.0014 + drift);
    const wick = instrument.base * (0.00015 + random() * 0.0005);
    candles.push({
      time: now - i * step,
      open,
      high: Math.max(open, close) + wick,
      low: Math.min(open, close) - wick * (0.7 + random() * 0.6),
      close,
    });
  }
  return candles;
}

function ema(values, period) {
  if (values.length < period) return null;
  const multiplier = 2 / (period + 1);
  let result = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (const value of values.slice(period)) result = (value - result) * multiplier + result;
  return result;
}

function rsi(values, period = 14) {
  if (values.length <= period) return null;
  const changes = values.slice(1).map((value, index) => value - values[index]);
  const recent = changes.slice(-period);
  const gains = recent.reduce((sum, value) => sum + Math.max(value, 0), 0) / period;
  const losses = recent.reduce((sum, value) => sum + Math.max(-value, 0), 0) / period;
  if (losses === 0) return gains === 0 ? 50 : 100;
  return 100 - 100 / (1 + gains / losses);
}

function atr(candles, period = 14) {
  if (candles.length <= period) return null;
  const ranges = candles.slice(1).map((candle, index) => Math.max(
    candle.high - candle.low,
    Math.abs(candle.high - candles[index].close),
    Math.abs(candle.low - candles[index].close),
  ));
  const recent = ranges.slice(-period);
  return recent.reduce((sum, value) => sum + value, 0) / period;
}

function analyze(candles) {
  const closes = candles.map((candle) => candle.close);
  const fast = ema(closes, 20);
  const slow = ema(closes, 50);
  const momentum = rsi(closes);
  const volatility = atr(candles);
  const price = closes.at(-1);
  if ([fast, slow, momentum, volatility].some((value) => value === null)) {
    return { fast, slow, momentum, volatility, price, direction: 'WAIT', reason: 'Import at least 51 complete candles to calculate all indicators.' };
  }
  const bullish = fast > slow && price > fast && momentum >= 52 && momentum <= 68;
  const bearish = fast < slow && price < fast && momentum >= 32 && momentum <= 48;
  const direction = bullish ? 'LONG' : bearish ? 'SHORT' : 'WAIT';
  const reason = direction === 'LONG'
    ? 'Price is above EMA 20, EMA 20 is above EMA 50, and RSI confirms upward momentum without being overbought.'
    : direction === 'SHORT'
      ? 'Price is below EMA 20, EMA 20 is below EMA 50, and RSI confirms downward momentum without being oversold.'
      : 'EMA, price position, and RSI are not aligned. The rule set does not currently identify a setup.';
  return { fast, slow, momentum, volatility, price, direction, reason };
}

function makeLine(values, width, height, min, max, offset = 0) {
  const range = max - min || 1;
  return values.map((value, index) => {
    const x = offset + index / Math.max(values.length - 1, 1) * width;
    const y = 8 + (max - value) / range * (height - 16);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

function renderSparkline(symbol, candles) {
  const values = candles.slice(-28).map((candle) => candle.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const path = makeLine(values, 158, 42, min, max, 1);
  const positive = values.at(-1) >= values[0];
  const svg = byId(`spark-${symbol}`);
  svg.innerHTML = `<path d="${path}" fill="none" stroke="${positive ? '#33d6a0' : '#ff6b76'}" stroke-width="1.7" vector-effect="non-scaling-stroke"/>`;
}

function renderChart(candles, analysis) {
  const svg = byId('price-chart');
  const width = 760;
  const height = 280;
  const visible = candles.slice(-80);
  const closes = visible.map((candle) => candle.close);
  const emaValues = visible.map((_, index) => ema(candles.slice(0, candles.length - visible.length + index + 1).map((candle) => candle.close), 20));
  const allValues = [...closes, ...emaValues.filter(Number.isFinite)];
  const min = Math.min(...allValues);
  const max = Math.max(...allValues);
  const padding = (max - min) * 0.13 || max * 0.001;
  const chartMin = min - padding;
  const chartMax = max + padding;
  const closePath = makeLine(closes, width, height, chartMin, chartMax);
  const emaPath = makeLine(emaValues.map((value) => value ?? closes[0]), width, height, chartMin, chartMax);
  const lastX = (closes.length - 1) / (closes.length - 1) * width;
  const lastY = 8 + (chartMax - closes.at(-1)) / (chartMax - chartMin) * (height - 16);
  const areaPath = `${closePath} L${width},${height} L0,${height} Z`;
  const grid = [0, 1, 2, 3].map((row) => {
    const y = 10 + row * (height - 20) / 3;
    return `<line class="chart-gridline" x1="0" x2="${width}" y1="${y}" y2="${y}"/>`;
  }).join('');
  svg.innerHTML = `<defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#33d6a0" stop-opacity=".16"/><stop offset="100%" stop-color="#33d6a0" stop-opacity="0"/></linearGradient></defs>${grid}<path class="chart-area" d="${areaPath}"/><path class="chart-ema" d="${emaPath}"/><path class="chart-line" d="${closePath}"/><circle class="chart-last-dot" cx="${lastX}" cy="${lastY}" r="4"/>`;
  byId('chart-y-labels').innerHTML = [chartMax, chartMax - (chartMax - chartMin) / 3, chartMin + (chartMax - chartMin) / 3, chartMin]
    .map((value) => `<span>${formatPrice(value)}</span>`).join('');
  const firstTime = new Date(visible[0].time);
  const lastTime = new Date(visible.at(-1).time);
  byId('chart-x-labels').innerHTML = `<span>${firstTime.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span><span>${firstTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span><span>${lastTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>`;
  byId('chart-price').textContent = formatPrice(analysis.price);
}

function renderSignal(analysis) {
  const { direction, fast, slow, momentum, volatility, price, reason } = analysis;
  const signalResult = byId('signal-result');
  signalResult.className = `signal-result ${direction.toLowerCase()}`;
  byId('signal-icon').textContent = direction === 'LONG' ? '↗' : direction === 'SHORT' ? '↘' : '–';
  byId('signal-title').textContent = direction === 'LONG' ? 'Potential long setup' : direction === 'SHORT' ? 'Potential short setup' : 'WAIT · No clear setup';
  byId('signal-description').textContent = direction === 'WAIT' ? 'Conditions are mixed or insufficient' : 'Rule conditions aligned · verify before acting';
  byId('signal-reason').textContent = reason;
  const entry = direction === 'WAIT' ? null : price;
  const stop = direction === 'LONG' ? price - 1.5 * volatility : direction === 'SHORT' ? price + 1.5 * volatility : null;
  const target = direction === 'LONG' ? price + 3 * volatility : direction === 'SHORT' ? price - 3 * volatility : null;
  byId('entry-level').textContent = entry === null ? '—' : formatPrice(entry);
  byId('stop-level').textContent = stop === null ? '—' : formatPrice(stop);
  byId('target-level').textContent = target === null ? '—' : formatPrice(target);
  byId('trend-bias').textContent = fast === null || slow === null ? 'Insufficient data' : fast > slow ? 'Bullish' : fast < slow ? 'Bearish' : 'Neutral';
  byId('trend-bias').style.color = fast === null || slow === null ? '' : fast > slow ? 'var(--green)' : fast < slow ? 'var(--red)' : '';
  byId('rsi-value').textContent = momentum === null ? '—' : momentum.toFixed(1);
  byId('rsi-caption').textContent = momentum === null ? 'Need more candles' : momentum >= 70 ? 'Overbought zone' : momentum <= 30 ? 'Oversold zone' : 'Momentum';
  byId('ema-fast').textContent = fast === null ? '—' : formatPrice(fast);
  byId('ema-slow').textContent = slow === null ? '—' : formatPrice(slow);
  byId('ema-fast-state').textContent = fast === null ? 'Need more candles' : fast > slow ? 'Above EMA 50' : fast < slow ? 'Below EMA 50' : 'At EMA 50';
  byId('ema-slow-state').textContent = slow === null ? 'Need more candles' : price > slow ? 'Price above' : 'Price below';
  byId('atr-value').textContent = volatility === null ? '—' : formatPrice(volatility);
}

function render() {
  const symbol = appState.market;
  const instrument = instruments[symbol];
  const candles = appState.dataMode === 'imported'
    ? appState.imported
    : makeDemoCandles(symbol, appState.timeframe);
  const analysis = analyze(candles);
  const change = pctChange(candles.map((candle) => candle.close));
  const changeText = `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
  const formattedPrice = formatPrice(analysis.price);

  for (const ticker of Object.keys(instruments)) {
    const tickerCandles = ticker === symbol ? candles : makeDemoCandles(ticker, appState.timeframe);
    const tickerValues = tickerCandles.map((candle) => candle.close);
    const tickerChange = pctChange(tickerValues);
    byId(`price-${ticker}`).textContent = formatPrice(tickerValues.at(-1));
    const changeElement = byId(`change-${ticker}`);
    changeElement.textContent = `${tickerChange >= 0 ? '+' : ''}${tickerChange.toFixed(2)}%`;
    changeElement.classList.toggle('negative', tickerChange < 0);
    renderSparkline(ticker, tickerCandles);
  }

  document.querySelectorAll('.market-card').forEach((card) => card.classList.toggle('active', card.dataset.market === symbol));
  byId('active-market-name').textContent = instrument.name;
  byId('active-timeframe').textContent = `${timeframeNames[appState.timeframe]} candles`;
  byId('chart-market-name').textContent = instrument.name;
  byId('chart-symbol').textContent = symbol;
  byId('chart-caption').textContent = `${appState.dataMode === 'demo' ? 'Simulated price history' : 'Imported price history'} · ${appState.timeframe}`;
  byId('chart-change').textContent = changeText;
  byId('chart-change').style.color = change < 0 ? 'var(--red)' : 'var(--green)';
  byId('chart-source').textContent = appState.dataMode === 'demo' ? 'SIMULATED DATA' : 'IMPORTED DATA';
  byId('data-source-label').textContent = appState.dataMode === 'demo' ? 'Demo set' : 'Imported CSV';
  document.querySelectorAll('[data-timeframe]').forEach((button) => { button.disabled = appState.dataMode === 'imported'; });
  byId('demo-reset').hidden = appState.dataMode !== 'imported';
  byId('candle-count').textContent = `${candles.length}`;
  renderChart(candles, analysis);
  renderSignal(analysis);

  const notice = byId('feed-notice');
  if (appState.dataMode === 'imported') {
    notice.innerHTML = '<strong>Imported data:</strong> analysis uses your CSV candles only. Match the selected timeframe; switch back to demo data before changing markets or timeframe. No live feed or orders.';
  } else {
    notice.innerHTML = '<strong>Demo mode:</strong> prices are simulated, not live market data. Import OHLC candles from your provider to analyze real data. No orders are placed.';
  }
  byId('chart-price').textContent = formattedPrice;
}

function parseCsv(text) {
  const rows = text.trim().split(/\r?\n/).filter(Boolean).map((line) => {
    const cells = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"' && line[i + 1] === '"' && quoted) { cell += '"'; i++; }
      else if (line[i] === '"') quoted = !quoted;
      else if (line[i] === ',' && !quoted) { cells.push(cell.trim()); cell = ''; }
      else cell += line[i];
    }
    cells.push(cell.trim());
    return cells;
  });
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one candle.');
  const headers = rows[0].map((header) => header.toLowerCase().replace(/^\uFEFF/, '').trim());
  const column = (names) => headers.findIndex((header) => names.includes(header));
  const indices = {
    time: column(['time', 'timestamp', 'date', 'datetime']),
    open: column(['open', 'o']),
    high: column(['high', 'h']),
    low: column(['low', 'l']),
    close: column(['close', 'c']),
  };
  if (Object.values(indices).some((index) => index < 0)) {
    throw new Error('CSV headers must include time, open, high, low, and close.');
  }
  const candles = rows.slice(1).map((row, index) => {
    const candle = {
      time: Date.parse(row[indices.time]),
      open: Number(row[indices.open]),
      high: Number(row[indices.high]),
      low: Number(row[indices.low]),
      close: Number(row[indices.close]),
    };
    if (!Number.isFinite(candle.time) || [candle.open, candle.high, candle.low, candle.close].some((value) => !Number.isFinite(value))) {
      throw new Error(`Invalid time or OHLC value on CSV row ${index + 2}.`);
    }
    if (candle.high < Math.max(candle.open, candle.close) || candle.low > Math.min(candle.open, candle.close) || candle.low > candle.high) {
      throw new Error(`Inconsistent high/low values on CSV row ${index + 2}.`);
    }
    return candle;
  }).sort((a, b) => a.time - b.time);
  return candles;
}

document.querySelectorAll('.market-card').forEach((card) => {
  card.addEventListener('click', () => {
    if (appState.dataMode === 'imported' && card.dataset.market !== appState.market) {
      showToast('Switch back to demo data, select the other market, then import its CSV.');
      return;
    }
    appState.market = card.dataset.market;
    render();
  });
});

document.querySelectorAll('[data-timeframe]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-timeframe]').forEach((item) => item.classList.toggle('selected', item === button));
    appState.timeframe = button.dataset.timeframe;
    render();
  });
});

byId('upload-trigger').addEventListener('click', () => byId('csv-input').click());
byId('demo-reset').addEventListener('click', () => {
  appState.imported = null;
  appState.dataMode = 'demo';
  render();
});
byId('csv-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const candles = parseCsv(await file.text());
    if (candles.length < 50) throw new Error('Import at least 50 candles to calculate EMA 50 and the signal rules.');
    appState.imported = candles;
    appState.dataMode = 'imported';
    render();
    showToast(`Loaded ${candles.length} candles from ${file.name}.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    event.target.value = '';
  }
});

byId('market-date').textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();
document.querySelector('.notice-close').addEventListener('click', () => document.querySelector('.notice').remove());
render();
