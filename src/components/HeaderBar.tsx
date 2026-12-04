import {
  BookOpen,
  Clock,
  Maximize2,
  Router,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {formatDurationMMSS} from '../utils/reportExport';
import type {CameraSourceType, CameraStatus} from '../types/proctoring';

interface HeaderBarProps {
  cameraStatus: CameraStatus;
  sourceType: CameraSourceType;
  cameraLabel: string;
  isMonitoring: boolean;
  elapsedSec: number;
  soundEnabled: boolean;
  fullscreenLockEnabled: boolean;
  isFullscreen: boolean;
  onEnterFullscreen: () => void;
  onToggleSound: () => void;
  onOpenIpConfig: () => void;
  onOpenGuide: () => void;
}

export function HeaderBar({
  cameraStatus,
  sourceType,
  cameraLabel,
  isMonitoring,
  elapsedSec,
  soundEnabled,
  fullscreenLockEnabled,
  isFullscreen,
  onEnterFullscreen,
  onToggleSound,
  onOpenIpConfig,
  onOpenGuide,
}: HeaderBarProps) {
  const statusLine = (() => {
    if (cameraStatus === 'active') {
      const prefix = isMonitoring ? 'Đang giám sát' : 'Camera thật sẵn sàng';
      return `${prefix} · ${cameraLabel}`;
    }
    if (cameraStatus === 'requesting' || cameraStatus === 'connecting_ip') {
      return sourceType === 'ip'
        ? 'Đang kết nối Camera IP...'
        : 'Đang yêu cầu quyền truy cập camera thật...';
    }
    if (cameraStatus === 'error') {
      return 'Chưa kết nối được camera · Cần kiểm tra phần cứng hoặc quyền truy cập';
    }
    return 'Camera chưa bật · Sẵn sàng kết nối camera phần cứng';
  })();

  return (
    <header className="sticky top-0 z-30 bg-[#042544] text-white border-b border-white/10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand + Live Hardware Camera Status */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight truncate">
              Giám Sát Thi Cử AI
            </h1>
            <p className="text-xs text-slate-300 truncate leading-snug">
              {statusLine}
            </p>
          </div>
        </div>

        {/* Right Controls: Live Exam Timer (when active) + IP Camera + Sound + Guide */}
        <div className="flex items-center gap-2 shrink-0">
          {isMonitoring && (
            <div className="hidden sm:flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-red-600/25 border border-red-400/40 text-red-100 text-xs font-mono tabular-nums font-semibold whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-red-300 shrink-0" aria-hidden="true" />
              <span>{formatDurationMMSS(elapsedSec)}</span>
            </div>
          )}

          {isMonitoring && fullscreenLockEnabled && (
            <button
              type="button"
              onClick={onEnterFullscreen}
              disabled={isFullscreen}
              title={
                isFullscreen
                  ? 'Đang khóa toàn màn hình thi'
                  : 'Nhấn để quay lại chế độ toàn màn hình'
              }
              className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
                isFullscreen
                  ? 'bg-emerald-600/25 text-emerald-100 border border-emerald-400/35 cursor-default'
                  : 'bg-red-600 hover:bg-red-700 text-white border border-red-400 cursor-pointer'
              }`}
            >
              <Maximize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">
                {isFullscreen ? 'Toàn màn hình: Đang bật' : 'Bật lại toàn màn hình'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenIpConfig}
            disabled={isMonitoring}
            title={
              isMonitoring
                ? 'Kết thúc phiên giám sát để thay đổi cấu hình Camera IP'
                : 'Cấu hình Camera IP'
            }
            className="min-h-[44px] px-3 sm:px-3.5 rounded-lg text-xs sm:text-sm font-medium bg-white/10 hover:bg-white/18 disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <Router className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Camera IP</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            className={`min-h-[44px] px-3 sm:px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
              soundEnabled
                ? 'bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-100 border border-emerald-400/30'
                : 'bg-white/10 hover:bg-white/18 text-slate-300 border border-transparent'
            }`}
            title={soundEnabled ? 'Tắt âm thanh cảnh báo' : 'Bật âm thanh cảnh báo'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenGuide}
            className="min-h-[44px] px-3 sm:px-3.5 rounded-lg text-xs sm:text-sm font-medium bg-white/10 hover:bg-white/18 text-white transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            title="Hướng dẫn sử dụng"
          >
            <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Hướng dẫn</span>
          </button>
        </div>
      </div>
    </header>
  );
}
