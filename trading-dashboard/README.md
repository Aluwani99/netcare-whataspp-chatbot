# Gold & Nasdaq Market Agent

A standalone, static dashboard prototype for XAUUSD (gold) and NAS100 / US100 (Nasdaq 100 CFD). It is separate from the Netcare chatbot.

## Run

Open `index.html` in a browser, or serve this directory with any static file server.

## Data and signal behavior

- The initial charts use **simulated candles**. Prices and signals are not live market data.
- Select **Import candles** to analyze a CSV export from a market-data provider. Required columns: `time,open,high,low,close` (or `timestamp/date/datetime` and one-letter OHLC headers). Include at least 50 candles matching the selected timeframe. Dates should be parseable by the browser.
- The transparent rule set uses EMA 20/50, RSI 14, and ATR 14. It displays a potential setup only when trend, price position, and momentum align; otherwise it displays **WAIT**. Stop and target levels are example volatility-based levels, not personalized recommendations.
- This prototype has no AI model, live feed, brokerage connection, or order execution. Imported data stays in the browser tab and is not uploaded.
- It is for educational prototyping only, not financial advice. Verify any analysis independently.

To use live quotes or a genuine AI analysis service, select and configure a licensed data provider and keep its credentials on a server—not in browser code.
