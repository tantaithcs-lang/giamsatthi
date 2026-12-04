import {Component, type ErrorInfo, type ReactNode} from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level institutional recovery boundary so unexpected runtime/WebGL driver errors
 * never leave the exam proctoring screen blank.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Lỗi vận hành không xác định.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Giám Sát Thi Cử AI] Unhandled UI error:', error, info.componentStack);
  }

  private handleRecover = () => {
    this.setState({hasError: false, errorMessage: ''});
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-4">
        <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6 text-red-600" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">
              Hệ thống gặp sự cố ngoài ý muốn
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Một lỗi trình duyệt hoặc trình điều khiển đồ họa vừa xảy ra. Dữ liệu cấu hình đã lưu cục bộ vẫn được giữ nguyên.
            </p>
          </div>
          {this.state.errorMessage && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-600 break-all text-left">
              {this.state.errorMessage}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRecover}
              className="min-h-[44px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Thử khôi phục ngay</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
