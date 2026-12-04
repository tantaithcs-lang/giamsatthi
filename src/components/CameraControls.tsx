import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Laptop,
  Play,
  RefreshCw,
  Router,
  Smartphone,
  Square,
  SwitchCamera,
} from 'lucide-react';
import type {
  CameraDeviceInfo,
  CameraSourceType,
  CameraStatus,
  FacingMode,
  HardwareCameraInfo,
  IpCameraConfig,
  ProctorMetrics,
} from '../types/proctoring';

interface CameraControlsProps {
  isMobile: boolean;
  sourceType: CameraSourceType;
  cameraStatus: CameraStatus;
  devices: CameraDeviceInfo[];
  selectedDeviceId: string;
  facingMode: FacingMode;
  isMirrored: boolean;
  hardwareInfo: HardwareCameraInfo | null;
  ipConfig: IpCameraConfig;
  metrics: ProctorMetrics;
  isMonitoring: boolean;
  onSwitchSource: (next: CameraSourceType) => void;
  onSelectDevice: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onSwitchFacing: (mode: FacingMode) => void;
  onToggleFacing: () => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onReconnect: () => void;
  onOpenIpConfig: () => void;
  onConnectIp: () => void;
  onManualCapture: () => void;
  onStartMonitoring: () => void;
  onEndMonitoring: () => void;
}

export function CameraControls({
  isMobile,
  sourceType,
  cameraStatus,
  devices,
  selectedDeviceId,
  facingMode,
  isMirrored,
  hardwareInfo,
  ipConfig,
  metrics,
  isMonitoring,
  onSwitchSource,
  onSelectDevice,
  onRefreshDevices,
  onSwitchFacing,
  onToggleFacing,
  onStartCamera,
  onStopCamera,
  onReconnect,
  onOpenIpConfig,
  onConnectIp,
  onManualCapture,
  onStartMonitoring,
  onEndMonitoring,
}: CameraControlsProps) {
  const isActive = cameraStatus === 'active';
  const isBusy = cameraStatus === 'requesting' || cameraStatus === 'connecting_ip';
  const isLensLocked = isMonitoring && isActive;

  return (
    <div className="space-y-3">
      {/* Camera Source Switcher + Hardware Quick Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Segmented Source Switcher: Device Camera vs Family IP Camera */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 w-full sm:w-auto"
            role="tablist"
            aria-label="Chọn nguồn camera"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceType === 'device'}
              disabled={isMonitoring && sourceType !== 'device'}
              title={
                isMonitoring && sourceType !== 'device'
                  ? 'Kết thúc giám sát trước khi đổi nguồn camera'
                  : undefined
              }
              onClick={() => onSwitchSource('device')}
              className={`flex-1 sm:flex-none min-h-[40px] px-3.5 rounded-md text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                sourceType === 'device'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isMobile ? (
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Laptop className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>Camera Thiết Bị</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceType === 'ip'}
              disabled={isMonitoring && sourceType !== 'ip'}
              title={
                isMonitoring && sourceType !== 'ip'
                  ? 'Kết thúc giám sát trước khi đổi nguồn camera'
                  : undefined
              }
              onClick={() => onSwitchSource('ip')}
              className={`flex-1 sm:flex-none min-h-[40px] px-3.5 rounded-md text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                sourceType === 'ip'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Router className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Camera IP Gia Đình</span>
            </button>
          </div>

          {/* Right Quick Actions: Manual Snapshot + Stop/Reconnect */}
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {isActive && (
              <button
                type="button"
                onClick={onManualCapture}
                className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4 shrink-0 text-blue-600" aria-hidden="true" />
                <span>Chụp ảnh xác thực thủ công</span>
              </button>
            )}

            {isActive ? (
              <button
                type="button"
                onClick={onStopCamera}
                disabled={isMonitoring}
                title={
                  isMonitoring
                    ? 'Hãy kết thúc phiên giám sát trước khi tắt camera'
                    : 'Tắt camera thật và giải phóng phần cứng'
                }
                className="min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <CameraOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Tắt camera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={sourceType === 'ip' ? onConnectIp : onStartCamera}
                disabled={isBusy}
                className="min-h-[44px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{cameraStatus === 'error' ? 'Kết nối lại' : 'Bật camera'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Device-specific Hardware Controls */}
        {sourceType === 'device' ? (
          isMobile ? (
            /* Mobile / Tablet: Front Camera | Rear Camera + Quick Switch + Optional Direct Lens Picker */
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <div className="grid grid-cols-2 gap-2 flex-1 min-w-[210px]">
                  <button
                    type="button"
                    onClick={() => onSwitchFacing('user')}
                    disabled={isBusy || isLensLocked}
                    title={
                      isLensLocked
                        ? 'Kết thúc phiên thi trước khi đổi ống kính camera'
                        : undefined
                    }
                    className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                      facingMode === 'user'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Camera Trước
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchFacing('environment')}
                    disabled={isBusy || isLensLocked}
                    title={
                      isLensLocked
                        ? 'Kết thúc phiên thi trước khi đổi ống kính camera'
                        : undefined
                    }
                    className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                      facingMode === 'environment'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Camera Sau
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onToggleFacing}
                  disabled={isBusy || isLensLocked}
                  title={
                    isLensLocked
                      ? 'Kết thúc phiên thi trước khi đổi ống kính camera'
                      : undefined
                  }
                  className="min-h-[44px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <SwitchCamera className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Đổi camera</span>
                </button>
              </div>

              {devices.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Chọn ống kính camera cụ thể trên điện thoại"
                    value={selectedDeviceId}
                    onChange={(e) => onSelectDevice(e.target.value)}
                    disabled={isBusy || isLensLocked}
                    className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  >
                    {devices.map((dev, index) => (
                      <option key={dev.deviceId || index} value={dev.deviceId}>
                        {dev.label || `Ống kính Camera #${index + 1}`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={onRefreshDevices}
                    disabled={isLensLocked}
                    aria-label="Làm mới danh sách ống kính"
                    className="min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed text-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Desktop / Laptop: Webcam / USB Dropdown + Refresh Device List */
            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
              <label
                htmlFor="desktop-camera-select"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Thiết bị Webcam / USB:
              </label>
              <select
                id="desktop-camera-select"
                value={selectedDeviceId}
                onChange={(e) => onSelectDevice(e.target.value)}
                disabled={isBusy || isLensLocked || devices.length === 0}
                className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
              >
                {devices.length === 0 ? (
                  <option value="">
                    Chưa liệt kê thiết bị (bấm Cấp quyền Camera)
                  </option>
                ) : (
                  devices.map((dev, index) => (
                    <option key={dev.deviceId || index} value={dev.deviceId}>
                      {dev.label || `Webcam / USB Camera #${index + 1}`}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={onRefreshDevices}
                className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Làm mới danh sách thiết bị camera"
              >
                <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Làm mới thiết bị</span>
              </button>
              <button
                type="button"
                onClick={onReconnect}
                disabled={isBusy}
                className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Kết nối lại
              </button>
            </div>
          )
        ) : (
          /* IP Camera Inline Summary & Actions */
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-800 truncate">
                {ipConfig.name || 'Camera IP Gia Đình'}
              </p>
              <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                {ipConfig.url ? ipConfig.url : 'Chưa thiết lập địa chỉ HTTP MJPEG / HLS'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenIpConfig}
                disabled={isLensLocked}
                className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-medium text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Cấu hình URL
              </button>
              <button
                type="button"
                onClick={onConnectIp}
                disabled={isBusy || isLensLocked}
                className="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Kết nối luồng IP
              </button>
            </div>
          </div>
        )}

        {/* Real Hardware Sensor Telemetry Strip */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
          <span className="font-medium text-slate-800">
            Cảm biến: {hardwareInfo?.label || 'Chưa kích hoạt'}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span>
            Nền tảng: {isMobile ? 'Điện thoại / Tablet' : 'Máy tính (PC / Laptop)'}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums">
            Độ phân giải:{' '}
            {metrics.frameWidth > 0
              ? `${metrics.frameWidth}×${metrics.frameHeight}`
              : hardwareInfo
                ? `${hardwareInfo.width}×${hardwareInfo.height}`
                : '—'}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1">
            <FlipHorizontal2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            {isMirrored ? 'Lật gương: Bật' : 'Lật gương: Tắt'}
          </span>
          {hardwareInfo?.fallbackApplied && (
            <>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-amber-700 font-medium">
                Đã tự hạ về 640×480 để tương thích phần cứng
              </span>
            </>
          )}
        </div>
      </div>

      {/* Large Primary Action CTA: Start Monitoring / End & View Report */}
      <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
        {!isMonitoring ? (
          <button
            type="button"
            onClick={onStartMonitoring}
            disabled={!isActive || metrics.aiStatus === 'loading'}
            className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-500 text-white text-base font-bold transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-not-allowed shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <Play className="w-5 h-5 fill-current shrink-0" aria-hidden="true" />
            <span>
              {!isActive
                ? 'Bật Camera thật để bắt đầu giám sát'
                : metrics.aiStatus === 'loading'
                  ? 'Đang khởi tạo mô hình AI cục bộ...'
                  : 'Bắt đầu giám sát'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onEndMonitoring}
            className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-base font-bold transition-colors flex items-center justify-center gap-2.5 cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            <Square className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
            <span>Kết thúc &amp; Xem báo cáo</span>
          </button>
        )}
      </div>
    </div>
  );
}
