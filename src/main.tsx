import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import './styles.css'
import './alerts.css'
import './theme.css'
import './decoy-v2.css'
import './candlestick.css'
import './hot-rank.css'
import './watch-optimizer.css'
import './intraday.css'
import './enhancements.css'
import './boards.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
