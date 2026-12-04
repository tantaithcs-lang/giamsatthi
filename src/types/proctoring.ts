export type CameraSourceType = 'device' | 'ip';

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'error'
  | 'connecting_ip';

export type FacingMode = 'user' | 'environment';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
  groupId: string;
}

export interface HardwareCameraInfo {
  label: string;
  deviceId: string;
  width: number;
  height: number;
  frameRate: number | null;
  facingMode: string | null;
  fallbackApplied: boolean;
}

export interface EnvironmentDiagnostics {
  isInIframe: boolean;
  isSecureContext: boolean;
  hasGetUserMedia: boolean;
  cameraPolicyAllowed: boolean | null;
  isIOS: boolean;
  isAndroid: boolean;
}

export interface CameraErrorInfo {
  code:
    | 'NotAllowedError'
    | 'NotFoundError'
    | 'NotReadableError'
    | 'OverconstrainedError'
    | 'SecurityError'
    | 'UnsupportedBrowser'
    | 'IframeBlocked'
    | 'IpStreamError'
    | 'UnknownError';
  title: string;
  message: string;
  guidance: string;
  technicalDetail?: string;
  isIframeBlocked?: boolean;
}

export type IpStreamProtocol = 'auto' | 'mjpeg' | 'hls';

export interface IpCameraConfig {
  name: string;
  url: string;
  streamType: IpStreamProtocol;
}

export interface IpCameraDiagnostic {
  status: 'idle' | 'testing' | 'connected' | 'error';
  protocolDetected: 'rtsp' | 'hls' | 'mjpeg' | 'invalid' | 'unknown';
  title: string;
  reason: string;
  guidance?: string;
  corsRestricted?: boolean;
  measuredWidth?: number;
  measuredHeight?: number;
}

export type ProctorMode = 'single' | 'room';

export const ROOM_MODE_MAX_FACES = 30;
export const SINGLE_MODE_MAX_FACES = 6;

export type ViolationType =
  | 'multiple_faces'
  | 'no_face'
  | 'occluded_or_dark'
  | 'head_left'
  | 'head_right'
  | 'head_down'
  | 'neighbor_interaction'
  | 'talking_detected'
  | 'candidate_left_seat'
  | 'spoof_static_photo'
  | 'spoof_secondary_screen'
  | 'tab_switch'
  | 'fullscreen_exit'
  | 'manual_capture';

export type SeverityLevel = 'normal' | 'warning' | 'critical' | 'info';

export type LightingLevel = 'good' | 'dim' | 'bright' | 'very_dark' | 'unknown';

export type LivenessStatus =
  | 'standby'
  | 'calibrating'
  | 'live'
  | 'suspect_photo'
  | 'suspect_screen';

export interface AntiSpoofTelemetry {
  status: LivenessStatus;
  blinkCount: number;
  photoRiskPct: number;
  screenRiskPct: number;
  microMotionLevel: 'unknown' | 'frozen' | 'low' | 'normal';
  reason: string | null;
}

export type PostureStatus =
  | 'straight'
  | 'left'
  | 'right'
  | 'down'
  | 'neighbor'
  | 'talking'
  | 'missing'
  | 'multiple'
  | 'occluded'
  | 'spoof_photo'
  | 'spoof_screen'
  | 'standby';

export type AiEngineStatus = 'idle' | 'loading' | 'ready' | 'error' | 'cors_limited';

export type SensitivityPresetId = 'strict' | 'standard' | 'flexible';

export interface SensitivityPreset {
  id: SensitivityPresetId;
  label: string;
  description: string;
  holdMs: number;
  cooldownMs: number;
  yawDeg: number;
  pitchDownDeg: number;
}

export const SENSITIVITY_PRESETS: Record<SensitivityPresetId, SensitivityPreset> = {
  strict: {
    id: 'strict',
    label: 'Nghiêm ngặt',
    description: 'Giữ 1,5s · Góc quay 18° · Chống lặp 6s',
    holdMs: 1500,
    cooldownMs: 6000,
    yawDeg: 18,
    pitchDownDeg: 14,
  },
  standard: {
    id: 'standard',
    label: 'Tiêu chuẩn',
    description: 'Giữ 2,0s · Góc quay 23° · Chống lặp 8s',
    holdMs: 2000,
    cooldownMs: 8000,
    yawDeg: 23,
    pitchDownDeg: 17,
  },
  flexible: {
    id: 'flexible',
    label: 'Linh hoạt',
    description: 'Giữ 3,0s · Góc quay 28° · Chống lặp 10s',
    holdMs: 3000,
    cooldownMs: 10000,
    yawDeg: 28,
    pitchDownDeg: 21,
  },
};

export interface CandidateProfile {
  fullName: string;
  candidateId: string;
  examTitle: string;
}

export interface DetectedFace {
  /** Normalized coordinates [0..1] relative to video/image frame */
  x: number;
  y: number;
  width: number;
  height: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  /** Mouth Aspect Ratio (0..1) for talking/whispering detection */
  mouthRatio?: number;
}

export interface SnapshotHighlightBox {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  severity: 'warning' | 'critical';
}

export interface TrackedCandidateState {
  trackId: string;
  seatNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  yawDeg: number;
  pitchDeg: number;
  posture: PostureStatus;
  postureLabel: string;
  severity: 'normal' | 'warning' | 'critical';
  activeIssueLabel: string | null;
  activeIssueSeconds: number;
  violationCount: number;
  isTalking: boolean;
  neighborTrackId: string | null;
}

export interface NeighborPairLink {
  fromTrackId: string;
  toTrackId: string;
  fromCenterX: number;
  fromCenterY: number;
  toCenterX: number;
  toCenterY: number;
  reason: string;
}

export interface ProctorMetrics {
  proctorMode: ProctorMode;
  maxFacesCapacity: number;
  aiStatus: AiEngineStatus;
  aiDelegate: 'GPU' | 'CPU' | null;
  aiError: string | null;
  fps: number;
  frameWidth: number;
  frameHeight: number;
  brightness: number;
  lighting: LightingLevel;
  faceCount: number;
  flaggedFaceCount: number;
  trackedCandidates: TrackedCandidateState[];
  posture: PostureStatus;
  yawDeg: number;
  pitchDeg: number;
  overallStatus: 'normal' | 'warning' | 'critical';
  activeIssueLabel: string | null;
  activeIssueSeconds: number;
  holdThresholdSec: number;
  antiSpoof: AntiSpoofTelemetry;
}

export interface ProctorEvent {
  id: string;
  timestamp: number;
  timeStr: string;
  type: ViolationType;
  label: string;
  detail: string;
  severity: SeverityLevel;
  durationSec: number;
  trackId?: string;
  evidenceId?: string;
  isManualVerification?: boolean;
}

export interface EvidenceItem {
  id: string;
  eventId: string;
  timestamp: number;
  timeStr: string;
  reason: string;
  detail: string;
  severity: SeverityLevel;
  imageDataUrl: string;
  isManual: boolean;
}

export interface ActiveBannerAlert {
  id: string;
  label: string;
  detail: string;
  severity: 'warning' | 'critical' | 'info';
  timestamp: number;
}

export interface SessionSummary {
  sessionId: string;
  startedAt: number;
  endedAt: number;
  elapsedSec: number;
  proctorMode: ProctorMode;
  peakFaceCount: number;
  candidate: CandidateProfile;
  sensitivityLabel: string;
  cameraSourceType: CameraSourceType;
  cameraSourceLabel: string;
  devicePlatform: 'mobile' | 'desktop';
  resolution: string;
  totalViolations: number;
  warningCount: number;
  criticalCount: number;
  manualCaptureCount: number;
  events: ProctorEvent[];
  evidence: EvidenceItem[];
}
