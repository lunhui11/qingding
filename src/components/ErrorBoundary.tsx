import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MarketFloat render error:', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="decoy-v2">
        <h1>界面出现异常</h1>
        <p className="error">{this.state.error.message || '未知渲染错误'}</p>
        <div className="config-transfer">
          <button type="button" onClick={() => this.setState({ error: null })}>尝试恢复</button>
          <button type="button" onClick={() => window.location.reload()}>重新加载</button>
        </div>
      </main>
    )
  }
}
