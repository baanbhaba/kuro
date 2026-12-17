import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen flex flex-col items-center justify-center p-8 text-center bg-[var(--am-bg)] text-[var(--am-text)]">
          <h2 className="text-lg font-bold mb-2">Something went wrong in the UI</h2>
          <p className="text-xs text-[var(--am-text-secondary)] max-w-lg mb-4 break-all">
            {this.state.error.message}
          </p>
          <button
            onClick={() => this.setState({ error: null })}
            className="px-4 py-2 rounded-lg bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-xs font-semibold"
          >
            Recover
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
