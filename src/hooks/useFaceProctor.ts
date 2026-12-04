import {useCallback, useEffect, useRef, useState} from 'react';
import {FaceLandmarker, FilesetResolver} from '@mediapipe/tasks-vision';
import {AntiSpoofAnalyzer, type LandmarkPoint} from '../utils/antiSpoof';
import {MultiFaceTracker} from '../utils/multiFaceTracker';
import {
  ROOM_MODE_MAX_FACES,
  SINGLE_MODE_MAX_FACES,
  type AiEngineStatus,
  type AntiSpoofTelemetry,
  type CameraSourceType,
  type CameraStatus,
  type DetectedFace,
  type LightingLevel,
  type NeighborPairLink,
  type PostureStatus,
  type ProctorMetrics,
  type ProctorMode,
  type SensitivityPreset,
  type SeverityLevel,
  type SnapshotHighlightBox,
  type TrackedCandidateState,
  type ViolationType,
} from '../types/proctoring';

const LOCAL_MODEL_ASSET_URL = '/models/face_landmarker.task';
const CDN_MODEL_ASSET_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const LOCAL_WASM_PATH = '/mediapipe-wasm';
const CDN_WASM_PATH =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';

async function resolveModelAssetUrl(): Promise<string> {
  try {
    const resp = await fetch(LOCAL_MODEL_ASSET_URL, {method: 'HEAD'});
    const ct = resp.headers.get('content-type') || '';
    // Ensure Vite SPA fallback didn't return index.html
    if (resp.ok && !ct.includes('text/html')) {
      return LOCAL_MODEL_ASSET_URL;
    }
  } catch {
    // Fall back to CDN below
  }
  return CDN_MODEL_ASSET_URL;
}

export interface ViolationTriggerPayload {
  type: ViolationType;
  label: string;
  detail: string;
  severity: 'warning' | 'critical';
  durationSec: number;
  trackId?: string;
  highlightBoxes?: SnapshotHighlightBox[];
}

interface UseFaceProctorOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  ipImageRef: React.RefObject<HTMLImageElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  cameraStatus: CameraStatus;
  sourceType: CameraSourceType;
  ipActiveMode: 'none' | 'hls' | 'mjpeg';
  isMirrored: boolean;
  isMonitoring: boolean;
  proctorMode: ProctorMode;
  sensitivity: SensitivityPreset;
  onViolationDetected: (payload: ViolationTriggerPayload) => void;
}

interface UseFaceProctorReturn {
  metrics: ProctorMetrics;
  retryLoadAi: () => void;
  resetTrackedSeats: () => void;
  captureSnapshot: (
    captionText?: string,
    highlightBoxes?: SnapshotHighlightBox[],
  ) => string | null;
}

const INITIAL_ANTI_SPOOF: AntiSpoofTelemetry = {
  status: 'standby',
  blinkCount: 0,
  photoRiskPct: 0,
  screenRiskPct: 0,
  microMotionLevel: 'unknown',
  reason: null,
};

function createInitialMetrics(proctorMode: ProctorMode): ProctorMetrics {
  return {
    proctorMode,
    maxFacesCapacity:
      proctorMode === 'room' ? ROOM_MODE_MAX_FACES : SINGLE_MODE_MAX_FACES,
    aiStatus: 'idle',
    aiDelegate: null,
    aiError: null,
    fps: 0,
    frameWidth: 0,
    frameHeight: 0,
    brightness: 0,
    lighting: 'unknown',
    faceCount: 0,
    flaggedFaceCount: 0,
    trackedCandidates: [],
    posture: 'standby',
    yawDeg: 0,
    pitchDeg: 0,
    overallStatus: 'normal',
    activeIssueLabel: null,
    activeIssueSeconds: 0,
    holdThresholdSec: 2,
    antiSpoof: INITIAL_ANTI_SPOOF,
  };
}

function computeEulerFromMatrix(data: number[]): {
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
} {
  // Column-major 4x4 transformation matrix from MediaPipe FaceLandmarker
  const m00 = data[0];
  const m01 = data[4];
  const m02 = data[8];
  const m10 = data[1];
  const m11 = data[5];
  const m12 = data[9];
  const m20 = data[2];
  const m21 = data[6];
  const m22 = data[10];

  const sy = Math.sqrt(m00 * m00 + m10 * m10);
  let pitchRad: number;
  let yawRad: number;
  let rollRad: number;

  if (sy > 1e-6) {
    pitchRad = Math.atan2(m21, m22);
    yawRad = Math.atan2(-m20, sy);
    rollRad = Math.atan2(m10, m00);
  } else {
    pitchRad = Math.atan2(-m12, m11);
    yawRad = Math.atan2(-m20, sy);
    rollRad = 0;
  }

  const toDeg = 180 / Math.PI;
  const yawDeg = Math.max(-75, Math.min(75, yawRad * toDeg));
  const pitchDeg = Math.max(-65, Math.min(65, pitchRad * toDeg));
  const rollDeg = rollRad * toDeg;

  void m01;
  void m02;

  return {yawDeg, pitchDeg, rollDeg};
}

function computeGeometricPose(
  landmarks: Array<{x: number; y: number; z: number}>,
): {yawDeg: number; pitchDeg: number; mouthRatio: number} {
  const nose = landmarks[1];
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const mouthLeft = landmarks[78];
  const mouthRight = landmarks[308];
  const mouthTop = landmarks[13];
  const mouthBottom = landmarks[14];

  let yawDeg = 0;
  let pitchDeg = 0;
  if (nose && leftEye && rightEye && forehead && chin) {
    const eyeCenterX = (leftEye.x + rightEye.x) * 0.5;
    const eyeDist = Math.max(0.01, Math.abs(rightEye.x - leftEye.x));
    const yawRatio = (nose.x - eyeCenterX) / eyeDist;
    yawDeg = Math.max(-60, Math.min(60, yawRatio * 72));

    const eyeCenterY = (leftEye.y + rightEye.y) * 0.5;
    const faceHeight = Math.max(0.01, Math.abs(chin.y - forehead.y));
    const noseVerticalRatio = (nose.y - eyeCenterY) / faceHeight;
    pitchDeg = Math.max(-45, Math.min(55, (noseVerticalRatio - 0.27) * 145));
  }

  let mouthRatio = 0;
  if (mouthLeft && mouthRight && mouthTop && mouthBottom) {
    const mw = Math.hypot(mouthRight.x - mouthLeft.x, mouthRight.y - mouthLeft.y);
    const mh = Math.hypot(mouthBottom.x - mouthTop.x, mouthBottom.y - mouthTop.y);
    mouthRatio = mw > 1e-4 ? mh / mw : 0;
  }

  return {yawDeg, pitchDeg, mouthRatio};
}

function evaluateLighting(avgLuma: number, stdDev: number): LightingLevel {
  if (avgLuma < 26 || (avgLuma < 42 && stdDev < 11)) {
    return 'very_dark';
  }
  if (avgLuma < 68) {
    return 'dim';
  }
  if (avgLuma > 218) {
    return 'bright';
  }
  return 'good';
}

export function useFaceProctor({
  videoRef,
  ipImageRef,
  overlayCanvasRef,
  cameraStatus,
  sourceType,
  ipActiveMode,
  isMirrored,
  isMonitoring,
  proctorMode,
  sensitivity,
  onViolationDetected,
}: UseFaceProctorOptions): UseFaceProctorReturn {
  const [metrics, setMetrics] = useState<ProctorMetrics>(() =>
    createInitialMetrics(proctorMode),
  );
  const [reloadCounter, setReloadCounter] = useState(0);

  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const aiStatusRef = useRef<AiEngineStatus>('idle');
  const aiDelegateRef = useRef<'GPU' | 'CPU' | null>(null);
  const aiErrorRef = useRef<string | null>(null);
  const forceCpuRef = useRef<boolean>(false);
  const consecutiveErrorsRef = useRef<number>(0);

  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  // Decouple frame-rate throttle clock from MediaPipe's strictly monotonic integer timestamp
  const lastLoopRunMsRef = useRef<number>(0);
  const lastMediaPipeTsRef = useRef<number>(0);
  const fpsTimestampsRef = useRef<number[]>([]);
  const lastUiSyncRef = useRef<number>(0);
  const lastLightSampleRef = useRef<number>(0);
  const lightingCacheRef = useRef<{brightness: number; stdDev: number; level: LightingLevel}>({
    brightness: 0,
    stdDev: 0,
    level: 'unknown',
  });

  // Offscreen reusable canvases (never re-allocated per frame)
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ipTransferCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const antiSpoofRef = useRef<AntiSpoofAnalyzer | null>(null);
  if (!antiSpoofRef.current) {
    antiSpoofRef.current = new AntiSpoofAnalyzer();
  }

  const multiTrackerRef = useRef<MultiFaceTracker | null>(null);
  if (!multiTrackerRef.current) {
    multiTrackerRef.current = new MultiFaceTracker();
  }

  // Single-mode continuous issue onset tracker
  const activeConditionRef = useRef<{
    type: ViolationType | null;
    startedAt: number;
    lastFiredAt: number;
  }>({type: null, startedAt: 0, lastFiredAt: 0});

  const isMonitoringRef = useRef(isMonitoring);
  isMonitoringRef.current = isMonitoring;

  const isMirroredRef = useRef(isMirrored);
  isMirroredRef.current = isMirrored;

  const proctorModeRef = useRef(proctorMode);
  proctorModeRef.current = proctorMode;

  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  const onViolationRef = useRef(onViolationDetected);
  onViolationRef.current = onViolationDetected;

  const retryLoadAi = useCallback(() => {
    forceCpuRef.current = false;
    consecutiveErrorsRef.current = 0;
    setReloadCounter((c) => c + 1);
  }, []);

  const resetTrackedSeats = useCallback(() => {
    multiTrackerRef.current?.reset();
  }, []);

  // Load MediaPipe FaceLandmarker with mode-optimized capacity:
  // Single Mode = 6 faces (high precision), Room Mode = 30 faces (wide exam room with lower min confidence for back rows)
  useEffect(() => {
    let cancelled = false;
    let instance: FaceLandmarker | null = null;

    const maxFaces =
      proctorMode === 'room' ? ROOM_MODE_MAX_FACES : SINGLE_MODE_MAX_FACES;
    const minConfidence = proctorMode === 'room' ? 0.32 : 0.48;

    const loadModel = async () => {
      // Close any existing landmarker before allocating a new one
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // Ignore close errors
        }
        landmarkerRef.current = null;
      }

      aiStatusRef.current = 'loading';
      aiErrorRef.current = null;
      lastLoopRunMsRef.current = 0;
      lastMediaPipeTsRef.current = 0;
      lastVideoTimeRef.current = -1;
      consecutiveErrorsRef.current = 0;
      multiTrackerRef.current?.reset();

      setMetrics((prev) => ({
        ...prev,
        proctorMode,
        maxFacesCapacity: maxFaces,
        aiStatus: 'loading',
        aiError: null,
        trackedCandidates: [],
      }));

      try {
        let vision;
        try {
          vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
        } catch {
          vision = await FilesetResolver.forVisionTasks(CDN_WASM_PATH);
        }

        if (cancelled) return;

        const modelAssetPath = await resolveModelAssetUrl();
        if (cancelled) return;

        const baseOpts = {
          runningMode: 'VIDEO' as const,
          numFaces: maxFaces,
          minFaceDetectionConfidence: minConfidence,
          minFacePresenceConfidence: minConfidence,
          minTrackingConfidence: minConfidence,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: true,
        };

        if (!forceCpuRef.current) {
          try {
            instance = await FaceLandmarker.createFromOptions(vision, {
              ...baseOpts,
              baseOptions: {
                modelAssetPath,
                delegate: 'GPU',
              },
            });
            aiDelegateRef.current = 'GPU';
          } catch {
            instance = await FaceLandmarker.createFromOptions(vision, {
              ...baseOpts,
              baseOptions: {
                modelAssetPath,
                delegate: 'CPU',
              },
            });
            aiDelegateRef.current = 'CPU';
          }
        } else {
          instance = await FaceLandmarker.createFromOptions(vision, {
            ...baseOpts,
            baseOptions: {
              modelAssetPath,
              delegate: 'CPU',
            },
          });
          aiDelegateRef.current = 'CPU';
        }

        if (cancelled) {
          instance.close();
          return;
        }

        landmarkerRef.current = instance;
        aiStatusRef.current = 'ready';
        setMetrics((prev) => ({
          ...prev,
          proctorMode,
          maxFacesCapacity: maxFaces,
          aiStatus: 'ready',
          aiDelegate: aiDelegateRef.current,
          aiError: null,
        }));
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể tải mô hình AI nhận diện khuôn mặt cục bộ.';
        aiStatusRef.current = 'error';
        aiErrorRef.current = msg;
        setMetrics((prev) => ({
          ...prev,
          proctorMode,
          maxFacesCapacity: maxFaces,
          aiStatus: 'error',
          aiError: msg,
        }));
      }
    };

    void loadModel();

    return () => {
      cancelled = true;
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // Ignore close errors
        }
        landmarkerRef.current = null;
      } else if (instance) {
        try {
          instance.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, [proctorMode, reloadCounter]);

  // Reset timers and trackers cleanly on session/camera changes
  useEffect(() => {
    activeConditionRef.current = {type: null, startedAt: 0, lastFiredAt: 0};
    if (isMonitoring) {
      multiTrackerRef.current?.resetViolationCounts();
    }
    if (cameraStatus !== 'active') {
      antiSpoofRef.current?.reset();
      multiTrackerRef.current?.reset();
      lastVideoTimeRef.current = -1;
    }
  }, [isMonitoring, cameraStatus, sourceType]);

  /**
   * Captures a genuine compressed JPEG frame from the active live <video> or MJPEG <img>.
   * Optionally overlays crisp highlight box(es) around the specific candidate(s) who violated
   * in multi-candidate exam room mode so proctors immediately spot who committed the infraction.
   */
  const captureSnapshot = useCallback(
    (
      captionText?: string,
      highlightBoxes?: SnapshotHighlightBox[],
    ): string | null => {
      if (cameraStatus !== 'active') return null;

      let sourceEl: HTMLVideoElement | HTMLImageElement | null = null;
      let srcW = 0;
      let srcH = 0;

      if (sourceType === 'ip' && ipActiveMode === 'mjpeg') {
        const img = ipImageRef.current;
        if (!img || !img.complete || img.naturalWidth === 0) return null;
        sourceEl = img;
        srcW = img.naturalWidth;
        srcH = img.naturalHeight;
      } else {
        const vid = videoRef.current;
        if (!vid || vid.readyState < 2 || vid.videoWidth === 0) return null;
        sourceEl = vid;
        srcW = vid.videoWidth;
        srcH = vid.videoHeight;
      }

      // Higher capture resolution in Room Mode so individual students remain legible
      const maxWidth = proctorModeRef.current === 'room' ? 960 : 640;
      const scale = srcW > maxWidth ? maxWidth / srcW : 1;
      const outW = Math.round(srcW * scale);
      const outH = Math.round(srcH * scale);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      try {
        const mirrored = isMirroredRef.current;
        ctx.save();
        if (mirrored) {
          ctx.translate(outW, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(sourceEl, 0, 0, outW, outH);
        ctx.restore();

        // Highlight specific offending candidate(s) on the real captured frame
        if (highlightBoxes && highlightBoxes.length > 0) {
          for (const box of highlightBoxes) {
            const padX = box.width * 0.16;
            const padYTop = box.height * 0.22;
            const padYBottom = box.height * 0.14;

            const nx = Math.max(0, box.x - padX);
            const ny = Math.max(0, box.y - padYTop);
            const nw = Math.min(1 - nx, box.width + padX * 2);
            const nh = Math.min(1 - ny, box.height + padYTop + padYBottom);

            const bx = mirrored ? outW - (nx + nw) * outW : nx * outW;
            const by = ny * outH;
            const bw = nw * outW;
            const bh = nh * outH;

            const color = box.severity === 'critical' ? '#EF4444' : '#F59E0B';
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(2, Math.min(4, outW / 240));
            ctx.strokeRect(bx, by, bw, bh);

            ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
            const tw = ctx.measureText(box.label).width;
            const tagH = 20;
            const tagW = tw + 12;
            const tx = Math.max(6, Math.min(outW - tagW - 6, bx));
            const ty = by - tagH - 4 >= 6 ? by - tagH - 4 : by + 4;

            ctx.fillStyle =
              box.severity === 'critical'
                ? 'rgba(220, 38, 38, 0.92)'
                : 'rgba(217, 119, 6, 0.92)';
            ctx.fillRect(tx, ty, tagW, tagH);
            ctx.fillStyle = '#FFFFFF';
            ctx.textBaseline = 'middle';
            ctx.fillText(box.label, tx + 6, ty + tagH / 2);
          }
        }

        // Burn in a verifiable timestamp bar at bottom
        if (captionText) {
          const barH = 28;
          ctx.fillStyle = 'rgba(4, 37, 68, 0.82)';
          ctx.fillRect(0, outH - barH, outW, barH);
          ctx.fillStyle = '#F8FAFC';
          ctx.font = '500 12px "JetBrains Mono", monospace';
          ctx.textBaseline = 'middle';
          ctx.fillText(captionText, 10, outH - barH / 2);
        }

        return canvas.toDataURL('image/jpeg', 0.78);
      } catch {
        return null;
      }
    },
    [cameraStatus, ipActiveMode, ipImageRef, sourceType, videoRef],
  );

  // Main real-time vision processing & HUD overlay loop
  useEffect(() => {
    const clearOverlay = () => {
      const overlay = overlayCanvasRef.current;
      if (!overlay) return;
      const ctx = overlay.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, overlay.width, overlay.height);
      }
    };

    if (cameraStatus !== 'active') {
      clearOverlay();
      fpsTimestampsRef.current = [];
      antiSpoofRef.current?.reset();
      multiTrackerRef.current?.reset();
      lastVideoTimeRef.current = -1;
      setMetrics((prev) => ({
        ...prev,
        fps: 0,
        frameWidth: 0,
        frameHeight: 0,
        brightness: 0,
        lighting: 'unknown',
        faceCount: 0,
        flaggedFaceCount: 0,
        trackedCandidates: [],
        posture: 'standby',
        yawDeg: 0,
        pitchDeg: 0,
        overallStatus: 'normal',
        activeIssueLabel: null,
        activeIssueSeconds: 0,
        antiSpoof: INITIAL_ANTI_SPOOF,
      }));
      return;
    }

    if (!sampleCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 48;
      sampleCanvasRef.current = c;
    }

    let running = true;

    const projectToOverlay = (
      srcW: number,
      srcH: number,
      cssW: number,
      cssH: number,
    ) => {
      const srcAspect = srcW / srcH;
      const dstAspect = cssW / cssH;
      let drawW = cssW;
      let drawH = cssH;
      let offsetX = 0;
      let offsetY = 0;

      if (srcAspect > dstAspect) {
        drawH = cssH;
        drawW = cssH * srcAspect;
        offsetX = (cssW - drawW) / 2;
      } else {
        drawW = cssW;
        drawH = cssW / srcAspect;
        offsetY = (cssH - drawH) / 2;
      }
      return {drawW, drawH, offsetX, offsetY};
    };

    const drawCornerBox = (
      ctx: CanvasRenderingContext2D,
      boxX: number,
      boxY: number,
      boxW: number,
      boxH: number,
      severity: SeverityLevel,
      tagText: string,
      cssW: number,
      compact: boolean,
    ) => {
      const strokeColor =
        severity === 'critical'
          ? '#EF4444'
          : severity === 'warning'
            ? '#F59E0B'
            : '#10B981';

      const pillBg =
        severity === 'critical'
          ? 'rgba(220, 38, 38, 0.90)'
          : severity === 'warning'
            ? 'rgba(217, 119, 6, 0.90)'
            : 'rgba(5, 150, 105, 0.86)';

      const cornerLen = Math.max(
        compact ? 8 : 14,
        Math.min(compact ? 18 : 28, Math.min(boxW, boxH) * 0.25),
      );
      const r = compact ? 5 : 8;

      // Subtle guide rectangle
      ctx.strokeStyle =
        severity === 'critical'
          ? 'rgba(239, 68, 68, 0.35)'
          : severity === 'warning'
            ? 'rgba(245, 158, 11, 0.35)'
            : 'rgba(16, 185, 129, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, r);
      ctx.stroke();

      // Crisp corner brackets
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = compact ? 2 : 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Top-left
      ctx.beginPath();
      ctx.moveTo(boxX, boxY + cornerLen);
      ctx.lineTo(boxX, boxY + r);
      ctx.quadraticCurveTo(boxX, boxY, boxX + r, boxY);
      ctx.lineTo(boxX + cornerLen, boxY);
      ctx.stroke();

      // Top-right
      ctx.beginPath();
      ctx.moveTo(boxX + boxW - cornerLen, boxY);
      ctx.lineTo(boxX + boxW - r, boxY);
      ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + r);
      ctx.lineTo(boxX + boxW, boxY + cornerLen);
      ctx.stroke();

      // Bottom-left
      ctx.beginPath();
      ctx.moveTo(boxX, boxY + boxH - cornerLen);
      ctx.lineTo(boxX, boxY + boxH - r);
      ctx.quadraticCurveTo(boxX, boxY + boxH, boxX + r, boxY + boxH);
      ctx.lineTo(boxX + cornerLen, boxY + boxH);
      ctx.stroke();

      // Bottom-right
      ctx.beginPath();
      ctx.moveTo(boxX + boxW - cornerLen, boxY + boxH);
      ctx.lineTo(boxX + boxW - r, boxY + boxH);
      ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW, boxY + boxH - r);
      ctx.lineTo(boxX + boxW, boxY + boxH - cornerLen);
      ctx.stroke();

      // Un-mirrored caption tag above box
      ctx.font = compact
        ? '600 10px "Plus Jakarta Sans", system-ui, sans-serif'
        : '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
      const textW = ctx.measureText(tagText).width;
      const tagH = compact ? 18 : 22;
      const padH = compact ? 10 : 14;
      const tagW = textW + padH;
      const tagX = Math.max(6, Math.min(cssW - tagW - 6, boxX));
      const tagY = boxY - tagH - 4 >= 6 ? boxY - tagH - 4 : boxY + 4;

      ctx.fillStyle = pillBg;
      ctx.beginPath();
      ctx.roundRect(tagX, tagY, tagW, tagH, 4);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, tagX + padH / 2, tagY + tagH / 2 + 0.5);
    };

    const drawOverlay = (
      srcW: number,
      srcH: number,
      singleFaces: DetectedFace[],
      singleSeverity: SeverityLevel,
      singlePostureLabel: string,
      roomCandidates: TrackedCandidateState[],
      neighborLinks: NeighborPairLink[],
    ) => {
      const canvas = overlayCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width));
      const cssH = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      if (srcW <= 0 || srcH <= 0) return;

      const {drawW, drawH, offsetX, offsetY} = projectToOverlay(srcW, srcH, cssW, cssH);
      const mirrored = isMirroredRef.current;

      // ROOM MODE: Draw every tracked candidate individually with their own color & seat tag!
      if (proctorModeRef.current === 'room') {
        if (roomCandidates.length === 0) return;

        // First draw red dashed connectors between any suspected collaborating neighbors
        if (neighborLinks.length > 0) {
          ctx.save();
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          for (const link of neighborLinks) {
            const x1Raw = offsetX + link.fromCenterX * drawW;
            const x2Raw = offsetX + link.toCenterX * drawW;
            const x1 = mirrored ? cssW - x1Raw : x1Raw;
            const x2 = mirrored ? cssW - x2Raw : x2Raw;
            const y1 = offsetY + link.fromCenterY * drawH;
            const y2 = offsetY + link.toCenterY * drawH;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
          ctx.restore();
        }

        const isDenseRoom = roomCandidates.length >= 6;
        for (const cand of roomCandidates) {
          const padX = cand.width * 0.14;
          const padYTop = cand.height * 0.2;
          const padYBottom = cand.height * 0.12;

          const normX = Math.max(0, cand.x - padX);
          const normY = Math.max(0, cand.y - padYTop);
          const normW = Math.min(1 - normX, cand.width + padX * 2);
          const normH = Math.min(1 - normY, cand.height + padYTop + padYBottom);

          const rawLeft = offsetX + normX * drawW;
          const boxW = normW * drawW;
          const boxH = normH * drawH;
          const boxX = mirrored ? cssW - rawLeft - boxW : rawLeft;
          const boxY = offsetY + normY * drawH;

          const compact = isDenseRoom || boxW < 76;
          let tagText =
            cand.severity === 'normal'
              ? compact
                ? cand.trackId
                : `${cand.trackId} · ${cand.postureLabel}`
              : `${cand.trackId} · ${cand.postureLabel}`;
          if (cand.severity !== 'normal' && cand.activeIssueSeconds > 0.2) {
            tagText += ` (${cand.activeIssueSeconds.toFixed(1)}s)`;
          }

          drawCornerBox(
            ctx,
            boxX,
            boxY,
            boxW,
            boxH,
            cand.severity,
            tagText,
            cssW,
            compact,
          );
        }
        return;
      }

      // SINGLE-CANDIDATE MODE: Strictly 0 boxes if no real face is detected
      if (singleFaces.length === 0) return;

      singleFaces.forEach((face, idx) => {
        const padX = face.width * 0.14;
        const padYTop = face.height * 0.2;
        const padYBottom = face.height * 0.12;

        const normX = Math.max(0, face.x - padX);
        const normY = Math.max(0, face.y - padYTop);
        const normW = Math.min(1 - normX, face.width + padX * 2);
        const normH = Math.min(1 - normY, face.height + padYTop + padYBottom);

        const rawLeft = offsetX + normX * drawW;
        const boxW = normW * drawW;
        const boxH = normH * drawH;
        const boxX = mirrored ? cssW - rawLeft - boxW : rawLeft;
        const boxY = offsetY + normY * drawH;

        const tagText =
          singleFaces.length > 1
            ? idx === 0
              ? 'Thí sinh #1 · Phát hiện thêm người'
              : `Người lạ #${idx + 1}`
            : `Thí sinh · ${singlePostureLabel}`;

        drawCornerBox(
          ctx,
          boxX,
          boxY,
          boxW,
          boxH,
          singleSeverity,
          tagText,
          cssW,
          false,
        );
      });
    };

    const sampleBrightness = (
      source: HTMLVideoElement | HTMLImageElement,
    ): {brightness: number; stdDev: number; level: LightingLevel; corsBlocked: boolean} => {
      const sampleCanvas = sampleCanvasRef.current;
      if (!sampleCanvas) {
        return {brightness: 120, stdDev: 30, level: 'good', corsBlocked: false};
      }
      const sCtx = sampleCanvas.getContext('2d', {willReadFrequently: true});
      if (!sCtx) {
        return {brightness: 120, stdDev: 30, level: 'good', corsBlocked: false};
      }
      try {
        sCtx.drawImage(source, 0, 0, sampleCanvas.width, sampleCanvas.height);
        const {data} = sCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
        const pixelCount = data.length / 4;
        let sum = 0;
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 4) {
          const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          sum += luma;
          sumSq += luma * luma;
        }
        const mean = sum / pixelCount;
        const variance = Math.max(0, sumSq / pixelCount - mean * mean);
        const stdDev = Math.sqrt(variance);
        return {
          brightness: Math.round(mean),
          stdDev,
          level: evaluateLighting(mean, stdDev),
          corsBlocked: false,
        };
      } catch {
        return {brightness: 0, stdDev: 0, level: 'unknown', corsBlocked: true};
      }
    };

    const loop = (now: number) => {
      if (!running) return;

      const isMjpeg = sourceType === 'ip' && ipActiveMode === 'mjpeg';
      const videoEl = videoRef.current;
      const imgEl = ipImageRef.current;

      let readySource: HTMLVideoElement | HTMLImageElement | null = null;
      let frameW = 0;
      let frameH = 0;

      if (isMjpeg) {
        if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
          readySource = imgEl;
          frameW = imgEl.naturalWidth;
          frameH = imgEl.naturalHeight;
        }
      } else if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        readySource = videoEl;
        frameW = videoEl.videoWidth;
        frameH = videoEl.videoHeight;
      }

      if (!readySource) {
        rafRef.current = window.requestAnimationFrame(loop);
        return;
      }

      // Adaptive inference throttle: ~18 FPS in single mode, ~13 FPS in dense room mode for smooth CPU/GPU
      const minIntervalMs = proctorModeRef.current === 'room' ? 75 : 55;
      const isNewVideoFrame =
        isMjpeg ||
        (videoEl && videoEl.currentTime !== lastVideoTimeRef.current);

      if (now - lastLoopRunMsRef.current < minIntervalMs || !isNewVideoFrame) {
        rafRef.current = window.requestAnimationFrame(loop);
        return;
      }
      lastLoopRunMsRef.current = now;

      if (videoEl && !isMjpeg) {
        lastVideoTimeRef.current = videoEl.currentTime;
      }

      // Real brightness check at ~5 Hz
      let corsBlocked = false;
      if (now - lastLightSampleRef.current >= 200) {
        lastLightSampleRef.current = now;
        const sampled = sampleBrightness(readySource);
        corsBlocked = sampled.corsBlocked;
        lightingCacheRef.current = {
          brightness: sampled.brightness,
          stdDev: sampled.stdDev,
          level: sampled.level,
        };
      }

      // Rolling 1-second real FPS counter
      fpsTimestampsRef.current.push(now);
      while (
        fpsTimestampsRef.current.length > 0 &&
        now - fpsTimestampsRef.current[0] > 1000
      ) {
        fpsTimestampsRef.current.shift();
      }
      const realFps = fpsTimestampsRef.current.length;

      const landmarker = landmarkerRef.current;
      const detectedFaces: DetectedFace[] = [];
      let primaryLandmarks: LandmarkPoint[] | null = null;

      if (landmarker && !corsBlocked) {
        const monotonicTs = Math.max(
          Math.floor(now),
          lastMediaPipeTsRef.current + 1,
        );
        lastMediaPipeTsRef.current = monotonicTs;

        try {
          let result;
          if (isMjpeg) {
            if (!ipTransferCanvasRef.current) {
              ipTransferCanvasRef.current = document.createElement('canvas');
            }
            const tCanvas = ipTransferCanvasRef.current;
            // Preserve higher HD resolution in room mode so distant faces remain detectable
            const maxTransferW = proctorModeRef.current === 'room' ? 1280 : 640;
            const scale = frameW > maxTransferW ? maxTransferW / frameW : 1;
            tCanvas.width = Math.round(frameW * scale);
            tCanvas.height = Math.round(frameH * scale);
            const tCtx = tCanvas.getContext('2d');
            if (tCtx) {
              tCtx.drawImage(readySource, 0, 0, tCanvas.width, tCanvas.height);
              result = landmarker.detectForVideo(tCanvas, monotonicTs);
            }
          } else if (videoEl) {
            result = landmarker.detectForVideo(videoEl, monotonicTs);
          }

          consecutiveErrorsRef.current = 0;

          if (result && result.faceLandmarks && result.faceLandmarks.length > 0) {
            primaryLandmarks = result.faceLandmarks[0] as LandmarkPoint[];
            result.faceLandmarks.forEach((landmarks, idx) => {
              let minX = 1;
              let minY = 1;
              let maxX = 0;
              let maxY = 0;
              for (const pt of landmarks) {
                if (pt.x < minX) minX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y > maxY) maxY = pt.y;
              }

              const matrix = result.facialTransformationMatrixes?.[idx]?.data;
              const geoPose = computeGeometricPose(landmarks);
              let yawDeg = geoPose.yawDeg;
              let pitchDeg = geoPose.pitchDeg;
              let rollDeg = 0;

              if (matrix && matrix.length >= 16) {
                const matPose = computeEulerFromMatrix(Array.from(matrix));
                yawDeg = matPose.yawDeg * 0.65 + geoPose.yawDeg * 0.35;
                pitchDeg = matPose.pitchDeg * 0.45 + geoPose.pitchDeg * 0.55;
                rollDeg = matPose.rollDeg;
              }

              detectedFaces.push({
                x: Math.max(0, minX),
                y: Math.max(0, minY),
                width: Math.max(0.008, maxX - minX),
                height: Math.max(0.008, maxY - minY),
                yawDeg,
                pitchDeg,
                rollDeg,
                mouthRatio: geoPose.mouthRatio,
              });
            });
          }
        } catch {
          if (sourceType === 'ip') {
            corsBlocked = true;
          } else {
            consecutiveErrorsRef.current += 1;
            // Auto-recover from WebGL GPU context loss by seamlessly switching to CPU delegate
            if (
              consecutiveErrorsRef.current >= 5 &&
              aiDelegateRef.current === 'GPU' &&
              !forceCpuRef.current
            ) {
              forceCpuRef.current = true;
              consecutiveErrorsRef.current = 0;
              setReloadCounter((c) => c + 1);
            }
          }
        }
      }

      const {brightness, level: lighting} = lightingCacheRef.current;
      const faceCount = detectedFaces.length;
      const holdMs = sensitivityRef.current.holdMs;
      const cooldownMs = sensitivityRef.current.cooldownMs;
      const mode = proctorModeRef.current;

      let posture: PostureStatus = 'straight';
      let postureLabel = 'Nhìn thẳng';
      let overallStatus: 'normal' | 'warning' | 'critical' = 'normal';
      let activeIssueLabel: string | null = null;
      let activeIssueSeconds = 0;
      let flaggedFaceCount = 0;
      let trackedCandidates: TrackedCandidateState[] = [];
      let neighborLinks: NeighborPairLink[] = [];
      let displayYawDeg = 0;
      let displayPitchDeg = 0;
      let antiSpoofTelemetry: AntiSpoofTelemetry = INITIAL_ANTI_SPOOF;

      if (mode === 'room') {
        // MULTI-CANDIDATE EXAM ROOM MODE: Analyze EVERY detected candidate independently!
        if (aiStatusRef.current === 'ready' && !corsBlocked && multiTrackerRef.current) {
          const multiRes = multiTrackerRef.current.update(
            now,
            detectedFaces,
            isMirroredRef.current,
            isMonitoringRef.current,
            sensitivityRef.current,
            lighting,
          );

          trackedCandidates = multiRes.candidates;
          neighborLinks = multiRes.neighborLinks;
          flaggedFaceCount = multiRes.flaggedCount;
          overallStatus = multiRes.overallStatus;
          activeIssueLabel = multiRes.primaryIssueLabel;
          activeIssueSeconds = multiRes.primaryIssueSeconds;

          // Emit every triggered per-candidate / pair violation independently!
          for (const v of multiRes.triggeredViolations) {
            onViolationRef.current({
              type: v.type,
              label: v.label,
              detail: v.detail,
              severity: v.severity,
              durationSec: v.durationSec,
              trackId: v.trackId,
              highlightBoxes: v.highlightBoxes,
            });
          }

          if (lighting === 'very_dark' && faceCount === 0) {
            posture = 'occluded';
            overallStatus = 'warning';
            activeIssueLabel = 'Phòng thi quá tối hoặc camera bị che khuất';
          } else if (faceCount === 0) {
            posture = 'missing';
            overallStatus = 'warning';
            activeIssueLabel = 'Chưa thấy thí sinh nào trong khung hình phòng thi';
          } else if (flaggedFaceCount > 0) {
            posture = trackedCandidates[0]?.posture ?? 'straight';
          } else {
            posture = 'straight';
          }

          if (trackedCandidates[0]) {
            displayYawDeg = trackedCandidates[0].yawDeg;
            displayPitchDeg = trackedCandidates[0].pitchDeg;
          }
        }
      } else {
        // SINGLE-CANDIDATE MODE (1-on-1 Online Exam Proctoring + Full Local Anti-Spoofing)
        const primaryFace = detectedFaces[0] ?? null;

        antiSpoofTelemetry =
          aiStatusRef.current === 'ready' && !corsBlocked && antiSpoofRef.current
            ? antiSpoofRef.current.analyze(
                now,
                readySource,
                frameW,
                frameH,
                primaryFace,
                primaryLandmarks,
                faceCount,
              )
            : INITIAL_ANTI_SPOOF;

        let candidateIssue: {
          type: ViolationType;
          label: string;
          detail: string;
          severity: 'warning' | 'critical';
        } | null = null;

        if (aiStatusRef.current === 'ready' && !corsBlocked) {
          if (faceCount >= 2) {
            posture = 'multiple';
            postureLabel = `${faceCount} người trong khung hình`;
            overallStatus = 'critical';
            flaggedFaceCount = faceCount;
            candidateIssue = {
              type: 'multiple_faces',
              label: 'Phát hiện nhiều người trong khung hình',
              detail: `Ghi nhận ${faceCount} khuôn mặt xuất hiện đồng thời trước camera.`,
              severity: 'critical',
            };
          } else if (lighting === 'very_dark' && faceCount === 0) {
            posture = 'occluded';
            postureLabel = 'Che khuất / Quá tối';
            overallStatus = 'warning';
            candidateIssue = {
              type: 'occluded_or_dark',
              label: 'Che khuất camera hoặc vùng hình quá tối',
              detail: `Độ sáng trung bình rất thấp (${brightness}/255), không thể quan sát rõ thí sinh.`,
              severity: 'warning',
            };
          } else if (faceCount === 0) {
            posture = 'missing';
            postureLabel = 'Không thấy khuôn mặt';
            overallStatus = 'critical';
            candidateIssue = {
              type: 'no_face',
              label: 'Không phát hiện khuôn mặt / Rời vị trí',
              detail: 'Thí sinh rời khỏi khung hình hoặc khuất khỏi tầm quan sát camera.',
              severity: 'critical',
            };
          } else if (primaryFace) {
            const edgeClipped =
              primaryFace.x < 0.01 ||
              primaryFace.y < 0.01 ||
              primaryFace.x + primaryFace.width > 0.99 ||
              primaryFace.y + primaryFace.height > 0.99;

            // BUG FIX: Always compute screen-consistent mirrored yaw for BOTH classification & HUD display!
            const effectiveYaw = isMirroredRef.current
              ? -primaryFace.yawDeg
              : primaryFace.yawDeg;

            displayYawDeg = Math.round(effectiveYaw);
            displayPitchDeg = Math.round(primaryFace.pitchDeg);

            if (antiSpoofTelemetry.status === 'suspect_screen') {
              posture = 'spoof_screen';
              postureLabel = 'Cảnh báo · Màn hình phụ';
              overallStatus = 'critical';
              flaggedFaceCount = 1;
              candidateIssue = {
                type: 'spoof_secondary_screen',
                label: 'Nghi ngờ màn hình phụ đặt trước camera (Spoofing)',
                detail:
                  antiSpoofTelemetry.reason ||
                  'Phát hiện dấu hiệu khung màn hình, phản xạ kính hoặc ánh sáng phát lại trước camera.',
                severity: 'critical',
              };
            } else if (antiSpoofTelemetry.status === 'suspect_photo') {
              posture = 'spoof_photo';
              postureLabel = 'Cảnh báo · Ảnh tĩnh';
              overallStatus = 'critical';
              flaggedFaceCount = 1;
              candidateIssue = {
                type: 'spoof_static_photo',
                label: 'Nghi ngờ ảnh tĩnh / Video đóng băng (Spoofing)',
                detail:
                  antiSpoofTelemetry.reason ||
                  'Khuôn mặt không có cử động vi mô tự nhiên và không có nhịp chớp mắt.',
                severity: 'critical',
              };
            } else if (lighting === 'very_dark' || (edgeClipped && primaryFace.width < 0.14)) {
              posture = 'occluded';
              postureLabel = 'Che khuất / Thiếu sáng';
              overallStatus = 'warning';
              flaggedFaceCount = 1;
              candidateIssue = {
                type: 'occluded_or_dark',
                label: 'Che khuất mặt hoặc ánh sáng quá tối',
                detail: 'Khuôn mặt bị che khuất một phần hoặc môi trường quá thiếu sáng.',
                severity: 'warning',
              };
            } else if (effectiveYaw < -sensitivityRef.current.yawDeg) {
              posture = 'left';
              postureLabel = 'Quay đầu sang trái';
              overallStatus = 'warning';
              flaggedFaceCount = 1;
              candidateIssue = {
                type: 'head_left',
                label: 'Quay đầu sang trái',
                detail: `Góc quay đầu lệch sang trái (${Math.abs(Math.round(effectiveYaw))}°) quá ngưỡng ${sensitivityRef.current.yawDeg}°.`,
                severity: 'warning',
              };
            } else if (effectiveYaw > sensitivityRef.current.yawDeg) {
              posture = 'right';
              postureLabel = 'Quay đầu sang phải';
              overallStatus = 'warning';
              flaggedFaceCount = 1;
              candidateIssue = {
                type: 'head_right',
                label: 'Quay đầu sang phải',
                detail: `Góc quay đầu lệch sang phải (${Math.abs(Math.round(effectiveYaw))}°) quá ngưỡng ${sensitivityRef.current.yawDeg}°.`,
                severity: 'warning',
              };
            } else if (primaryFace.pitchDeg > sensitivityRef.current.pitchDownDeg) {
              posture = 'down';
              postureLabel = 'Cúi đầu nhìn xuống';
              overallStatus = 'warning';
              flaggedFaceCount = 1;
              candidateIssue = {
                type: 'head_down',
                label: 'Cúi đầu nhìn xuống',
                detail: `Góc cúi đầu (${Math.round(primaryFace.pitchDeg)}°) rời khỏi màn hình thi.`,
                severity: 'warning',
              };
            } else {
              posture = 'straight';
              postureLabel = 'Nhìn thẳng';
              overallStatus = 'normal';
            }
          }
        }

        activeIssueLabel = candidateIssue ? candidateIssue.label : null;

        if (isMonitoringRef.current && candidateIssue) {
          if (activeConditionRef.current.type === candidateIssue.type) {
            const heldMs = now - activeConditionRef.current.startedAt;
            activeIssueSeconds = heldMs / 1000;

            if (
              heldMs >= holdMs &&
              (activeConditionRef.current.lastFiredAt === 0 ||
                now - activeConditionRef.current.lastFiredAt >= cooldownMs)
            ) {
              activeConditionRef.current.lastFiredAt = now;
              onViolationRef.current({
                type: candidateIssue.type,
                label: candidateIssue.label,
                detail: candidateIssue.detail,
                severity: candidateIssue.severity,
                durationSec: Number((heldMs / 1000).toFixed(1)),
              });
              activeConditionRef.current.startedAt = now;
              activeIssueSeconds = 0;
            }
          } else {
            activeConditionRef.current = {
              type: candidateIssue.type,
              startedAt: now,
              lastFiredAt: 0,
            };
            activeIssueSeconds = 0;
          }
        } else {
          activeConditionRef.current = {type: null, startedAt: 0, lastFiredAt: 0};
        }
      }

      // Draw real tracking boxes on HUD canvas (strictly 0 boxes if 0 real faces!)
      drawOverlay(
        frameW,
        frameH,
        detectedFaces,
        overallStatus,
        postureLabel,
        trackedCandidates,
        neighborLinks,
      );

      // Sync React HUD state at ~6 Hz for responsive zero-jank UI
      if (now - lastUiSyncRef.current >= 160) {
        lastUiSyncRef.current = now;
        setMetrics({
          proctorMode: mode,
          maxFacesCapacity:
            mode === 'room' ? ROOM_MODE_MAX_FACES : SINGLE_MODE_MAX_FACES,
          aiStatus: corsBlocked ? 'cors_limited' : aiStatusRef.current,
          aiDelegate: aiDelegateRef.current,
          aiError: corsBlocked
            ? 'Luồng Camera IP chặn quyền đọc pixel CORS nên trình duyệt không thể phân tích khuôn mặt trực tiếp.'
            : aiErrorRef.current,
          fps: realFps,
          frameWidth: frameW,
          frameHeight: frameH,
          brightness,
          lighting,
          faceCount,
          flaggedFaceCount,
          trackedCandidates,
          posture,
          yawDeg: displayYawDeg,
          pitchDeg: displayPitchDeg,
          overallStatus,
          activeIssueLabel,
          activeIssueSeconds: Number(activeIssueSeconds.toFixed(1)),
          holdThresholdSec: Number((holdMs / 1000).toFixed(1)),
          antiSpoof: antiSpoofTelemetry,
        });
      }

      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);

    return () => {
      running = false;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      clearOverlay();
    };
  }, [cameraStatus, ipActiveMode, ipImageRef, overlayCanvasRef, sourceType, videoRef]);

  return {
    metrics,
    retryLoadAi,
    resetTrackedSeats,
    captureSnapshot,
  };
}
