import {AlertTriangle, Info, Maximize2, ShieldAlert} from 'lucide-react';

interface FullscreenWarningBannerProps {
  showExitWarning: boolean;
  exitCount: number;
  blockedReason: string | null;
  onReenterFullscreen: () => void;
}

export function FullscreenWarningBanner({
  showExitWarning,
  exitCount,
  blockedReason,
  onReenterFullscreen,
}: FullscreenWarningBannerProps) {
  if (showExitWarning) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="bg-red-50 border-2 border-red-500 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-sm sm:text-base font-bold text-red-900">
                Cảnh báo: Bạn đã thoát khỏi chế độ toàn màn hình!
              </h2>
              <span className="text-xs font-mono tabular-nums font-bold text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded">
                Vi phạm lần {exitCount}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-red-800 leading-relaxed">
              Phiên thi đang diễn ra yêu cầu duy trì chế độ toàn màn hình liên tục.
              Hành vi thoát toàn màn hình đã được ghi nhận vào nhật ký vi phạm và chụp ảnh bằng chứng.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onReenterFullscreen}
          className="min-h-[44px] px-4 rounded-lg bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        >
          <Maximize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Quay lại toàn màn hình</span>
        </button>
      </div>
    );
  }

  if (blockedReason) {
    return (
      <div
        role="status"
        className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 text-xs sm:text-sm text-amber-900 leading-relaxed">
            <strong className="font-semibold">Không thể tự động bật toàn màn hình: </strong>
            <span>{blockedReason}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onReenterFullscreen}
          className="min-h-[40px] px-3.5 rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Thử bật toàn màn hình</span>
        </button>
      </div>
    );
  }

  return null;
}
