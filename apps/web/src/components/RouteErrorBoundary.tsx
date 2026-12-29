import { Component, type ReactNode } from 'react';

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return (
      <div className="error-msg" role="alert">
        <p>Не удалось открыть раздел. Проверьте подключение и повторите загрузку.</p>
        <button className="btn" onClick={() => window.location.reload()}>Повторить загрузку</button>
      </div>
    );
    return this.props.children;
  }
}
