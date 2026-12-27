import React from 'react';
import { Button } from './ui/primitives';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="bezel-shell max-w-lg w-full">
            <div className="bezel-core p-6 sm:p-7 space-y-4">
              <div className="text-xs font-semibold text-[var(--signal-risk)]">本地安全容错 · Safe Recovery</div>
              <h1 className="font-display text-xl font-semibold tracking-tight">
                文件格式有些异常，已在本地安全拦截
              </h1>
              <p className="text-sm text-[var(--text-secondary)] break-words font-mono-code">{this.state.message}</p>
              <Button variant="primary" onClick={this.handleReset}>
                返回重新选择 / Reset
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
