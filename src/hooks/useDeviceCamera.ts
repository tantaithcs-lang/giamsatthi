import {useCallback, useEffect, useRef, useState} from 'react';
import Hls from 'hls.js';
import type {
  CameraDeviceInfo,
  CameraErrorInfo,
  CameraSourceType,
  CameraStatus,
  EnvironmentDiagnostics,
  FacingMode,
  HardwareCameraInfo,
  IpCameraConfig,
  IpCameraDiagnostic,
} from '../types/proctoring';

const IP_CAMERA_STORAGE_KEY = 'giamsat_ip_camera_config_v1';

const DEFAULT_IP_CONFIG: IpCameraConfig = {
  name: 'Camera IP Phòng Thi',
  url: '',
  streamType: 'auto',
};

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const mobileRegex = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
  const isIpadOS =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return mobileRegex.test(ua) || isIpadOS || (coarsePointer && window.innerWidth < 1024);
}

function detectEnvironmentDiagnostics(): EnvironmentDiagnostics {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isInIframe: false,
      isSecureContext: true,
      hasGetUserMedia: false,
      cameraPolicyAllowed: null,
      isIOS: false,
      isAndroid: false,
    };
  }

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  let cameraPolicyAllowed: boolean | null = null;
  try {
    const docAny = document as unknown as {
      permissionsPolicy?: {allowsFeature?: (feature: string) => boolean};
      featurePolicy?: {allowsFeature?: (feature: string) => boolean};
    };
    if (typeof docAny.permissionsPolicy?.allowsFeature === 'function') {
      cameraPolicyAllowed = docAny.permissionsPolicy.allowsFeature('camera');
    } else if (typeof docAny.featurePolicy?.allowsFeature === 'function') {
      cameraPolicyAllowed = docAny.featurePolicy.allowsFeature('camera');
    }
  } catch {
    cameraPolicyAllowed = null;
  }

  return {
    isInIframe,
    isSecureContext: Boolean(window.isSecureContext),
    hasGetUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
    cameraPolicyAllowed,
    isIOS,
    isAndroid,
  };
}

function loadSavedIpConfig(): IpCameraConfig {
  try {
    const raw = localStorage.getItem(IP_CAMERA_STORAGE_KEY);
    if (!raw) return DEFAULT_IP_CONFIG;
    const parsed = JSON.parse(raw) as Partial<IpCameraConfig>;
    return {
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name
          : DEFAULT_IP_CONFIG.name,
      url: typeof parsed.url === 'string' ? parsed.url : '',
      streamType:
        parsed.streamType === 'mjpeg' ||
        parsed.streamType === 'hls' ||
        parsed.streamType === 'auto'
          ? parsed.streamType
          : 'auto',
    };
  } catch {
    return DEFAULT_IP_CONFIG;
  }
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function mapMediaError(
  error: unknown,
  env: EnvironmentDiagnostics,
  mobile: boolean,
): CameraErrorInfo {
  const err = error as {name?: string; message?: string} | null;
  const name = err?.name || 'UnknownError';
  const rawMsg = err?.message ? `${name}: ${err.message}` : name;

  if (env.cameraPolicyAllowed === false) {
    return {
      code: 'IframeBlocked',
      title: 'Khung nhúng AI Studio trên điện thoại đang chặn quyền Camera',
      message:
        'Ứng dụng đang mở bên trong trình xem nhúng (iframe/WebView) không cấp quyền phần cứng camera cho trang con.',
      guidance:
        'Hãy bấm nút "Mở bằng trình duyệt Chrome / Safari" bên dưới (hoặc sao chép link ứng dụng dán vào Safari/Chrome trên điện thoại) để bật Camera Trước và Camera Sau trực tiếp.',
      technicalDetail: `Permissions-Policy camera=blocked · ${rawMsg}`,
      isIframeBlocked: true,
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (mobile && env.isInIframe) {
      return {
        code: 'NotAllowedError',
        title: 'AI Studio App / Trình duyệt di động chưa cấp quyền Camera',
        message:
          'Khi mở trong khung xem trước của AI Studio trên điện thoại, iOS/Android thường chặn hộp thoại xin quyền camera trong iframe hoặc ứng dụng chưa có quyền Máy ảnh.',
        guidance: env.isIOS
          ? 'Cách 1 (Khuyên dùng): Bấm "Mở bằng Safari / Chrome" hoặc sao chép đường dẫn mở trực tiếp trên Safari. Cách 2: Vào Cài đặt iPhone → Safari (hoặc ứng dụng đang mở) → Camera → Cho phép, rồi tải lại.'
          : 'Cách 1 (Khuyên dùng): Bấm "Mở bằng trình duyệt Chrome" bên dưới để thoát khỏi khung nhúng AI Studio. Cách 2: Vào Cài đặt điện thoại → Ứng dụng → Chrome → Quyền → Máy ảnh → Cho phép.',
        technicalDetail: rawMsg,
        isIframeBlocked: true,
      };
    }

    return {
      code: 'NotAllowedError',
      title: 'Chưa được cấp quyền truy cập Camera',
      message:
        'Trình duyệt đang chặn quyền sử dụng camera. Hệ thống chỉ hoạt động với camera thật và không dùng hình ảnh giả lập.',
      guidance: mobile
        ? 'Trên điện thoại: Nhấn biểu tượng ổ khóa/cài đặt bên cạnh thanh địa chỉ → Quyền trang web → Camera → Cho phép, sau đó bấm "Kết nối lại". Nếu đang mở trong WebView/App nhúng, hãy mở link trực tiếp bằng Chrome hoặc Safari.'
        : 'Nhấn vào biểu tượng ổ khóa hoặc biểu tượng camera trên thanh địa chỉ trình duyệt, chọn "Cho phép" (Allow) cho Camera rồi bấm "Kết nối lại".',
      technicalDetail: rawMsg,
      isIframeBlocked: env.isInIframe,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NotFoundError',
      title: 'Không tìm thấy thiết bị Camera',
      message:
        'Hệ thống không phát hiện thấy camera trước/sau hoặc webcam USB nào khả dụng trên trình duyệt này.',
      guidance: mobile
        ? 'Hãy thử mở ứng dụng trực tiếp trên Chrome (Android) hoặc Safari (iPhone) thay vì trình duyệt nhúng trong ứng dụng, rồi bấm "Kết nối lại".'
        : 'Hãy kiểm tra cáp USB webcam, bật công tắc vật lý/phím tắt camera trên laptop, sau đó bấm "Làm mới thiết bị" hoặc "Kết nối lại".',
      technicalDetail: rawMsg,
      isIframeBlocked: env.isInIframe,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      code: 'NotReadableError',
      title: 'Camera đang bận hoặc bị hệ điều hành khóa tạm thời',
      message:
        'Không thể khởi động luồng hình ảnh vì phần cứng camera đang bị ứng dụng khác chiếm dụng hoặc cảm biến chưa kịp giải phóng.',
      guidance: mobile
        ? 'Hãy đóng các ứng dụng/tab khác đang dùng camera (Camera hệ thống, Zalo, Messenger, Meet...), chờ 2 giây rồi bấm "Kết nối lại". Nếu vẫn lỗi trong AI Studio App, hãy mở bằng Chrome/Safari.'
        : 'Hãy tắt các ứng dụng đang dùng camera (Zoom, Google Meet, Microsoft Teams, Zalo, OBS...) rồi bấm "Kết nối lại".',
      technicalDetail: rawMsg,
      isIframeBlocked: env.isInIframe,
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSupportedError') {
    return {
      code: 'OverconstrainedError',
      title: 'Ống kính hoặc độ phân giải không tương thích',
      message:
        'Camera trên thiết bị không hỗ trợ đúng cấu hình ống kính yêu cầu.',
      guidance:
        'Hãy bấm "Kết nối lại" để hệ thống tự động mở camera mặc định ở chế độ tương thích cao, hoặc chọn trực tiếp một camera trong danh sách thiết bị.',
      technicalDetail: rawMsg,
    };
  }

  if (name === 'SecurityError') {
    return {
      code: 'SecurityError',
      title: 'Kết nối không bảo mật (Yêu cầu HTTPS)',
      message:
        'Trình duyệt yêu cầu kết nối HTTPS an toàn để cấp quyền truy cập phần cứng camera.',
      guidance:
        'Vui lòng mở ứng dụng qua đường dẫn HTTPS hợp lệ trên Chrome hoặc Safari.',
      technicalDetail: rawMsg,
      isIframeBlocked: env.isInIframe,
    };
  }

  return {
    code: 'UnknownError',
    title: 'Không thể khởi động Camera thật',
    message: err?.message || 'Đã xảy ra lỗi phần cứng khi kết nối tới camera.',
    guidance: mobile
      ? 'Nếu bạn đang mở trong AI Studio App trên điện thoại, hãy bấm "Mở bằng trình duyệt Chrome / Safari" để trình duyệt cấp quyền trực tiếp cho Camera Trước & Sau.'
      : 'Hãy kiểm tra kết nối thiết bị, cấp quyền trình duyệt và bấm "Kết nối lại".',
    technicalDetail: rawMsg,
    isIframeBlocked: env.isInIframe,
  };
}

export function detectIpProtocol(
  rawUrl: string,
  preferred: IpCameraConfig['streamType'],
): 'rtsp' | 'hls' | 'mjpeg' | 'invalid' {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'invalid';
  const lower = trimmed.toLowerCase();

  if (
    lower.startsWith('rtsp://') ||
    lower.startsWith('rtsps://') ||
    lower.startsWith('rtmp://')
  ) {
    return 'rtsp';
  }
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
    return 'invalid';
  }
  if (preferred === 'hls') return 'hls';
  if (preferred === 'mjpeg') return 'mjpeg';
  if (lower.includes('.m3u8') || lower.includes('/hls')) {
    return 'hls';
  }
  return 'mjpeg';
}

export interface UseDeviceCameraReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  ipImageRef: React.RefObject<HTMLImageElement | null>;
  isMobile: boolean;
  envDiagnostics: EnvironmentDiagnostics;
  sourceType: CameraSourceType;
  status: CameraStatus;
  devices: CameraDeviceInfo[];
  selectedDeviceId: string;
  facingMode: FacingMode;
  isMirrored: boolean;
  hardwareInfo: HardwareCameraInfo | null;
  error: CameraErrorInfo | null;
  ipConfig: IpCameraConfig;
  ipConfigSaved: boolean;
  ipDiagnostic: IpCameraDiagnostic;
  ipActiveMode: 'none' | 'hls' | 'mjpeg';
  ipImageSrc: string;
  startDeviceCamera: (opts?: {
    deviceId?: string;
    facing?: FacingMode;
  }) => Promise<boolean>;
  stopCamera: () => void;
  reconnectCamera: () => Promise<void>;
  refreshDevices: () => Promise<CameraDeviceInfo[]>;
  selectDevice: (deviceId: string) => Promise<void>;
  switchFacingMode: (mode: FacingMode) => Promise<void>;
  toggleFacingMode: () => Promise<void>;
  switchSourceType: (next: CameraSourceType) => void;
  updateIpConfig: (patch: Partial<IpCameraConfig>) => void;
  saveIpConfig: () => void;
  testIpConnection: () => Promise<IpCameraDiagnostic>;
  connectIpCamera: () => Promise<boolean>;
  reportIpStreamLost: () => void;
}

export function useDeviceCamera(): UseDeviceCameraReturn {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ipImageRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const requestIdRef = useRef(0);

  const [isMobile, setIsMobile] = useState<boolean>(() => detectMobileDevice());
  const [envDiagnostics, setEnvDiagnostics] = useState<EnvironmentDiagnostics>(() =>
    detectEnvironmentDiagnostics(),
  );
  const [sourceType, setSourceType] = useState<CameraSourceType>('device');
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<FacingMode>('user');
  const [isMirrored, setIsMirrored] = useState<boolean>(true);
  const [hardwareInfo, setHardwareInfo] = useState<HardwareCameraInfo | null>(null);
  const [error, setError] = useState<CameraErrorInfo | null>(null);

  const [ipConfig, setIpConfig] = useState<IpCameraConfig>(() => loadSavedIpConfig());
  const [ipConfigSaved, setIpConfigSaved] = useState<boolean>(false);
  const [ipActiveMode, setIpActiveMode] = useState<'none' | 'hls' | 'mjpeg'>('none');
  const [ipImageSrc, setIpImageSrc] = useState<string>('');
  const [ipDiagnostic, setIpDiagnostic] = useState<IpCameraDiagnostic>({
    status: 'idle',
    protocolDetected: 'unknown',
    title: 'Chưa kiểm tra kết nối',
    reason:
      'Nhập địa chỉ HTTP MJPEG hoặc HLS (.m3u8) của Camera IP rồi nhấn "Kiểm tra kết nối".',
  });

  /** Strictly releases all hardware tracks & HLS instances before any switch/stop */
  const stopAllHardware = useCallback((): boolean => {
    requestIdRef.current += 1;
    let hadActiveStream = false;

    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore cleanup errors
      }
      hlsRef.current = null;
    }

    if (streamRef.current) {
      hadActiveStream = true;
      const tracks = streamRef.current.getTracks();
      for (const track of tracks) {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }

    const videoEl = videoRef.current;
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.srcObject = null;
        if (videoEl.hasAttribute('src')) {
          videoEl.removeAttribute('src');
        }
      } catch {
        // Ignore video reset errors
      }
    }

    setIpActiveMode('none');
    setIpImageSrc('');
    return hadActiveStream;
  }, []);

  const refreshDevices = useCallback(async (): Promise<CameraDeviceInfo[]> => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label?.trim() || `Camera thiết bị #${idx + 1}`,
          groupId: d.groupId,
        }));
      setDevices(videoInputs);
      return videoInputs;
    } catch {
      return [];
    }
  }, []);

  const determineMirrorForTrack = useCallback(
    (track: MediaStreamTrack, requestedFacing: FacingMode, mobile: boolean): boolean => {
      const settings = track.getSettings?.();
      const trackFacing = settings?.facingMode;
      const labelLower = (track.label || '').toLowerCase();

      if (trackFacing === 'environment') return false;
      if (trackFacing === 'user') return true;
      if (
        labelLower.includes('back') ||
        labelLower.includes('rear') ||
        labelLower.includes('environment') ||
        labelLower.includes('sau')
      ) {
        return false;
      }
      if (
        labelLower.includes('front') ||
        labelLower.includes('user') ||
        labelLower.includes('trước') ||
        labelLower.includes('facetime')
      ) {
        return true;
      }
      if (mobile) return requestedFacing === 'user';
      return true;
    },
    [],
  );

  const startDeviceCamera = useCallback(
    async (opts?: {deviceId?: string; facing?: FacingMode}): Promise<boolean> => {
      const env = detectEnvironmentDiagnostics();
      const mobile = detectMobileDevice();
      setEnvDiagnostics(env);
      setIsMobile(mobile);

      if (!env.hasGetUserMedia) {
        setError({
          code: 'UnsupportedBrowser',
          title: 'Trình duyệt trong ứng dụng chưa hỗ trợ Camera WebRTC',
          message: !env.isSecureContext
            ? 'Trang đang chạy ngoài kết nối HTTPS an toàn nên trình duyệt chặn API Camera.'
            : 'Trình duyệt nhúng hiện tại (WebView / AI Studio App) không cung cấp API navigator.mediaDevices.getUserMedia.',
          guidance:
            'Hãy bấm "Mở bằng trình duyệt Chrome / Safari" bên dưới (hoặc sao chép liên kết dán vào Chrome trên Android / Safari trên iPhone) để dùng Camera Trước & Sau.',
          technicalDetail: `secureContext=${String(env.isSecureContext)}, inIframe=${String(env.isInIframe)}, mediaDevices=${String(Boolean(navigator.mediaDevices))}`,
          isIframeBlocked: true,
        });
        setStatus('error');
        return false;
      }

      if (env.cameraPolicyAllowed === false) {
        setError(
          mapMediaError(
            {
              name: 'NotAllowedError',
              message: 'Permissions-Policy blocked camera inside iframe',
            },
            env,
            mobile,
          ),
        );
        setStatus('error');
        return false;
      }

      // Always stop existing hardware tracks before opening a new stream
      const hadActiveStream = stopAllHardware();
      const myReqId = requestIdRef.current;

      const targetFacing = opts?.facing ?? facingMode;
      const explicitDeviceId =
        opts?.deviceId !== undefined ? opts.deviceId : !mobile ? selectedDeviceId : '';

      setSourceType('device');
      setError(null);
      setStatus('requesting');

      // Mobile hardware HAL (Android Chrome / iOS Safari) needs a short pause after track.stop()
      // before opening the opposite lens, otherwise it throws NotReadableError / AbortError.
      if (mobile && hadActiveStream) {
        await waitMs(240);
        if (myReqId !== requestIdRef.current) return false;
      }

      let fallbackApplied = false;

      // Build ordered progressive fallback attempts so mobile front/rear cameras work across iOS & Android
      const buildConstraintQueue = async (): Promise<
        Array<{constraints: MediaStreamConstraints; isFallback: boolean}>
      > => {
        const queue: Array<{constraints: MediaStreamConstraints; isFallback: boolean}> = [];

        if (explicitDeviceId) {
          queue.push({
            constraints: {
              audio: false,
              video: {
                deviceId: {exact: explicitDeviceId},
                width: {ideal: mobile ? 1280 : 1920},
                height: {ideal: mobile ? 720 : 1080},
              },
            },
            isFallback: false,
          });
          if (!mobile) {
            queue.push({
              constraints: {
                audio: false,
                video: {
                  deviceId: {exact: explicitDeviceId},
                  width: {ideal: 1280},
                  height: {ideal: 720},
                },
              },
              isFallback: false,
            });
          }
          queue.push({
            constraints: {
              audio: false,
              video: {
                deviceId: {exact: explicitDeviceId},
                width: {ideal: 640},
                height: {ideal: 480},
              },
            },
            isFallback: true,
          });
          queue.push({
            constraints: {
              audio: false,
              video: {deviceId: {exact: explicitDeviceId}},
            },
            isFallback: true,
          });
        } else if (mobile) {
          // On mobile: if user explicitly switched front/rear, try exact facingMode first without strict frameRate cap
          if (opts?.facing !== undefined) {
            queue.push({
              constraints: {
                audio: false,
                video: {
                  facingMode: {exact: targetFacing},
                  width: {ideal: 1280},
                  height: {ideal: 720},
                },
              },
              isFallback: false,
            });
            queue.push({
              constraints: {
                audio: false,
                video: {
                  facingMode: {exact: targetFacing},
                  width: {ideal: 640},
                  height: {ideal: 480},
                },
              },
              isFallback: true,
            });
            queue.push({
              constraints: {
                audio: false,
                video: {facingMode: {exact: targetFacing}},
              },
              isFallback: true,
            });
          }

          // Ideal facingMode (broadest compatibility across iOS Safari & Android Chrome)
          queue.push({
            constraints: {
              audio: false,
              video: {
                facingMode: {ideal: targetFacing},
                width: {ideal: 1280},
                height: {ideal: 720},
              },
            },
            isFallback: false,
          });
          queue.push({
            constraints: {
              audio: false,
              video: {
                facingMode: {ideal: targetFacing},
                width: {ideal: 640},
                height: {ideal: 480},
              },
            },
            isFallback: true,
          });

          // Label-based deviceId fallback for Android ROMs where facingMode is ignored
          const currentDevices = await refreshDevices();
          const matchedByLabel = currentDevices.find((d) => {
            const lbl = d.label.toLowerCase();
            if (targetFacing === 'environment') {
              return (
                lbl.includes('back') ||
                lbl.includes('rear') ||
                lbl.includes('environment') ||
                lbl.includes('camera2 0')
              );
            }
            return (
              lbl.includes('front') ||
              lbl.includes('user') ||
              lbl.includes('selfie') ||
              lbl.includes('camera2 1')
            );
          });
          if (matchedByLabel?.deviceId) {
            queue.push({
              constraints: {
                audio: false,
                video: {
                  deviceId: {exact: matchedByLabel.deviceId},
                  width: {ideal: 640},
                  height: {ideal: 480},
                },
              },
              isFallback: true,
            });
          }

          // Bare minimum constraint as last resort before reporting failure
          queue.push({
            constraints: {audio: false, video: true},
            isFallback: true,
          });
        } else {
          // Desktop default webcam / USB camera: prefer Full HD 1080p for multi-face classroom clarity
          queue.push({
            constraints: {
              audio: false,
              video: {
                width: {ideal: 1920},
                height: {ideal: 1080},
              },
            },
            isFallback: false,
          });
          queue.push({
            constraints: {
              audio: false,
              video: {
                width: {ideal: 1280},
                height: {ideal: 720},
              },
            },
            isFallback: false,
          });
          queue.push({
            constraints: {
              audio: false,
              video: {
                width: {ideal: 640},
                height: {ideal: 480},
              },
            },
            isFallback: true,
          });
          queue.push({
            constraints: {audio: false, video: true},
            isFallback: true,
          });
        }

        return queue;
      };

      const acquireStream = async (): Promise<MediaStream> => {
        const attempts = await buildConstraintQueue();
        let lastError: unknown = null;

        for (let i = 0; i < attempts.length; i++) {
          if (myReqId !== requestIdRef.current) {
            throw new DOMException('Cancelled', 'AbortError');
          }
          const attempt = attempts[i];
          try {
            const stream = await navigator.mediaDevices.getUserMedia(
              attempt.constraints,
            );
            fallbackApplied = attempt.isFallback;
            return stream;
          } catch (err) {
            lastError = err;
            const errName = (err as {name?: string})?.name || '';
            // Permission or security errors won't be solved by retrying looser constraints
            if (
              errName === 'NotAllowedError' ||
              errName === 'PermissionDeniedError' ||
              errName === 'SecurityError'
            ) {
              throw err;
            }
            // Brief backoff if mobile hardware reported temporary lock
            if (
              mobile &&
              (errName === 'NotReadableError' || errName === 'AbortError')
            ) {
              await waitMs(180);
            }
          }
        }

        throw lastError || new Error('Không thể khởi tạo luồng camera thật.');
      };

      try {
        const stream = await acquireStream();

        if (myReqId !== requestIdRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return false;
        }

        streamRef.current = stream;
        const videoTrack = stream.getVideoTracks()[0];
        const settings = videoTrack?.getSettings?.() || {};

        const mirror = videoTrack
          ? determineMirrorForTrack(videoTrack, targetFacing, mobile)
          : targetFacing === 'user';
        setIsMirrored(mirror);

        if (
          settings.facingMode === 'environment' ||
          settings.facingMode === 'user'
        ) {
          setFacingMode(settings.facingMode);
        } else {
          setFacingMode(targetFacing);
        }

        if (settings.deviceId) {
          setSelectedDeviceId(settings.deviceId);
        }

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.muted = true;
          videoEl.playsInline = true;
          videoEl.setAttribute('playsinline', 'true');
          videoEl.setAttribute('webkit-playsinline', 'true');
          videoEl.srcObject = stream;

          // Wait briefly for metadata on iOS/Android before triggering play()
          await new Promise<void>((resolve) => {
            if (videoEl.readyState >= 1) {
              resolve();
              return;
            }
            const onReady = () => {
              videoEl.removeEventListener('loadedmetadata', onReady);
              resolve();
            };
            videoEl.addEventListener('loadedmetadata', onReady);
            window.setTimeout(() => {
              videoEl.removeEventListener('loadedmetadata', onReady);
              resolve();
            }, 1500);
          });

          if (myReqId !== requestIdRef.current) {
            return false;
          }

          await videoEl.play().catch(() => {});
        }

        const updatedDevices = await refreshDevices();
        const matched = updatedDevices.find(
          (d) => d.deviceId === settings.deviceId,
        );

        setHardwareInfo({
          label:
            videoTrack?.label ||
            matched?.label ||
            (mobile
              ? targetFacing === 'user'
                ? 'Camera Trước'
                : 'Camera Sau'
              : 'Webcam thiết bị'),
          deviceId: settings.deviceId || explicitDeviceId || '',
          width: settings.width || videoEl?.videoWidth || 640,
          height: settings.height || videoEl?.videoHeight || 480,
          frameRate: settings.frameRate ? Math.round(settings.frameRate) : null,
          facingMode: settings.facingMode || (mobile ? targetFacing : null),
          fallbackApplied,
        });

        if (videoTrack) {
          videoTrack.onended = () => {
            if (
              myReqId === requestIdRef.current &&
              streamRef.current === stream
            ) {
              setStatus('error');
              setError({
                code: 'NotFoundError',
                title: 'Kết nối Camera đã bị ngắt',
                message:
                  'Luồng hình ảnh từ thiết bị camera vừa dừng đột ngột (có thể bạn vừa chuyển ứng dụng hoặc cáp USB bị lỏng).',
                guidance: 'Kiểm tra lại phần cứng camera và nhấn "Kết nối lại".',
              });
            }
          };
        }

        setStatus('active');
        return true;
      } catch (err) {
        if (myReqId !== requestIdRef.current) {
          return false;
        }
        const mapped = mapMediaError(err, env, mobile);
        setError(mapped);
        setHardwareInfo(null);
        setStatus('error');
        return false;
      }
    },
    [
      determineMirrorForTrack,
      facingMode,
      refreshDevices,
      selectedDeviceId,
      stopAllHardware,
    ],
  );

  const stopCamera = useCallback(() => {
    stopAllHardware();
    setStatus('idle');
    setError(null);
    setHardwareInfo(null);
  }, [stopAllHardware]);

  const selectDevice = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      await startDeviceCamera({deviceId});
    },
    [startDeviceCamera],
  );

  const switchFacingMode = useCallback(
    async (mode: FacingMode) => {
      setFacingMode(mode);
      await startDeviceCamera({facing: mode, deviceId: ''});
    },
    [startDeviceCamera],
  );

  const toggleFacingMode = useCallback(async () => {
    const next: FacingMode = facingMode === 'user' ? 'environment' : 'user';
    await switchFacingMode(next);
  }, [facingMode, switchFacingMode]);

  const updateIpConfig = useCallback((patch: Partial<IpCameraConfig>) => {
    setIpConfig((prev) => ({...prev, ...patch}));
    setIpConfigSaved(false);
  }, []);

  const saveIpConfig = useCallback(() => {
    try {
      localStorage.setItem(IP_CAMERA_STORAGE_KEY, JSON.stringify(ipConfig));
      setIpConfigSaved(true);
    } catch {
      setIpConfigSaved(false);
    }
  }, [ipConfig]);

  const evaluateIpUrlBasics = useCallback(
    (cfg: IpCameraConfig): IpCameraDiagnostic | null => {
      const url = cfg.url.trim();
      const proto = detectIpProtocol(url, cfg.streamType);

      if (!url) {
        return {
          status: 'error',
          protocolDetected: 'invalid',
          title: 'Chưa nhập đường dẫn luồng Camera IP',
          reason:
            'Vui lòng nhập địa chỉ HTTP MJPEG hoặc HLS (.m3u8) của camera mạng.',
          guidance:
            'Ví dụ MJPEG: https://ip-camera/mjpeg hoặc HLS: https://ip-camera/stream/index.m3u8',
        };
      }

      if (proto === 'rtsp') {
        return {
          status: 'error',
          protocolDetected: 'rtsp',
          title: 'Trình duyệt không hỗ trợ trực tiếp giao thức RTSP / RTMP',
          reason:
            'Các trình duyệt web chuẩn (Chrome, Safari, Edge, Firefox) không có bộ giải mã RTSP trực tiếp vì lý do bảo mật và chuẩn web.',
          guidance:
            'Cách chuyển đổi thật: Dùng MediaMTX, go2rtc hoặc FFmpeg trên máy cục bộ/NAS để phát lại luồng RTSP sang HTTP HLS (.m3u8) hoặc HTTP MJPEG có bật CORS (Access-Control-Allow-Origin: *), sau đó dán đường dẫn HTTP/HTTPS vào đây.',
        };
      }

      if (proto === 'invalid') {
        return {
          status: 'error',
          protocolDetected: 'invalid',
          title: 'Định dạng URL không hợp lệ',
          reason: 'Đường dẫn phải bắt đầu bằng http:// hoặc https://.',
          guidance:
            'Kiểm tra lại địa chỉ IP/tên miền của camera hoặc bộ chuyển đổi luồng HTTP/HLS.',
        };
      }

      if (
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        url.toLowerCase().startsWith('http://')
      ) {
        return {
          status: 'error',
          protocolDetected: proto,
          title: 'Bị chặn nội dung hỗn hợp (HTTP trên trang HTTPS)',
          reason:
            'Ứng dụng đang chạy trên HTTPS nhưng luồng Camera IP dùng HTTP không mã hóa nên trình duyệt sẽ chặn tải luồng.',
          guidance:
            'Hãy cấp chứng chỉ HTTPS cho cổng phát luồng Camera IP (ví dụ qua reverse proxy Caddy/Nginx hoặc Cloudflare Tunnel), hoặc quay về dùng Camera Thiết Bị.',
        };
      }

      return null;
    },
    [],
  );

  const testIpConnection = useCallback(async (): Promise<IpCameraDiagnostic> => {
    const basicIssue = evaluateIpUrlBasics(ipConfig);
    if (basicIssue) {
      setIpDiagnostic(basicIssue);
      return basicIssue;
    }

    const url = ipConfig.url.trim();
    const proto = detectIpProtocol(url, ipConfig.streamType);

    setIpDiagnostic({
      status: 'testing',
      protocolDetected: proto,
      title: 'Đang kiểm tra kết nối luồng thật...',
      reason: `Đang gửi yêu cầu xác thực tới ${url}`,
    });

    if (proto === 'hls') {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 7000);
        const res = await fetch(url, {
          method: 'GET',
          mode: 'cors',
          signal: controller.signal,
        });
        window.clearTimeout(timer);

        if (!res.ok) {
          const is404 = res.status === 404;
          const diag: IpCameraDiagnostic = {
            status: 'error',
            protocolDetected: 'hls',
            title: is404
              ? 'Máy chủ HLS trả về HTTP 404 (Luồng camera chưa sẵn sàng)'
              : `Máy chủ HLS trả về mã lỗi HTTP ${res.status}`,
            reason: is404
              ? 'Cloudflare Tunnel và MediaMTX đã kết nối thành công, nhưng luồng /yoosee/index.m3u8 chưa được tạo ra.'
              : 'Không thể đọc tệp playlist .m3u8 từ địa chỉ đã nhập.',
            guidance: is404
              ? 'Hãy mở cửa sổ MediaMTX trên máy tính kiểm tra log: (1) Đảm bảo đã tải và chạy đúng file mediamtx.yml mới nhất có mục paths -> yoosee; (2) Kiểm tra MediaMTX có báo "[RTSP source] ready" chưa (nếu báo 401/timeout hãy kiểm tra mật khẩu RTSP có mã hóa @ thành %40 và thử đổi onvif1 sang onvif2).'
              : 'Kiểm tra đường dẫn luồng HLS, tài khoản xác thực hoặc trạng thái hoạt động của camera IP.',
          };
          setIpDiagnostic(diag);
          return diag;
        }

        const text = await res.text();
        if (!text.includes('#EXTM3U')) {
          const diag: IpCameraDiagnostic = {
            status: 'error',
            protocolDetected: 'hls',
            title: 'Phản hồi không phải luồng HLS hợp lệ',
            reason:
              'Địa chỉ có phản hồi nhưng nội dung không chứa định dạng playlist #EXTM3U.',
            guidance:
              'Nếu đây là luồng ảnh động MJPEG, hãy chuyển loại luồng sang "HTTP MJPEG" rồi thử lại.',
          };
          setIpDiagnostic(diag);
          return diag;
        }

        const diag: IpCameraDiagnostic = {
          status: 'connected',
          protocolDetected: 'hls',
          title: 'Luồng HLS hợp lệ và sẵn sàng kết nối',
          reason:
            'Đã xác thực thành công playlist #EXTM3U với đầy đủ quyền CORS cho AI phân tích.',
        };
        setIpDiagnostic(diag);
        return diag;
      } catch (err) {
        const isAbort = (err as {name?: string})?.name === 'AbortError';
        const diag: IpCameraDiagnostic = {
          status: 'error',
          protocolDetected: 'hls',
          title: isAbort
            ? 'Hết thời gian chờ kết nối Camera IP'
            : 'Không thể kết nối luồng HLS (Lỗi mạng hoặc CORS)',
          reason: isAbort
            ? 'Camera IP không phản hồi trong 7 giây.'
            : 'Trình duyệt không thể tải playlist do máy chủ Camera IP chưa bật CORS (Access-Control-Allow-Origin) hoặc sai địa chỉ.',
          guidance:
            'Hãy kiểm tra camera đang hoạt động trong cùng mạng, bật header CORS trên bộ phát HLS/MediaMTX, hoặc chuyển về Camera Thiết Bị.',
        };
        setIpDiagnostic(diag);
        return diag;
      }
    }

    return new Promise<IpCameraDiagnostic>((resolve) => {
      const probe = new Image();
      probe.crossOrigin = 'anonymous';
      let settled = false;

      const finish = (diag: IpCameraDiagnostic) => {
        if (settled) return;
        settled = true;
        probe.onload = null;
        probe.onerror = null;
        probe.src = '';
        setIpDiagnostic(diag);
        resolve(diag);
      };

      const timeout = window.setTimeout(() => {
        finish({
          status: 'error',
          protocolDetected: 'mjpeg',
          title: 'Hết thời gian chờ luồng HTTP MJPEG',
          reason:
            'Không nhận được khung hình thật từ địa chỉ Camera IP sau 7 giây.',
          guidance:
            'Kiểm tra địa chỉ IP, cổng phát sóng, tường lửa hoặc bật CORS trên máy chủ phát MJPEG.',
        });
      }, 7000);

      probe.onload = () => {
        window.clearTimeout(timeout);
        const w = probe.naturalWidth || 640;
        const h = probe.naturalHeight || 480;
        finish({
          status: 'connected',
          protocolDetected: 'mjpeg',
          title: 'Kết nối luồng HTTP MJPEG thành công',
          reason: `Đã nhận khung hình thật (${w}×${h}px) và sẵn sàng phân tích AI.`,
          measuredWidth: w,
          measuredHeight: h,
        });
      };

      probe.onerror = () => {
        window.clearTimeout(timeout);
        finish({
          status: 'error',
          protocolDetected: 'mjpeg',
          title: 'Không thể tải luồng HTTP MJPEG',
          reason:
            'Địa chỉ không trả về khung hình ảnh hợp lệ, yêu cầu xác thực mật khẩu, hoặc máy chủ Camera IP chặn CORS.',
          guidance:
            'Nếu camera chỉ phát RTSP, hãy dùng MediaMTX/go2rtc chuyển sang HTTP MJPEG/HLS có bật CORS, hoặc quay về dùng Camera Thiết Bị.',
        });
      };

      probe.src = url;
    });
  }, [evaluateIpUrlBasics, ipConfig]);

  const connectIpCamera = useCallback(async (): Promise<boolean> => {
    stopAllHardware();
    const myReqId = requestIdRef.current;
    setSourceType('ip');
    setIsMirrored(false);
    setError(null);
    setHardwareInfo(null);

    const basicIssue = evaluateIpUrlBasics(ipConfig);
    if (basicIssue) {
      setIpDiagnostic(basicIssue);
      setError({
        code: 'IpStreamError',
        title: basicIssue.title,
        message: basicIssue.reason,
        guidance:
          basicIssue.guidance ||
          'Vui lòng kiểm tra cấu hình Camera IP hoặc quay về Camera Thiết Bị.',
      });
      setStatus('error');
      return false;
    }

    const url = ipConfig.url.trim();
    const proto = detectIpProtocol(url, ipConfig.streamType);
    setStatus('connecting_ip');

    if (proto === 'hls') {
      const videoEl = videoRef.current;
      if (!videoEl) {
        setStatus('error');
        return false;
      }

      videoEl.crossOrigin = 'anonymous';
      videoEl.muted = true;
      videoEl.playsInline = true;

      if (Hls.isSupported()) {
        return new Promise<boolean>((resolve) => {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
          });
          hlsRef.current = hls;
          let settled = false;

          const settle = (ok: boolean) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(connectTimeout);
            resolve(ok);
          };

          const fail = (title: string, reason: string, guidance: string) => {
            if (myReqId !== requestIdRef.current) {
              settle(false);
              return;
            }
            hls.destroy();
            if (hlsRef.current === hls) hlsRef.current = null;
            setIpDiagnostic({
              status: 'error',
              protocolDetected: 'hls',
              title,
              reason,
              guidance,
            });
            setError({code: 'IpStreamError', title, message: reason, guidance});
            setStatus('error');
            setIpActiveMode('none');
            settle(false);
          };

          // Guard against stalled HLS servers / tunnels that never emit MANIFEST_PARSED or fatal error
          const connectTimeout = window.setTimeout(() => {
            fail(
              'Hết thời gian kết nối luồng Camera IP (HLS)',
              'Không nhận được dữ liệu luồng HLS sau 12 giây.',
              'Kiểm tra xem MediaMTX và Cloudflare Tunnel còn đang chạy trên máy tính không, rồi bấm "Kết nối lại".',
            );
          }, 12_000);

          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (myReqId !== requestIdRef.current) {
              settle(false);
              return;
            }
            void videoEl
              .play()
              .then(() => {
                if (myReqId !== requestIdRef.current) {
                  settle(false);
                  return;
                }
                setIpActiveMode('hls');
                setStatus('active');
                setHardwareInfo({
                  label: ipConfig.name || 'Camera IP (HLS)',
                  deviceId: 'ip-hls',
                  width: videoEl.videoWidth || 1280,
                  height: videoEl.videoHeight || 720,
                  frameRate: null,
                  facingMode: null,
                  fallbackApplied: false,
                });
                setIpDiagnostic({
                  status: 'connected',
                  protocolDetected: 'hls',
                  title: 'Đang phát luồng Camera IP (HLS)',
                  reason: `Đang kết nối trực tiếp tới ${url}`,
                });
                settle(true);
              })
              .catch(() => {
                fail(
                  'Không thể phát video HLS',
                  'Trình duyệt không thể khởi chạy luồng video từ địa chỉ đã nhập.',
                  'Thử kiểm tra định dạng mã hóa H.264/AAC của luồng HLS hoặc quay về Camera Thiết Bị.',
                );
              });
          });

          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (data.fatal) {
              fail(
                'Lỗi kết nối luồng Camera IP (HLS)',
                `Không thể tải hoặc giải mã luồng HLS (${data.details}).`,
                'Kiểm tra lại địa chỉ .m3u8, đảm bảo máy chủ bật CORS (Access-Control-Allow-Origin: *) và chạy qua HTTPS, hoặc chuyển về Camera Thiết Bị.',
              );
            }
          });

          hls.loadSource(url);
          hls.attachMedia(videoEl);
        });
      }

      if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        videoEl.src = url;
        try {
          await videoEl.play();
          if (myReqId !== requestIdRef.current) return false;
          setIpActiveMode('hls');
          setStatus('active');
          setHardwareInfo({
            label: ipConfig.name || 'Camera IP (HLS)',
            deviceId: 'ip-hls',
            width: videoEl.videoWidth || 1280,
            height: videoEl.videoHeight || 720,
            frameRate: null,
            facingMode: null,
            fallbackApplied: false,
          });
          return true;
        } catch {
          const msg =
            'Không thể phát luồng HLS trên trình duyệt Safari hiện tại.';
          setError({
            code: 'IpStreamError',
            title: 'Lỗi phát luồng HLS',
            message: msg,
            guidance:
              'Kiểm tra địa chỉ .m3u8 và quyền CORS, hoặc quay về Camera Thiết Bị.',
          });
          setStatus('error');
          return false;
        }
      }

      setError({
        code: 'IpStreamError',
        title: 'Trình duyệt không hỗ trợ giải mã HLS',
        message:
          'Trình duyệt hiện tại không hỗ trợ MediaSource Extensions cho HLS.',
        guidance:
          'Hãy chuyển sang Chrome/Edge/Safari mới nhất hoặc quay về Camera Thiết Bị.',
      });
      setStatus('error');
      return false;
    }

    const testResult = await testIpConnection();
    if (myReqId !== requestIdRef.current) return false;

    if (testResult.status !== 'connected') {
      setError({
        code: 'IpStreamError',
        title: testResult.title,
        message: testResult.reason,
        guidance:
          testResult.guidance ||
          'Kiểm tra kết nối HTTP MJPEG/CORS hoặc quay về Camera Thiết Bị.',
      });
      setStatus('error');
      return false;
    }

    setIpImageSrc(url);
    setIpActiveMode('mjpeg');
    setStatus('active');
    setHardwareInfo({
      label: ipConfig.name || 'Camera IP (HTTP MJPEG)',
      deviceId: 'ip-mjpeg',
      width: testResult.measuredWidth || 640,
      height: testResult.measuredHeight || 480,
      frameRate: null,
      facingMode: null,
      fallbackApplied: false,
    });
    return true;
  }, [evaluateIpUrlBasics, ipConfig, stopAllHardware, testIpConnection]);

  const reportIpStreamLost = useCallback(() => {
    stopAllHardware();
    setError({
      code: 'IpStreamError',
      title: 'Luồng Camera IP vừa bị gián đoạn',
      message:
        'Kết nối tới máy chủ hình ảnh HTTP MJPEG bị ngắt đột ngột trong khi đang hoạt động.',
      guidance:
        'Kiểm tra kết nối Wi-Fi, nguồn điện Camera IP hoặc nhấn "Kết nối lại".',
    });
    setStatus('error');
  }, [stopAllHardware]);

  const reconnectCamera = useCallback(async () => {
    if (sourceType === 'ip') {
      await connectIpCamera();
    } else {
      await startDeviceCamera();
    }
  }, [connectIpCamera, sourceType, startDeviceCamera]);

  const switchSourceType = useCallback(
    (next: CameraSourceType) => {
      if (next === sourceType) return;
      stopAllHardware();
      setError(null);
      setHardwareInfo(null);
      setStatus('idle');
      setSourceType(next);
      setIsMirrored(next === 'device');
    },
    [sourceType, stopAllHardware],
  );

  // Detect resize / orientation & subscribe to hardware devicechange events.
  // Only auto-start on desktop when camera permission is already granted;
  // on mobile or inside iframes wait for an explicit user tap (required by iOS/Android WebKit).
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(detectMobileDevice());
      setEnvDiagnostics(detectEnvironmentDiagnostics());
    };
    window.addEventListener('resize', handleResize);
    void refreshDevices();

    const handleDeviceChange = () => {
      void refreshDevices();
    };
    navigator.mediaDevices?.addEventListener?.(
      'devicechange',
      handleDeviceChange,
    );

    const env = detectEnvironmentDiagnostics();
    const mobile = detectMobileDevice();
    if (!mobile && !env.isInIframe && navigator.permissions?.query) {
      void navigator.permissions
        .query({name: 'camera' as PermissionName})
        .then((permStatus) => {
          if (permStatus.state === 'granted') {
            void startDeviceCamera();
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      navigator.mediaDevices?.removeEventListener?.(
        'devicechange',
        handleDeviceChange,
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Guaranteed hardware track cleanup on unmount
  useEffect(() => {
    return () => {
      stopAllHardware();
    };
  }, [stopAllHardware]);

  return {
    videoRef,
    ipImageRef,
    isMobile,
    envDiagnostics,
    sourceType,
    status,
    devices,
    selectedDeviceId,
    facingMode,
    isMirrored,
    hardwareInfo,
    error,
    ipConfig,
    ipConfigSaved,
    ipDiagnostic,
    ipActiveMode,
    ipImageSrc,
    startDeviceCamera,
    stopCamera,
    reconnectCamera,
    refreshDevices,
    selectDevice,
    switchFacingMode,
    toggleFacingMode,
    switchSourceType,
    updateIpConfig,
    saveIpConfig,
    testIpConnection,
    connectIpCamera,
    reportIpStreamLost,
  };
}
