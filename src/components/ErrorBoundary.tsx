"use client";

import { Component, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";

type Labels = { title: string; hint: string; retry: string; home: string };
type Props = { children: ReactNode; labels: Labels };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // 本番では Vercel ログに残る。Sentry 等は Phase 2 で
    console.error("[ErrorBoundary]", error, info);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    const { title, hint, retry, home } = this.props.labels;
    return (
      <div className="grid h-full w-full place-items-center bg-[var(--paper)] p-6">
        <div className="site-panel max-w-sm p-6 text-center">
          <h2 className="text-base font-bold text-[var(--ink)]">{title}</h2>
          <p className="site-note mt-1">{hint}</p>
          <p className="mt-2 break-all border border-[var(--rule)] bg-[var(--tint)] p-2 text-left text-[10px] font-mono text-[var(--muted)]">
            {this.state.error.message}
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={this.reset}
              className="site-btn flex-1"
            >
              <RefreshCw className="h-4 w-4" />
              {retry}
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") window.location.assign("/");
              }}
              className="site-btn-secondary flex-1"
            >
              {home}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
