import {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Router,
  ShieldAlert,
  Sun,
  Video,
} from 'lucide-react';
import type {
  ActiveBannerAlert,
  CameraErrorInfo,
  CameraSourceType,
  CameraStatus,
  EnvironmentDiagnostics,
  LightingLevel,
  ProctorMetrics,
} from '../types/proctoring';

interface CameraViewportProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  ipImageRef: React.RefObject<HTMLImageElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  sourceType: CameraSourceType;
  cameraStatus: CameraStatus;
  ipActiveMode: 'none' | 'hls' | 'mjpeg';
  ipImageSrc: string;
  isMirrored: boolean;
  isMobile: boolean;
  envDiagnostics: EnvironmentDiagnostics;
  isMonitoring: boolean;
  error: CameraErrorInfo | null;
  metrics: ProctorMetrics;
  activeBanner: ActiveBannerAlert | null;
  onStartDeviceCamera: () => void;
  onReconnect: () => void;
  onOpenIpConfig: () => void;
  onSwitchBackToDevice: () => void;
  onRetryAi: () => void;
  onIpStreamLost: () => void;
}

function getLightingText(level: LightingLevel): string {
  switch (level) {
    case 'good':
      return 'Đủ sáng';
    case 'dim':
      return 'Phòng hơi tối';
    case 'bright':
      return 'Ánh sáng chói';
    case 'very_dark':
      return 'Quá tối / Bị che';
    default:
      return 'Đang đo sáng';
  }
}

function getAiStatusText(metrics: ProctorMetrics, isMonitoring: boolean): string {
  if (metrics.aiStatus === 'loading') return 'Đang tải mô hình AI...';
  if (metrics.aiStatus === 'error') return 'Lỗi tải mô hình AI';
  if (metrics.aiStatus === 'cors_limited') return 'Giới hạn CORS Camera IP';
  if (metrics.aiStatus === 'ready') {
    return isMonitoring ? 'AI đang giám sát' : 'AI sẵn sàng';
  }
  return 'Chờ kích hoạt';
}

export function CameraViewport({
  videoRef,
  ipImageRef,
  overlayCanvasRef,
  sourceType,
  cameraStatus,
  ipActiveMode,
  ipImageSrc,
  isMirrored,
  isMobile,
  envDiagnostics,
  isMonitoring,
  error,
  metrics,
  activeBanner,
  onStartDeviceCamera,
  onReconnect,
  onOpenIpConfig,
  onSwitchBackToDevice,
  onRetryAi,
  onIpStreamLost,
}: CameraViewportProps) {
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isViewportFullscreen, setIsViewportFullscreen] = useState(false);

  const isActive = cameraStatus === 'active';
  const showMjpegImg =
    sourceType === 'ip' && ipActiveMode === 'mjpeg' && Boolean(ipImageSrc);

  useEffect(() => {
    const syncFs = () => {
      setIsViewportFullscreen(
        Boolean(
          viewportContainerRef.current &&
            document.fullscreenElement === viewportContainerRef.current,
        ),
      );
    };
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const canToggleViewportFullscreen =
    typeof document !== 'undefined' &&
    typeof HTMLElement !== 'undefined' &&
    typeof HTMLElement.prototype.requestFullscreen === 'function';

  const handleToggleViewportFullscreen = () => {
    const el = viewportContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen().catch(() => {});
    } else if (!document.fullscreenElement) {
      void el.requestFullscreen().catch(() => {});
    }
  };

  const currentAppUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  const handleCopyUrl = async () => {
    if (!currentAppUrl) return;
    try {
      await navigator.clipboard.writeText(currentAppUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback copy for restricted mobile WebViews
      const textarea = document.createElement('textarea');
      textarea.value = currentAppUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2500);
      } catch {
        // Ignore
      }
      document.body.removeChild(textarea);
    }
  };

  // Real hardware stream indicator color (green / amber / red)
  const connectionDotClass = (() => {
    if (cameraStatus === 'active') {
      if (metrics.overallStatus === 'critical') return 'bg-red-500';
      if (metrics.overallStatus === 'warning') return 'bg-amber-400';
      return 'bg-emerald-400';
    }
    if (cameraStatus === 'requesting' || cameraStatus === 'connecting_ip') {
      return 'bg-amber-400';
    }
    return 'bg-red-500';
  })();

  const resolutionDisplay =
    metrics.frameWidth > 0 && metrics.frameHeight > 0
      ? `${metrics.frameWidth}×${metrics.frameHeight}`
      : '—';

  const showOpenExternalHelper =
    sourceType === 'device' &&
    (envDiagnostics.isInIframe || error?.isIframeBlocked || isMobile);

  const containerBorderClass = (() => {
    if (isActive && isMonitoring) {
      if (metrics.overallStatus === 'critical') {
        return 'border-2 border-red-500 ring-2 ring-red-500/20';
      }
      if (metrics.overallStatus === 'warning') {
        return 'border-2 border-amber-500 ring-2 ring-amber-500/20';
      }
      return 'border-2 border-emerald-500/80 ring-2 ring-emerald-500/15';
    }
    return 'border border-slate-300';
  })();

  return (
    <div
      ref={viewportContainerRef}
      className={`relative w-full aspect-[4/3] bg-slate-950 rounded-xl overflow-hidden select-none transition-colors duration-200 ${containerBorderClass}`}
    >
      {/* Real Hardware / HLS Video Stream */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover transition-opacity duration-200 ${
          isActive && !showMjpegImg
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none'
        } ${isMirrored ? '-scale-x-100' : ''}`}
      />

      {/* Real HTTP MJPEG IP Camera Stream (if selected and active) */}
      {showMjpegImg && (
        <img
          ref={ipImageRef}
          src={ipImageSrc}
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          onError={onIpStreamLost}
          alt="Luồng trực tiếp từ Camera IP"
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Real-time AI Face Tracking Canvas Overlay (0 boxes when no face) */}
      <canvas
        ref={overlayCanvasRef}
        className={`absolute inset-0 w-full h-full pointer-events-none ${
          isActive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Active Camera Live HUD Top Scrim */}
      {isActive && (
        <div className="absolute inset-x-0 top-0 px-3 py-2.5 bg-gradient-to-b from-black/75 via-black/40 to-transparent flex flex-wrap items-center justify-between gap-2 text-xs text-white">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${connectionDotClass}`}
              aria-hidden="true"
            />
            <span className="font-semibold whitespace-nowrap">
              {sourceType === 'ip' ? 'Camera IP' : 'Camera thật'}
            </span>
            <span className="text-white/50" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-200 truncate">
              {getAiStatusText(metrics, isMonitoring)}
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] sm:text-xs text-slate-100">
            <span>{resolutionDisplay}</span>
            <span className="text-white/45" aria-hidden="true">
              ·
            </span>
            <span>{metrics.fps} FPS</span>
          </div>
        </div>
      )}

      {/* Active Camera Live HUD Bottom Scrim */}
      {isActive && (
        <div className="absolute inset-x-0 bottom-0 px-3 py-2.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex flex-wrap items-center justify-between gap-2 text-xs text-white">
          <div className="flex items-center gap-2">
            <Sun
              className="w-3.5 h-3.5 text-slate-200 shrink-0"
              aria-hidden="true"
            />
            <span
              className={
                metrics.lighting === 'very_dark'
                  ? 'text-red-300 font-semibold'
                  : metrics.lighting === 'dim' || metrics.lighting === 'bright'
                    ? 'text-amber-300 font-medium'
                    : 'text-emerald-300 font-medium'
              }
            >
              {getLightingText(metrics.lighting)}
            </span>
            <span className="text-white/45" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-200">
              {metrics.proctorMode === 'room'
                ? `${metrics.faceCount}/${metrics.maxFacesCapacity} thí sinh`
                : `${metrics.faceCount} khuôn mặt`}
            </span>
            {metrics.proctorMode === 'room' && metrics.flaggedFaceCount > 0 && (
              <>
                <span className="text-white/45" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-amber-300 font-mono tabular-nums">
                  {metrics.flaggedFaceCount} bất thường
                </span>
              </>
            )}
            {metrics.proctorMode === 'single' &&
              metrics.antiSpoof.status !== 'standby' && (
                <>
                  <span className="text-white/45" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={
                      metrics.antiSpoof.status === 'suspect_photo' ||
                      metrics.antiSpoof.status === 'suspect_screen'
                        ? 'text-red-300 font-semibold'
                        : metrics.antiSpoof.status === 'live'
                          ? 'text-emerald-300 font-medium'
                          : 'text-slate-300'
                    }
                  >
                    {metrics.antiSpoof.status === 'suspect_photo'
                      ? 'Nghi ngờ ảnh tĩnh'
                      : metrics.antiSpoof.status === 'suspect_screen'
                        ? 'Nghi ngờ màn hình phụ'
                        : metrics.antiSpoof.status === 'live'
                          ? 'Thực thể sống'
                          : 'Đang xác thực thực thể'}
                  </span>
                </>
              )}
          </div>

          <div className="flex items-center gap-2 text-slate-200">
            {metrics.aiStatus === 'error' && (
              <button
                type="button"
                onClick={onRetryAi}
                className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-xs font-medium cursor-pointer"
              >
                Tải lại AI
              </button>
            )}
            {isMonitoring && (
              <span className="font-semibold text-red-300 tracking-wide whitespace-nowrap">
                ĐANG GHI NHẬN GIÁM SÁT
              </span>
            )}
            {canToggleViewportFullscreen && !isMonitoring && (
              <button
                type="button"
                onClick={handleToggleViewportFullscreen}
                aria-label={
                  isViewportFullscreen
                    ? 'Thoát phóng to khung camera'
                    : 'Phóng to khung camera'
                }
                title={
                  isViewportFullscreen
                    ? 'Thu nhỏ khung hình'
                    : 'Phóng to khung hình'
                }
                className="w-8 h-8 rounded-md bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {isViewportFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Actionable AI Load Failure Notice while Camera is Active */}
      {isActive && !activeBanner && metrics.aiStatus === 'error' && (
        <div
          role="alert"
          className="absolute top-12 inset-x-3 sm:inset-x-4 z-20 rounded-lg px-3.5 py-2.5 shadow-lg border border-red-400 bg-red-600/95 text-white flex flex-wrap items-center justify-between gap-2"
        >
          <div className="text-xs min-w-0 flex-1">
            <p className="font-bold">Không thể khởi chạy mô hình AI cục bộ</p>
            <p className="text-white/90 truncate mt-0.5">
              {metrics.aiError || 'Kiểm tra kết nối mạng lần đầu tải tệp mô hình AI hoặc trình duyệt WebGL.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRetryAi}
            className="min-h-[34px] px-3 rounded-md bg-white text-red-700 hover:bg-red-50 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            Tải lại AI
          </button>
        </div>
      )}

      {/* Floating Violation / Confirmation Banner (4 seconds) */}
      {activeBanner && isActive && (
        <div
          role="alert"
          className={`absolute top-12 inset-x-3 sm:inset-x-4 z-20 rounded-lg px-3.5 py-2.5 shadow-lg border backdrop-blur-sm flex items-start gap-2.5 transition-all duration-200 ${
            activeBanner.severity === 'critical'
              ? 'bg-red-600/95 border-red-400 text-white'
              : activeBanner.severity === 'warning'
                ? 'bg-amber-600/95 border-amber-300 text-white'
                : 'bg-emerald-700/95 border-emerald-400 text-white'
          }`}
        >
          {activeBanner.severity === 'critical' ? (
            <ShieldAlert
              className="w-5 h-5 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : activeBanner.severity === 'warning' ? (
            <AlertTriangle
              className="w-5 h-5 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="w-5 h-5 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold leading-snug">
              {activeBanner.label}
            </p>
            <p className="text-xs text-white/90 leading-snug mt-0.5">
              {activeBanner.detail}
            </p>
          </div>
        </div>
      )}

      {/* Idle State: Real Camera Permission Prompt (Zero Fake Feed) */}
      {cameraStatus === 'idle' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-5 sm:p-6 text-center bg-slate-900 overflow-y-auto">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center mb-3 sm:mb-4 shrink-0">
            {sourceType === 'ip' ? (
              <Router className="w-6 h-6 sm:w-7 sm:h-7 text-blue-400" aria-hidden="true" />
            ) : (
              <Camera className="w-6 h-6 sm:w-7 sm:h-7 text-blue-400" aria-hidden="true" />
            )}
          </div>

          {sourceType === 'device' ? (
            <>
              <h2 className="text-base sm:text-lg font-semibold text-white">
                Kết nối Camera thật để bắt đầu
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md mt-1.5 leading-relaxed">
                {isMobile
                  ? 'Hệ thống ưu tiên Camera Trước trên điện thoại và xử lý AI cục bộ 100% trên thiết bị.'
                  : 'Hệ thống tự động nhận diện webcam tích hợp hoặc camera USB rời. Hình ảnh chỉ xử lý cục bộ trên trình duyệt.'}
              </p>
              <button
                type="button"
                onClick={onStartDeviceCamera}
                className="mt-4 sm:mt-5 min-h-[46px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <Video className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Cấp quyền &amp; Bật Camera thật</span>
              </button>

              {isMobile && envDiagnostics.isInIframe && (
                <div className="mt-3.5 max-w-md text-[11px] sm:text-xs text-slate-300 bg-slate-800/80 border border-slate-700 rounded-lg px-3 py-2">
                  Đang mở trong khung nhúng trên điện thoại: nếu không hiện hộp thoại xin quyền camera, hãy{' '}
                  <a
                    href={currentAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-300 underline font-semibold"
                  >
                    mở trực tiếp trên Chrome / Safari
                  </a>
                  .
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="text-base sm:text-lg font-semibold text-white">
                Chế độ Camera IP Gia Đình (HTTP MJPEG / HLS)
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md mt-1.5 leading-relaxed">
                Nhập địa chỉ luồng HTTP MJPEG hoặc HLS (.m3u8) để giám sát bằng camera mạng thật. Không sử dụng hình ảnh giả lập.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenIpConfig}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Router className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Cấu hình &amp; Kết nối Camera IP</span>
                </button>
                <button
                  type="button"
                  onClick={onSwitchBackToDevice}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium border border-slate-700 transition-colors cursor-pointer"
                >
                  Dùng Camera Thiết Bị
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Requesting / Connecting State */}
      {(cameraStatus === 'requesting' || cameraStatus === 'connecting_ip') && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-900/95">
          <Loader2
            className="w-9 h-9 text-blue-400 animate-spin mb-3"
            aria-hidden="true"
          />
          <p className="text-sm sm:text-base font-semibold text-white">
            {cameraStatus === 'connecting_ip'
              ? 'Đang kết nối luồng Camera IP thật...'
              : 'Đang mở phần cứng Camera thật...'}
          </p>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-sm">
            {cameraStatus === 'connecting_ip'
              ? 'Đang xác thực tín hiệu video từ địa chỉ đã cấu hình.'
              : 'Vui lòng nhấn "Cho phép" (Allow) nếu trình duyệt hiển thị hộp thoại cấp quyền camera.'}
          </p>
        </div>
      )}

      {/* Error State with Honest Hardware / Mobile Iframe / RTSP Diagnostics */}
      {cameraStatus === 'error' && error && (
        <div className="absolute inset-0 flex flex-col items-center justify-start sm:justify-center p-4 sm:p-6 text-center bg-slate-900 overflow-y-auto">
          <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mb-2.5 shrink-0">
            <AlertTriangle
              className="w-5 h-5 text-red-400"
              aria-hidden="true"
            />
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-white max-w-lg leading-snug">
            {error.title}
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-lg leading-relaxed">
            {error.message}
          </p>

          <div className="mt-2.5 px-3.5 py-2.5 rounded-lg bg-slate-800/90 border border-slate-700 text-left max-w-lg w-full space-y-1.5">
            <p className="text-xs text-slate-200 leading-relaxed">
              <span className="font-semibold text-blue-300">Hướng khắc phục: </span>
              {error.guidance}
            </p>
            {error.technicalDetail && (
              <p className="text-[11px] font-mono text-slate-400 break-all pt-1 border-t border-slate-700/80">
                Chẩn đoán: {error.technicalDetail}
              </p>
            )}
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onReconnect}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Kết nối lại</span>
            </button>

            {showOpenExternalHelper && currentAppUrl && (
              <>
                <a
                  href={currentAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Mở bằng Chrome / Safari</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-medium border border-slate-600 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>Đã sao chép link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Sao chép link</span>
                    </>
                  )}
                </button>
              </>
            )}

            {sourceType === 'ip' && (
              <>
                <button
                  type="button"
                  onClick={onOpenIpConfig}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-medium border border-slate-600 transition-colors cursor-pointer"
                >
                  Sửa cấu hình IP
                </button>
                <button
                  type="button"
                  onClick={onSwitchBackToDevice}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  Quay về Camera Thiết Bị
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
