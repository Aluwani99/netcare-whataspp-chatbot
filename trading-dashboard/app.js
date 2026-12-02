const instruments = {
  XAUUSD: { name: 'Gold / U.S. Dollar', base: 2650, decimals: 2, seed: 71 },
  NAS100: { name: 'Nasdaq 100 CFD', base: 21900, decimals: 2, seed: 193 },
};
const timeframeMs = { '15m': 15 * 60_000, '1h': 60 * 60_000, '4h': 4 * 60 * 60_000 };
const timeframeNames = { '15m': '15-minute', '1h': '1-hour', '4h': '4-hour' };
const appState = {
  market: 'XAUUSD',
  timeframe: '1h',
  chartType: 'candles',
  dataMode: 'demo',
  imported: null,
  analysis: null,
  levelsEdited: false,
  contractValues: { XAUUSD: '', NAS100: '' },
};
let toastTimer;

const byId = (id) => document.getElementById(id);
const formatPrice = (value) => Number.isFinite(value)
  ? value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '—';
const formatZar = (value) => Number.isFinite(value)
  ? new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR', maximumFractionDigits: 2 }).format(value)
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

function getStrategies(candles) {
  const closes = candles.map((candle) => candle.close);
  const fast = ema(closes, 20);
  const slow = ema(closes, 50);
  const momentum = rsi(closes);
  const trend = fast === null || slow === null
    ? 'WAIT'
    : fast > slow && closes.at(-1) > fast
      ? 'LONG'
      : fast < slow && closes.at(-1) < fast
        ? 'SHORT'
        : 'WAIT';
  const reversal = momentum === null
    ? 'WAIT'
    : momentum < 30 ? 'LONG' : momentum > 70 ? 'SHORT' : 'WAIT';
  let breakout = 'WAIT';
  if (candles.length > 20) {
    const channel = candles.slice(-21, -1);
    if (candles.at(-1).close > Math.max(...channel.map((candle) => candle.high))) breakout = 'LONG';
    if (candles.at(-1).close < Math.min(...channel.map((candle) => candle.low))) breakout = 'SHORT';
  }
  const macdValues = closes.map((_, index) => {
    const history = closes.slice(0, index + 1);
    const fastMacd = ema(history, 12);
    const slowMacd = ema(history, 26);
    return fastMacd === null || slowMacd === null ? null : fastMacd - slowMacd;
  }).filter(Number.isFinite);
  const macdSignal = ema(macdValues, 9);
  const macd = macdValues.at(-1);
  const previousMacd = macdValues.at(-2);
  const momentumTrend = macd === undefined || macdSignal === null || previousMacd === undefined
    ? 'WAIT'
    : macd > macdSignal && macd > previousMacd
      ? 'LONG'
      : macd < macdSignal && macd < previousMacd
        ? 'SHORT'
        : 'WAIT';
  return { trend, reversal, breakout, momentum: momentumTrend };
}

function analyze(candles) {
  const closes = candles.map((candle) => candle.close);
  const fast = ema(closes, 20);
  const slow = ema(closes, 50);
  const momentum = rsi(closes);
  const volatility = atr(candles);
  const price = closes.at(-1);
  if ([fast, slow, momentum, volatility].some((value) => value === null)) {
    return { fast, slow, momentum, volatility, price, direction: 'WAIT', reason: 'Import at least 50 complete candles to calculate all indicators.' };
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
  const allValues = [
    ...closes,
    ...emaValues.filter(Number.isFinite),
    ...(appState.chartType === 'candles' ? visible.flatMap((candle) => [candle.high, candle.low]) : []),
  ];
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
  if (appState.chartType === 'candles') {
    const spacing = width / visible.length;
    const bodyWidth = Math.max(2, spacing * 0.56);
    const bars = visible.map((candle, index) => {
      const x = (index + 0.5) * spacing;
      const y = (value) => 8 + (chartMax - value) / (chartMax - chartMin) * (height - 16);
      const candleClass = candle.close >= candle.open ? 'candle-up' : 'candle-down';
      const bodyTop = Math.min(y(candle.open), y(candle.close));
      const bodyHeight = Math.max(1, Math.abs(y(candle.open) - y(candle.close)));
      return `<line class="candle-wick ${candleClass}" x1="${x}" x2="${x}" y1="${y(candle.high)}" y2="${y(candle.low)}"/><rect class="candle-body ${candleClass}" x="${x - bodyWidth / 2}" y="${bodyTop}" width="${bodyWidth}" height="${bodyHeight}"/>`;
    }).join('');
    svg.innerHTML = `${grid}${bars}<path class="chart-ema" d="${emaPath}"/>`;
    svg.setAttribute('aria-label', `${instruments[appState.market].name} candlestick chart, ${appState.timeframe}`);
  } else {
    svg.innerHTML = `<defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#33d6a0" stop-opacity=".16"/><stop offset="100%" stop-color="#33d6a0" stop-opacity="0"/></linearGradient></defs>${grid}<path class="chart-area" d="${areaPath}"/><path class="chart-ema" d="${emaPath}"/><path class="chart-line" d="${closePath}"/><circle class="chart-last-dot" cx="${lastX}" cy="${lastY}" r="4"/>`;
    svg.setAttribute('aria-label', `${instruments[appState.market].name} line chart, ${appState.timeframe}`);
  }
  byId('chart-y-labels').innerHTML = [chartMax, chartMax - (chartMax - chartMin) / 3, chartMin + (chartMax - chartMin) / 3, chartMin]
    .map((value) => `<span>${formatPrice(value)}</span>`).join('');
  const firstTime = new Date(visible[0].time);
  const lastTime = new Date(visible.at(-1).time);
  byId('chart-x-labels').innerHTML = `<span>${firstTime.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span><span>${firstTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span><span>${lastTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>`;
  byId('chart-price').textContent = formatPrice(analysis.price);
}

function miniCandles(candles) {
  const visible = candles.slice(-24);
  const width = 280;
  const height = 72;
  const min = Math.min(...visible.map((candle) => candle.low));
  const max = Math.max(...visible.map((candle) => candle.high));
  const range = max - min || 1;
  const spacing = width / visible.length;
  const bodyWidth = Math.max(2, spacing * 0.55);
  const bars = visible.map((candle, index) => {
    const x = (index + 0.5) * spacing;
    const y = (value) => 5 + (max - value) / range * (height - 10);
    const candleClass = candle.close >= candle.open ? 'candle-up' : 'candle-down';
    const bodyTop = Math.min(y(candle.open), y(candle.close));
    const bodyHeight = Math.max(1, Math.abs(y(candle.open) - y(candle.close)));
    return `<line class="mini-wick ${candleClass}" x1="${x}" x2="${x}" y1="${y(candle.high)}" y2="${y(candle.low)}"/><rect class="mini-body ${candleClass}" x="${x - bodyWidth / 2}" y="${bodyTop}" width="${bodyWidth}" height="${bodyHeight}"/>`;
  }).join('');
  return `<svg class="timeframe-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><line class="mini-gridline" x1="0" x2="${width}" y1="${height / 2}" y2="${height / 2}"/>${bars}</svg>`;
}

function signalChip(direction) {
  const label = direction === 'LONG' ? 'LONG' : direction === 'SHORT' ? 'SHORT' : 'WAIT';
  return `<span class="signal-chip ${label.toLowerCase()}">${label}</span>`;
}

function renderStrategyScanner() {
  const rows = [];
  const cards = [];
  for (const symbol of Object.keys(instruments)) {
    for (const timeframe of Object.keys(timeframeMs)) {
      const candles = makeDemoCandles(symbol, timeframe);
      const strategies = getStrategies(candles);
      const selected = symbol === appState.market && timeframe === appState.timeframe;
      const change = pctChange(candles.map((candle) => candle.close));
      cards.push(`<button type="button" class="timeframe-card${selected ? ' selected' : ''}" data-scan-market="${symbol}" data-scan-timeframe="${timeframe}" aria-pressed="${selected}"><span class="timeframe-card-head"><strong>${symbol} · ${timeframe}</strong><span>${formatPrice(candles.at(-1).close)}</span></span><span class="timeframe-card-price">${change >= 0 ? '+' : ''}${change.toFixed(2)}% · simulated</span>${miniCandles(candles)}</button>`);
      rows.push(`<tr><td>${symbol} · ${timeframe}</td><td>${signalChip(strategies.trend)}</td><td>${signalChip(strategies.reversal)}</td><td>${signalChip(strategies.breakout)}</td><td>${signalChip(strategies.momentum)}</td></tr>`);
    }
  }
  byId('multi-timeframe-grid').innerHTML = cards.join('');
  byId('strategy-table-body').innerHTML = rows.join('');
  document.querySelectorAll('.timeframe-card').forEach((card) => {
    card.addEventListener('click', () => {
      if (appState.dataMode === 'imported') {
        showToast('Switch back to demo data before changing markets or timeframes.');
        return;
      }
      appState.market = card.dataset.scanMarket;
      appState.timeframe = card.dataset.scanTimeframe;
      document.querySelectorAll('[data-timeframe]').forEach((button) => {
        button.classList.toggle('selected', button.dataset.timeframe === appState.timeframe);
      });
      render();
    });
  });
}

function syncRiskLevels(analysis) {
  if (appState.levelsEdited) return;
  const { direction, price, volatility } = analysis;
  const validSetup = (direction === 'LONG' || direction === 'SHORT') && Number.isFinite(volatility);
  byId('risk-entry').value = validSetup ? price.toFixed(2) : '';
  byId('risk-stop').value = validSetup ? (direction === 'LONG' ? price - 1.5 * volatility : price + 1.5 * volatility).toFixed(2) : '';
  byId('risk-target').value = validSetup ? (direction === 'LONG' ? price + 3 * volatility : price - 3 * volatility).toFixed(2) : '';
}

function calculatePosition() {
  const balance = Number(byId('risk-balance').value);
  const riskPercent = Number(byId('risk-percent').value);
  const usdZar = Number(byId('fx-rate').value);
  const contractValue = Number(byId('contract-value').value);
  const entry = Number(byId('risk-entry').value);
  const stop = Number(byId('risk-stop').value);
  const target = Number(byId('risk-target').value);
  const values = [balance, riskPercent, usdZar, contractValue, entry, stop, target];
  const valid = values.every((value) => Number.isFinite(value) && value > 0) && riskPercent <= 100;
  const note = byId('risk-calculator-note');
  if (!valid) {
    ['zar-entry', 'zar-risk', 'position-size', 'zar-exposure', 'zar-loss', 'zar-reward', 'risk-reward']
      .forEach((id) => { byId(id).textContent = '—'; });
    note.textContent = 'Enter a positive balance, risk %, USD/ZAR rate, broker contract value, and valid entry, stop, and target levels.';
    return;
  }
  const direction = entry > stop ? 'LONG' : entry < stop ? 'SHORT' : 'INVALID';
  const targetIsValid = direction === 'LONG' ? target > entry : direction === 'SHORT' && target < entry;
  if (direction === 'INVALID' || !targetIsValid) {
    ['zar-entry', 'zar-risk', 'position-size', 'zar-exposure', 'zar-loss', 'zar-reward', 'risk-reward']
      .forEach((id) => { byId(id).textContent = '—'; });
    note.textContent = direction === 'INVALID'
      ? 'Entry and stop must be different.'
      : 'Target must be above entry for a long setup, or below entry for a short setup.';
    return;
  }
  const riskBudget = balance * riskPercent / 100;
  const lossPerLot = Math.abs(entry - stop) * contractValue * usdZar;
  const lots = riskBudget / lossPerLot;
  const lossAtStop = lossPerLot * lots;
  const rewardAtTarget = Math.abs(target - entry) * contractValue * lots * usdZar;
  const exposure = entry * contractValue * lots * usdZar;
  byId('zar-entry').textContent = formatZar(entry * usdZar);
  byId('zar-risk').textContent = formatZar(riskBudget);
  byId('position-size').textContent = `${lots.toLocaleString('en-ZA', { maximumFractionDigits: 4 })} lots`;
  byId('zar-exposure').textContent = formatZar(exposure);
  byId('zar-loss').textContent = formatZar(lossAtStop);
  byId('zar-reward').textContent = formatZar(rewardAtTarget);
  byId('risk-reward').textContent = `1 : ${(rewardAtTarget / riskBudget).toFixed(2)}`;
  note.textContent = 'Estimate uses your inputs only. It excludes margin, fees, spreads, slippage, minimum lot size, and broker volume steps.';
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
  document.querySelector('.app-shell').dataset.activeMarket = symbol;
  const candles = appState.dataMode === 'imported'
    ? appState.imported
    : makeDemoCandles(symbol, appState.timeframe);
  const analysis = analyze(candles);
  appState.analysis = analysis;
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
  byId('contract-value-label').textContent = symbol === 'XAUUSD'
    ? 'Gold contract value (USD per $1 move per lot)'
    : 'NAS100 value (USD per 1-point move per lot)';
  byId('contract-value').value = appState.contractValues[symbol];
  syncRiskLevels(analysis);
  byId('chart-caption').textContent = `${appState.dataMode === 'demo' ? 'Simulated price history' : 'Imported price history'} · ${appState.timeframe}`;
  document.querySelectorAll('[data-chart-type]').forEach((button) => {
    button.classList.toggle('selected', button.dataset.chartType === appState.chartType);
  });
  byId('chart-legend-kind').textContent = appState.chartType === 'candles' ? 'Candles' : 'Close';
  byId('chart-change').textContent = changeText;
  byId('chart-change').style.color = change < 0 ? 'var(--red)' : 'var(--green)';
  byId('chart-source').textContent = appState.dataMode === 'demo' ? 'SIMULATED DATA' : 'IMPORTED DATA';
  byId('data-source-label').textContent = appState.dataMode === 'demo' ? 'Demo set' : 'Imported CSV';
  document.querySelectorAll('[data-timeframe]').forEach((button) => { button.disabled = appState.dataMode === 'imported'; });
  byId('demo-reset').hidden = appState.dataMode !== 'imported';
  byId('candle-count').textContent = `${candles.length}`;
  renderChart(candles, analysis);
  renderSignal(analysis);
  renderStrategyScanner();

  const notice = byId('feed-notice');
  if (appState.dataMode === 'imported') {
    notice.innerHTML = '<strong>Imported data:</strong> analysis uses your CSV candles only. Match the selected timeframe; switch back to demo data before changing markets or timeframe. No live feed or orders.';
  } else {
    notice.innerHTML = '<strong>Demo mode:</strong> prices are simulated, not live market data. Import OHLC candles from your provider to analyze real data. No orders are placed.';
  }
  byId('chart-price').textContent = formattedPrice;
  calculatePosition();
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

document.querySelectorAll('[data-chart-type]').forEach((button) => {
  button.addEventListener('click', () => {
    appState.chartType = button.dataset.chartType;
    render();
  });
});

byId('contract-value').addEventListener('input', (event) => {
  appState.contractValues[appState.market] = event.target.value;
  calculatePosition();
});
['risk-balance', 'risk-percent', 'fx-rate'].forEach((id) => {
  byId(id).addEventListener('input', calculatePosition);
});
['risk-entry', 'risk-stop', 'risk-target'].forEach((id) => {
  byId(id).addEventListener('input', () => {
    appState.levelsEdited = true;
    calculatePosition();
  });
});
byId('use-setup-levels').addEventListener('click', () => {
  if (!appState.analysis || !['LONG', 'SHORT'].includes(appState.analysis.direction)) {
    showToast('No long or short rule setup is active. Enter hypothetical levels manually.');
    return;
  }
  appState.levelsEdited = false;
  syncRiskLevels(appState.analysis);
  appState.levelsEdited = true;
  calculatePosition();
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
