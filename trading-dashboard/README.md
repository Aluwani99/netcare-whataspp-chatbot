# Gold & Nasdaq Market Agent

A standalone, static dashboard prototype for XAUUSD (gold) and NAS100 / US100 (Nasdaq 100 CFD). It is separate from the Netcare chatbot.

## Run

Open `index.html` in a browser, or serve this directory with any static file server.

## Data and signal behavior

- The initial charts use **simulated candles**. Prices and signals are not live market data.
- Select **Import candles** to analyze a CSV export from a market-data provider. Required columns: `time,open,high,low,close` (or `timestamp/date/datetime` and one-letter OHLC headers). Include at least 50 candles matching the selected timeframe. Dates should be parseable by the browser.
- The main chart can display either a line or candlestick chart. Its transparent setup rule uses EMA 20/50, RSI 14, and ATR 14. It displays a potential setup only when trend, price position, and momentum align; otherwise it displays **WAIT**. Stop and target levels are example volatility-based levels, not personalized recommendations.
- The multi-timeframe overview and scanner show sample candles for XAUUSD and NAS100 / US100 at 15m, 1h, and 4h. Four starter rules are compared: EMA trend, RSI reversal, 20-candle channel breakout, and MACD momentum. The scanner remains simulated even when a CSV is imported into the main chart.
- The ZAR scenario calculator requires a user-entered balance, risk percentage, USD/ZAR rate, and broker-specific USD value per price point per lot. It calculates illustrative position size, notional exposure, stop loss, target reward, and risk/reward. It does not choose a best trade or include margin, spreads, fees, slippage, minimum lot size, or volume steps.
- This prototype has no AI model, live feed, brokerage connection, or order execution. Imported data stays in the browser tab and is not uploaded.
- It is for educational prototyping only, not financial advice. Verify any analysis independently.

To use live quotes or a genuine AI analysis service, select and configure a licensed data provider and keep its credentials on a server—not in browser code.
