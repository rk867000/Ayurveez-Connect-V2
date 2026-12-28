import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Ayurveez Connect ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#E4D9BE] bg-[#FDFBF6] p-8 text-center space-y-4">
            <AlertTriangle className="w-8 h-8 text-[#9E7420] mx-auto" />
            <h1 className="font-display text-2xl font-semibold text-[#0D3B2E]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#355248] leading-relaxed break-words">
              {this.state.message.startsWith('{')
                ? 'We could not complete this request due to a permission or network issue.'
                : this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 w-full px-5 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload Ayurveez Connect</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
