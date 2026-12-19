import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-sm text-center space-y-3">
            <h1 className="font-display font-bold text-lg text-[#172B4D]">
              Something went wrong
            </h1>
            <p className="text-xs text-[#64748B] break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 px-4 rounded-lg bg-[#102A43] hover:bg-[#0B1F33] text-white text-xs font-semibold cursor-pointer"
            >
              Reload SidePark AI
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
