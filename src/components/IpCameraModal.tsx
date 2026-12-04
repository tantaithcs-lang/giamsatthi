import {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Router,
  Save,
  Terminal,
  Wifi,
  X,
} from 'lucide-react';
import type {
  IpCameraConfig,
  IpCameraDiagnostic,
  IpStreamProtocol,
} from '../types/proctoring';

interface IpCameraModalProps {
  isOpen: boolean;
  config: IpCameraConfig;
  configSaved: boolean;
  diagnostic: IpCameraDiagnostic;
  onChangeConfig: (patch: Partial<IpCameraConfig>) => void;
  onSaveConfig: () => void;
  onTestConnection: () => void;
  onConnectIp: () => void;
  onSwitchBackToDevice: () => void;
  onClose: () => void;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function IpCameraModal({
  isOpen,
  config,
  configSaved,
  diagnostic,
  onChangeConfig,
  onSaveConfig,
  onTestConnection,
  onConnectIp,
  onSwitchBackToDevice,
  onClose,
}: IpCameraModalProps) {
  const [activeTab, setActiveTab] = useState<'connect' | 'rtsp_bridge'>('connect');

  // Client-only RTSP bridge generator state (never hardcoded with user secrets)
  const [lanIp, setLanIp] = useState('192.168.1.2');
  const [rtspPort, setRtspPort] = useState('554');
  const [rtspUser, setRtspUser] = useState('admin');
  const [rtspPass, setRtspPass] = useState('');
  const [rtspPath, setRtspPath] = useState('onvif1');
  const [showPass, setShowPass] = useState(false);
  const [tunnelDomainInput, setTunnelDomainInput] = useState('');

  const encodedRtspUrl = useMemo(() => {
    const host = lanIp.trim() || '192.168.1.2';
    const port = rtspPort.trim() || '554';
    const user = encodeURIComponent(rtspUser.trim() || 'admin');
    const pass = encodeURIComponent(rtspPass);
    const cleanPath = rtspPath.trim().replace(/^\/+/, '') || 'onvif1';
    const auth = pass ? `${user}:${pass}@` : user ? `${user}@` : '';
    return `rtsp://${auth}${host}:${port}/${cleanPath}`;
  }, [lanIp, rtspPass, rtspPath, rtspPort, rtspUser]);

  const maskedRtspUrl = useMemo(() => {
    const host = lanIp.trim() || '192.168.1.2';
    const port = rtspPort.trim() || '554';
    const user = rtspUser.trim() || 'admin';
    const cleanPath = rtspPath.trim().replace(/^\/+/, '') || 'onvif1';
    const passPart = rtspPass ? ':••••••••' : '';
    return `rtsp://${user}${passPart}@${host}:${port}/${cleanPath}`;
  }, [lanIp, rtspPass, rtspPath, rtspPort, rtspUser]);

  const passwordHasSpecialChars = /[@:/?#[\]!$&'()*+,;= %]/.test(rtspPass);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isTesting = diagnostic.status === 'testing';

  const buildMediaMtxYaml = () => {
    return `# Cau hinh MediaMTX v1.x cho Camera IP (Yoosee / ONVIF)
# Duoc tao tu dong boi Giam Sat Thi Cu AI (tu dong ma hoa ky tu dac biet trong mat khau)
hls: true
hlsAddress: :8888
hlsAllowOrigins: ['*']
hlsAlwaysRemux: true
hlsVariant: mpegts
hlsSegmentCount: 5
hlsSegmentDuration: 1s

paths:
  yoosee:
    source: ${encodedRtspUrl}
    rtspTransport: automatic
    sourceOnDemand: false
`;
  };

  const buildWindowsBat = () => {
    return `@echo off
chcp 65001 >nul
title Cau noi Camera IP Yoosee - Giam Sat Thi Cu AI
echo ============================================================
echo   CAU NOI CAMERA IP RTSP -> HLS HTTPS (GIAM SAT THI CU AI)
echo ============================================================
echo.

if not exist "%~dp0mediamtx.yml" (
  echo [LOI] Khong tim thay file mediamtx.yml cung thu muc nay!
  echo Hay dat mediamtx.yml va mediamtx.exe cung thu muc roi chay lai.
  pause
  exit /b 1
)

if not exist "%~dp0mediamtx.exe" (
  echo [LOI] Chua co file mediamtx.exe trong thu muc nay.
  echo Hay tai MediaMTX Windows tai: https://github.com/bluenviron/mediamtx/releases
  echo Giai nen mediamtx.exe dat cung thu muc voi file .bat nay roi chay lai.
  pause
  exit /b 1
)

where cloudflared >nul 2>nul
if errorlevel 1 (
  if not exist "%~dp0cloudflared.exe" (
    echo [THONG BAO] Chua co cloudflared. Dang thu cai dat bang winget...
    winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  )
)

echo [1/2] Dang khoi chay MediaMTX ket noi camera RTSP...
echo       (Kiem tra cua so MediaMTX hien dong "[path yoosee] [RTSP source] ready" la thanh cong!)
start "MediaMTX Camera Bridge" cmd /k ""%~dp0mediamtx.exe" "%~dp0mediamtx.yml""
timeout /t 3 /nobreak >nul

echo [2/2] Dang mo duong truyen HTTPS Cloudflare Tunnel (cong 8888)...
echo Hay copy link https://....trycloudflare.com ben duoi va dan vao web app!
echo (Duong dan HLS se la: https://....trycloudflare.com/yoosee/index.m3u8)
echo.

if exist "%~dp0cloudflared.exe" (
  "%~dp0cloudflared.exe" tunnel --url http://localhost:8888
) else (
  cloudflared tunnel --url http://localhost:8888
)
pause
`;
  };

  const buildUnixScript = () => {
    return `#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"

if [ ! -f "$DIR/mediamtx.yml" ]; then
  echo "[LOI] Khong tim thay mediamtx.yml trong $DIR"
  exit 1
fi

echo "[1/2] Khoi chay MediaMTX..."
"$DIR/mediamtx" "$DIR/mediamtx.yml" &
MTX_PID=$!
trap 'kill $MTX_PID 2>/dev/null || true' EXIT
sleep 2

echo "[2/2] Mo Cloudflare HTTPS Tunnel cho cong 8888..."
echo "Copy link https://....trycloudflare.com ben duoi va dan vao web app!"
cloudflared tunnel --url http://localhost:8888
`;
  };

  const handleApplyTunnelUrl = () => {
    const raw = tunnelDomainInput.trim();
    if (!raw) return;
    let normalized = raw;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }
    normalized = normalized.replace(/\/+$/, '');
    const finalHlsUrl = normalized.endsWith('.m3u8')
      ? normalized
      : `${normalized}/yoosee/index.m3u8`;

    onChangeConfig({
      name: config.name || `Camera Yoosee (${lanIp.trim() || 'LAN'})`,
      url: finalHlsUrl,
      streamType: 'hls',
    });
    setActiveTab('connect');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ip-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#042544] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Router className="w-5 h-5 text-blue-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="ip-modal-title" className="text-base font-bold leading-tight truncate">
                Cấu hình Camera IP Gia Đình
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                Hỗ trợ HTTP MJPEG / HLS và Trợ lý tạo cầu nối Camera RTSP / Yoosee
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại cấu hình Camera IP"
            className="w-10 h-10 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="px-5 pt-3.5 bg-slate-50 border-b border-slate-200 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('connect')}
            className={`min-h-[42px] px-3.5 rounded-t-lg text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'connect'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Kết nối HTTP / HLS
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rtsp_bridge')}
            className={`min-h-[42px] px-3.5 rounded-t-lg text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === 'rtsp_bridge'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tạo cầu nối Yoosee / RTSP</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto proctor-scroll">
          {activeTab === 'connect' ? (
            <>
              <div>
                <label
                  htmlFor="ip-cam-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Tên hiển thị Camera IP
                </label>
                <input
                  id="ip-cam-name"
                  type="text"
                  value={config.name}
                  onChange={(e) => onChangeConfig({name: e.target.value})}
                  placeholder="Ví dụ: Camera Yoosee Phòng Thi"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="ip-cam-url"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Đường dẫn luồng (HTTPS HLS .m3u8 hoặc HTTP MJPEG)
                </label>
                <input
                  id="ip-cam-url"
                  type="url"
                  value={config.url}
                  onChange={(e) => onChangeConfig({url: e.target.value})}
                  placeholder="https://xxxx.trycloudflare.com/yoosee/index.m3u8"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 font-mono text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Đang dùng camera Yoosee mạng LAN (<code className="font-mono text-slate-700">192.168.x.x:554</code>)? Chuyển sang tab{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('rtsp_bridge')}
                    className="text-blue-700 font-semibold underline cursor-pointer"
                  >
                    Tạo cầu nối Yoosee / RTSP
                  </button>{' '}
                  để tải sẵn bộ file cấu hình chạy trong 1 cú nhấp.
                </p>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Định dạng luồng
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {id: 'auto', label: 'Tự nhận diện'},
                      {id: 'mjpeg', label: 'HTTP MJPEG'},
                      {id: 'hls', label: 'HLS (.m3u8)'},
                    ] as Array<{id: IpStreamProtocol; label: string}>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeConfig({streamType: opt.id})}
                      className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                        config.streamType === opt.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Action Buttons: Save + Test Connection */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onSaveConfig}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-slate-600" aria-hidden="true" />
                  <span>{configSaved ? 'Đã lưu cấu hình' : 'Lưu cấu hình'}</span>
                </button>

                <button
                  type="button"
                  onClick={onTestConnection}
                  disabled={isTesting}
                  className="min-h-[44px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                >
                  {isTesting ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wifi className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Kiểm tra kết nối</span>
                </button>
              </div>

              {/* Honest Diagnostic Result Box */}
              <div
                className={`rounded-lg border p-3.5 text-xs space-y-1.5 ${
                  diagnostic.status === 'connected'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : diagnostic.status === 'error'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-start gap-2">
                  {diagnostic.status === 'connected' ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : diagnostic.status === 'error' ? (
                    <AlertTriangle
                      className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : diagnostic.status === 'testing' ? (
                    <Loader2
                      className="w-4 h-4 text-blue-600 animate-spin shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <Router
                      className="w-4 h-4 text-slate-500 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold text-sm">{diagnostic.title}</p>
                    <p className="leading-relaxed">{diagnostic.reason}</p>
                    {diagnostic.guidance && (
                      <p className="pt-1 border-t border-current/15 leading-relaxed">
                        <strong>Hướng dẫn khắc phục:</strong> {diagnostic.guidance}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* TAB 2: Yoosee / ONVIF RTSP Bridge Generator */
            <div className="space-y-4">
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
                <strong>Vì sao cần chạy cầu nối cục bộ trên máy tính cùng Wi-Fi?</strong>{' '}
                Địa chỉ <code className="font-mono font-semibold">192.168.x.x</code> là IP nội bộ trong router gia đình nên máy chủ web ngoài internet không thể truy cập trực tiếp, đồng thời trình duyệt không hỗ trợ RTSP. Bộ file tải bên dưới chỉ xử lý trên máy của bạn (không gửi mật khẩu lên mạng).
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rtsp-ip" className="block text-xs font-semibold text-slate-700 mb-1">
                    IP Camera nội bộ
                  </label>
                  <input
                    id="rtsp-ip"
                    type="text"
                    value={lanIp}
                    onChange={(e) => setLanIp(e.target.value)}
                    placeholder="192.168.1.2"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rtsp-port" className="block text-xs font-semibold text-slate-700 mb-1">
                    Cổng RTSP &amp; Luồng (Type)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="rtsp-port"
                      type="text"
                      value={rtspPort}
                      onChange={(e) => setRtspPort(e.target.value)}
                      placeholder="554"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                    <input
                      aria-label="Đường dẫn luồng RTSP"
                      type="text"
                      value={rtspPath}
                      onChange={(e) => setRtspPath(e.target.value)}
                      placeholder="onvif1"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="rtsp-user" className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên đăng nhập (Username)
                  </label>
                  <input
                    id="rtsp-user"
                    type="text"
                    value={rtspUser}
                    onChange={(e) => setRtspUser(e.target.value)}
                    placeholder="admin"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rtsp-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                    Mật khẩu RTSP
                  </label>
                  <div className="relative">
                    <input
                      id="rtsp-pass"
                      type={showPass ? 'text' : 'password'}
                      value={rtspPass}
                      onChange={(e) => setRtspPass(e.target.value)}
                      placeholder="Nhập mật khẩu RTSP của camera"
                      className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-slate-300 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPass ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Encoded RTSP URL check */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="text-[11px] font-semibold text-slate-600">
                  Chuỗi RTSP sẽ ghi vào file mediamtx.yml:
                </div>
                <div className="font-mono text-xs text-slate-900 break-all">
                  {showPass ? encodedRtspUrl : maskedRtspUrl}
                </div>
                {passwordHasSpecialChars && (
                  <p className="text-[11px] text-emerald-700 font-medium">
                    Đã tự động mã hóa ký tự đặc biệt (ví dụ <code className="font-mono">@</code> → <code className="font-mono">%40</code>) để MediaMTX không bị lỗi cú pháp URL.
                  </p>
                )}
              </div>

              {/* 1-Click Downloadable Files */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  Bước 1: Tải file cấu hình &amp; file chạy tự động về máy tính (đặt cùng thư mục với <code className="font-mono">mediamtx.exe</code>)
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadTextFile('mediamtx.yml', buildMediaMtxYaml(), 'text/yaml;charset=utf-8')}
                    className="min-h-[42px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Tải mediamtx.yml</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('chay-camera-yoosee.bat', buildWindowsBat())}
                    className="min-h-[42px] px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Tải file chạy Windows (.bat)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('chay-camera-yoosee.sh', buildUnixScript())}
                    className="min-h-[42px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>macOS / Linux (.sh)</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Paste Cloudflare Tunnel domain -> auto-fill HLS URL */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <label
                  htmlFor="cf-tunnel-url"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Bước 2: Sau khi chạy file <code className="font-mono">.bat</code>, dán đường dẫn <code className="font-mono">https://....trycloudflare.com</code> vào đây:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="cf-tunnel-url"
                    type="url"
                    value={tunnelDomainInput}
                    onChange={(e) => setTunnelDomainInput(e.target.value)}
                    placeholder="https://ten-ngau-nhien.trycloudflare.com"
                    className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-300 font-mono text-xs sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleApplyTunnelUrl}
                    disabled={!tunnelDomainInput.trim()}
                    className="min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    Điền link HLS tự động
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              onSwitchBackToDevice();
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700 transition-colors cursor-pointer"
          >
            Quay về Camera Thiết Bị
          </button>

          <button
            type="button"
            onClick={() => {
              onSaveConfig();
              onConnectIp();
              onClose();
            }}
            className="min-h-[44px] px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Kết nối Camera IP
          </button>
        </div>
      </div>
    </div>
  );
}
