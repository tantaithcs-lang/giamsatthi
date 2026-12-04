import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AudioAlertEngine} from '../utils/audioAlert';
import {formatTimeHHMMSS} from '../utils/reportExport';
import {
  SENSITIVITY_PRESETS,
  type ActiveBannerAlert,
  type CameraSourceType,
  type CandidateProfile,
  type EvidenceItem,
  type ProctorEvent,
  type ProctorMode,
  type SensitivityPreset,
  type SensitivityPresetId,
  type SessionSummary,
  type SnapshotHighlightBox,
} from '../types/proctoring';
import type {ViolationTriggerPayload} from './useFaceProctor';

const BANNER_DURATION_MS = 4000;
const MAX_DISPLAY_EVENTS = 30;
const MAX_EVIDENCE_ITEMS = 60;
const CANDIDATE_STORAGE_KEY = 'giamsat_candidate_profile_v1';
const PROCTOR_MODE_STORAGE_KEY = 'giamsat_proctor_mode_v1';
const FULLSCREEN_LOCK_STORAGE_KEY = 'giamsat_fullscreen_lock_v1';

interface WebkitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function getActiveFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebkitFullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function isFullscreenApiSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitFullscreenDocument;
  const root = document.documentElement as WebkitFullscreenElement;
  const enabledFlag =
    doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? true;
  const hasMethod =
    typeof root.requestFullscreen === 'function' ||
    typeof root.webkitRequestFullscreen === 'function';
  return Boolean(enabledFlag && hasMethod);
}

async function requestBrowserFullscreen(): Promise<{ok: boolean; reason: string | null}> {
  if (typeof document === 'undefined') {
    return {ok: false, reason: 'Môi trường không hỗ trợ Fullscreen API.'};
  }
  if (getActiveFullscreenElement()) {
    return {ok: true, reason: null};
  }
  const root = document.documentElement as WebkitFullscreenElement;
  if (!isFullscreenApiSupported()) {
    return {
      ok: false,
      reason:
        'Trình duyệt hiện tại (ví dụ Safari iOS hoặc khung nhúng bị giới hạn) không hỗ trợ chế độ toàn màn hình. Hệ thống vẫn tiếp tục giám sát camera và chuyển tab bình thường.',
    };
  }
  try {
    if (typeof root.requestFullscreen === 'function') {
      await root.requestFullscreen();
    } else if (typeof root.webkitRequestFullscreen === 'function') {
      await Promise.resolve(root.webkitRequestFullscreen());
    }
    // Verify element actually entered fullscreen (some restricted iframes resolve silently without entering)
    if (!getActiveFullscreenElement()) {
      return {
        ok: false,
        reason:
          'Khung nhúng hoặc chính sách trình duyệt đang chặn tự động bật toàn màn hình. Bạn có thể bấm nút "Thử bật toàn màn hình" hoặc mở trực tiếp trên trình duyệt.',
      };
    }
    return {ok: true, reason: null};
  } catch {
    return {
      ok: false,
      reason:
        'Trình duyệt đã từ chối yêu cầu toàn màn hình tự động (có thể do bị chặn trong khung nhúng). Bấm "Thử bật toàn màn hình" để kích hoạt lại.',
    };
  }
}

async function exitBrowserFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  if (!getActiveFullscreenElement()) return;
  const doc = document as WebkitFullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await Promise.resolve(doc.webkitExitFullscreen());
    }
  } catch {
    // Ignore browser rejection if already exited
  }
}

function loadSavedProctorMode(): ProctorMode {
  try {
    const raw = localStorage.getItem(PROCTOR_MODE_STORAGE_KEY);
    return raw === 'room' ? 'room' : 'single';
  } catch {
    return 'single';
  }
}

function loadSavedFullscreenLock(): boolean {
  try {
    const raw = localStorage.getItem(FULLSCREEN_LOCK_STORAGE_KEY);
    // Enabled by default so clicking "Bắt đầu giám sát" automatically enters Fullscreen
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

const DEFAULT_CANDIDATE: CandidateProfile = {
  fullName: '',
  candidateId: '',
  examTitle: '',
};

function loadSavedCandidate(): CandidateProfile {
  try {
    const raw = localStorage.getItem(CANDIDATE_STORAGE_KEY);
    if (!raw) return DEFAULT_CANDIDATE;
    const parsed = JSON.parse(raw) as Partial<CandidateProfile>;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      candidateId: typeof parsed.candidateId === 'string' ? parsed.candidateId : '',
      examTitle: typeof parsed.examTitle === 'string' ? parsed.examTitle : '',
    };
  } catch {
    return DEFAULT_CANDIDATE;
  }
}

interface UseExamSessionOptions {
  captureSnapshot: (
    captionText?: string,
    highlightBoxes?: SnapshotHighlightBox[],
  ) => string | null;
  cameraSourceType: CameraSourceType;
  cameraSourceLabel: string;
  isMobile: boolean;
  resolutionText: string;
}

export interface UseExamSessionReturn {
  isMonitoring: boolean;
  elapsedSec: number;
  soundEnabled: boolean;
  fullscreenLockEnabled: boolean;
  isFullscreen: boolean;
  fullscreenExitCount: number;
  showFullscreenExitWarning: boolean;
  fullscreenBlockedReason: string | null;
  proctorMode: ProctorMode;
  sensitivityId: SensitivityPresetId;
  sensitivity: SensitivityPreset;
  candidate: CandidateProfile;
  events: ProctorEvent[];
  recentEvents: ProctorEvent[];
  evidence: EvidenceItem[];
  evidenceById: Record<string, EvidenceItem>;
  totalViolations: number;
  warningCount: number;
  criticalCount: number;
  manualCaptureCount: number;
  activeBanner: ActiveBannerAlert | null;
  sessionSummary: SessionSummary | null;
  toggleSound: () => void;
  toggleFullscreenLock: () => void;
  reenterFullscreen: () => Promise<boolean>;
  setProctorMode: (mode: ProctorMode) => void;
  setSensitivityId: (id: SensitivityPresetId) => void;
  updateCandidate: (patch: Partial<CandidateProfile>) => void;
  recordLiveFaceCount: (count: number) => void;
  startMonitoring: () => void;
  endMonitoringAndShowReport: (liveResolutionOverride?: string) => void;
  startNewSession: () => void;
  closeSummaryModal: () => void;
  handleViolationTriggered: (payload: ViolationTriggerPayload) => void;
  captureManualVerification: () => boolean;
}

function generateSessionId(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `GS-${y}${m}${d}-${h}${min}-${rand}`;
}

export function useExamSession({
  captureSnapshot,
  cameraSourceType,
  cameraSourceLabel,
  isMobile,
  resolutionText,
}: UseExamSessionOptions): UseExamSessionReturn {
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fullscreenLockEnabled, setFullscreenLockEnabled] = useState<boolean>(() =>
    loadSavedFullscreenLock(),
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    Boolean(getActiveFullscreenElement()),
  );
  const [fullscreenExitCount, setFullscreenExitCount] = useState(0);
  const [showFullscreenExitWarning, setShowFullscreenExitWarning] = useState(false);
  const [fullscreenBlockedReason, setFullscreenBlockedReason] = useState<string | null>(
    null,
  );
  const [proctorMode, setProctorModeState] = useState<ProctorMode>(() =>
    loadSavedProctorMode(),
  );
  const [sensitivityId, setSensitivityIdState] =
    useState<SensitivityPresetId>('standard');
  const [candidate, setCandidate] = useState<CandidateProfile>(() =>
    loadSavedCandidate(),
  );
  const [events, setEvents] = useState<ProctorEvent[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [activeBanner, setActiveBanner] = useState<ActiveBannerAlert | null>(null);
  const [sessionSummary, setSessionSummary] = useState<SessionSummary | null>(null);

  const sensitivity = SENSITIVITY_PRESETS[sensitivityId];

  const sessionIdRef = useRef<string>(generateSessionId());
  const sessionStartRef = useRef<number>(0);
  const peakFaceCountRef = useRef<number>(0);
  // Wall-clock timer tracking (immune to background tab setInterval throttling!)
  const accumulatedSecRef = useRef<number>(0);
  const activeRunStartMsRef = useRef<number | null>(null);

  // Per-candidate + per-type cooldown map so simultaneous violations from different students never block each other
  const cooldownMapRef = useRef<Record<string, number>>({});
  const bannerTimerRef = useRef<number | null>(null);
  const audioRef = useRef<AudioAlertEngine | null>(null);
  const captureRef = useRef(captureSnapshot);
  captureRef.current = captureSnapshot;

  const isMonitoringRef = useRef(isMonitoring);
  isMonitoringRef.current = isMonitoring;

  const proctorModeRef = useRef(proctorMode);
  proctorModeRef.current = proctorMode;

  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  const candidateRef = useRef(candidate);
  candidateRef.current = candidate;

  // Refs for accurate fullscreen exit tracking (prevents false alerts when ending exam)
  const intentionalFullscreenExitRef = useRef(false);
  const fullscreenExitCountRef = useRef(0);
  const wasInFullscreenRef = useRef(Boolean(getActiveFullscreenElement()));

  // Lazy-initialize Web Audio engine and dispose cleanly on unmount
  useEffect(() => {
    const engine = new AudioAlertEngine();
    engine.setEnabled(soundEnabled);
    audioRef.current = engine;

    return () => {
      engine.dispose();
      audioRef.current = null;
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Persist candidate profile and proctor mode in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CANDIDATE_STORAGE_KEY, JSON.stringify(candidate));
    } catch {
      // Ignore storage quota issues
    }
  }, [candidate]);

  useEffect(() => {
    try {
      localStorage.setItem(PROCTOR_MODE_STORAGE_KEY, proctorMode);
    } catch {
      // Ignore storage quota issues
    }
  }, [proctorMode]);

  useEffect(() => {
    try {
      localStorage.setItem(
        FULLSCREEN_LOCK_STORAGE_KEY,
        fullscreenLockEnabled ? 'true' : 'false',
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [fullscreenLockEnabled]);

  // Keep React fullscreen state always synchronized with real browser fullscreen events
  useEffect(() => {
    const syncFullscreen = () => {
      const active = Boolean(getActiveFullscreenElement());
      setIsFullscreen(active);
      if (active) {
        wasInFullscreenRef.current = true;
        setShowFullscreenExitWarning(false);
        setFullscreenBlockedReason(null);
      }
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  // Wall-clock accurate exam timer (never freezes or drifts when browser tab is backgrounded)
  useEffect(() => {
    if (!isMonitoring) return;

    const syncClock = () => {
      if (activeRunStartMsRef.current !== null) {
        const deltaSec = Math.floor(
          (Date.now() - activeRunStartMsRef.current) / 1000,
        );
        setElapsedSec(accumulatedSecRef.current + Math.max(0, deltaSec));
      }
    };

    syncClock();
    const timer = window.setInterval(syncClock, 500);
    document.addEventListener('visibilitychange', syncClock);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [isMonitoring]);

  // Protect against accidental tab close / page reload while an exam session is running
  useEffect(() => {
    if (!isMonitoring) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isMonitoring]);

  const showBanner = useCallback(
    (label: string, detail: string, severity: 'warning' | 'critical' | 'info') => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      const banner: ActiveBannerAlert = {
        id: `banner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        detail,
        severity,
        timestamp: Date.now(),
      };
      setActiveBanner(banner);

      bannerTimerRef.current = window.setTimeout(() => {
        setActiveBanner(null);
        bannerTimerRef.current = null;
      }, BANNER_DURATION_MS);
    },
    [],
  );

  const handleViolationTriggered = useCallback(
    (payload: ViolationTriggerPayload) => {
      if (!isMonitoringRef.current) return;

      const now = Date.now();
      const cooldownMs = sensitivityRef.current.cooldownMs;
      const cooldownKey = `${payload.trackId ?? 'global'}:${payload.type}`;
      const lastFired = cooldownMapRef.current[cooldownKey] ?? 0;

      // Enforce per-candidate + per-type cooldown so other students in room mode are never blocked
      if (now - lastFired < cooldownMs) {
        return;
      }
      cooldownMapRef.current[cooldownKey] = now;

      const timeStr = formatTimeHHMMSS(now);
      const eventId = `ev-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const sbdPrefix = payload.trackId
        ? `${payload.trackId} | `
        : candidateRef.current.candidateId.trim()
          ? `${candidateRef.current.candidateId.trim()} | `
          : '';
      const snapshot = captureRef.current(
        `${timeStr} | ${sbdPrefix}${payload.severity === 'critical' ? 'NGHIEM TRONG' : 'CAN CHU Y'} | ${payload.label}`,
        payload.highlightBoxes,
      );

      const evidenceId = snapshot
        ? `img-${now}-${Math.random().toString(36).slice(2, 6)}`
        : undefined;

      // Deduplicated memory model: events reference evidenceId instead of duplicating base64 strings
      const newEvent: ProctorEvent = {
        id: eventId,
        timestamp: now,
        timeStr,
        type: payload.type,
        label: payload.label,
        detail: payload.detail,
        severity: payload.severity,
        durationSec: payload.durationSec,
        trackId: payload.trackId,
        evidenceId,
      };

      setEvents((prev) => [newEvent, ...prev]);

      if (snapshot && evidenceId) {
        const newEvidence: EvidenceItem = {
          id: evidenceId,
          eventId,
          timestamp: now,
          timeStr,
          reason: payload.label,
          detail: payload.detail,
          severity: payload.severity,
          imageDataUrl: snapshot,
          isManual: false,
        };
        setEvidence((prev) => [newEvidence, ...prev].slice(0, MAX_EVIDENCE_ITEMS));
      }

      if (payload.severity === 'critical') {
        audioRef.current?.playCriticalBeep();
      } else {
        audioRef.current?.playWarningBeep();
      }

      showBanner(payload.label, payload.detail, payload.severity);
    },
    [showBanner],
  );

  // Automatic Tab Switch / Window Minimize & Optional Fullscreen Exit Detection
  useEffect(() => {
    if (!isMonitoring) return;

    let blurTimer: number | null = null;

    const logTabSwitch = (reasonDetail: string) => {
      if (!isMonitoringRef.current) return;
      handleViolationTriggered({
        type: 'tab_switch',
        label: 'Rời khỏi tab hoặc thu nhỏ trình duyệt',
        detail: reasonDetail,
        severity: 'critical',
        durationSec: 0,
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        logTabSwitch(
          'Thí sinh đã chuyển sang thẻ trình duyệt khác hoặc thu nhỏ cửa sổ thi.',
        );
      }
    };

    const handleWindowBlur = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (isMonitoringRef.current && !document.hasFocus()) {
          logTabSwitch(
            'Cửa sổ làm bài thi mất tiêu điểm (chuyển sang ứng dụng hoặc màn hình khác).',
          );
        }
      }, 220);
    };

    const handleFullscreenChange = () => {
      const active = Boolean(getActiveFullscreenElement());
      setIsFullscreen(active);

      if (active) {
        wasInFullscreenRef.current = true;
        setShowFullscreenExitWarning(false);
        setFullscreenBlockedReason(null);
        return;
      }

      // Ignore intentional exit triggered when proctor ends the exam session
      if (intentionalFullscreenExitRef.current) {
        intentionalFullscreenExitRef.current = false;
        wasInFullscreenRef.current = false;
        return;
      }

      if (
        fullscreenLockEnabled &&
        isMonitoringRef.current &&
        wasInFullscreenRef.current
      ) {
        wasInFullscreenRef.current = false;
        const nextCount = fullscreenExitCountRef.current + 1;
        fullscreenExitCountRef.current = nextCount;
        setFullscreenExitCount(nextCount);
        setShowFullscreenExitWarning(true);

        // Clear cooldown for fullscreen_exit so EVERY deliberate exit during an exam is faithfully logged
        delete cooldownMapRef.current['global:fullscreen_exit'];
        handleViolationTriggered({
          type: 'fullscreen_exit',
          label: `Thoát chế độ toàn màn hình (lần ${nextCount})`,
          detail:
            'Người dùng vừa thoát khỏi chế độ toàn màn hình trong khi phiên thi đang diễn ra. Yêu cầu quay lại toàn màn hình ngay.',
          severity: 'critical',
          durationSec: 0,
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [fullscreenLockEnabled, handleViolationTriggered, isMonitoring]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const toggleFullscreenLock = useCallback(() => {
    if (isMonitoringRef.current) return;
    setFullscreenLockEnabled((prev) => !prev);
  }, []);

  const setProctorMode = useCallback((mode: ProctorMode) => {
    if (isMonitoringRef.current) return;
    setProctorModeState(mode);
  }, []);

  const setSensitivityId = useCallback((id: SensitivityPresetId) => {
    if (isMonitoringRef.current) return;
    setSensitivityIdState(id);
  }, []);

  const updateCandidate = useCallback((patch: Partial<CandidateProfile>) => {
    if (isMonitoringRef.current) return;
    setCandidate((prev) => ({...prev, ...patch}));
  }, []);

  const recordLiveFaceCount = useCallback((count: number) => {
    if (isMonitoringRef.current && count > peakFaceCountRef.current) {
      peakFaceCountRef.current = count;
    }
  }, []);

  const reenterFullscreen = useCallback(async (): Promise<boolean> => {
    const result = await requestBrowserFullscreen();
    if (result.ok) {
      wasInFullscreenRef.current = true;
      setIsFullscreen(true);
      setShowFullscreenExitWarning(false);
      setFullscreenBlockedReason(null);
      return true;
    }
    setFullscreenBlockedReason(result.reason);
    return false;
  }, []);

  const startMonitoring = useCallback(() => {
    audioRef.current?.unlock();
    const now = Date.now();
    if (sessionStartRef.current === 0) {
      sessionIdRef.current = generateSessionId();
      sessionStartRef.current = now;
    }
    activeRunStartMsRef.current = now;
    intentionalFullscreenExitRef.current = false;
    setSessionSummary(null);
    setShowFullscreenExitWarning(false);
    setFullscreenBlockedReason(null);
    isMonitoringRef.current = true;
    setIsMonitoring(true);

    if (fullscreenLockEnabled) {
      void requestBrowserFullscreen().then((result) => {
        if (result.ok) {
          wasInFullscreenRef.current = true;
          setIsFullscreen(true);
          setShowFullscreenExitWarning(false);
          setFullscreenBlockedReason(null);
        } else if (isMonitoringRef.current) {
          setFullscreenBlockedReason(result.reason);
        }
      });
    }
  }, [fullscreenLockEnabled]);

  const captureManualVerification = useCallback((): boolean => {
    audioRef.current?.unlock();
    const now = Date.now();
    const timeStr = formatTimeHHMMSS(now);
    const sbdPrefix = candidateRef.current.candidateId.trim()
      ? `${candidateRef.current.candidateId.trim()} | `
      : '';
    const snapshot = captureRef.current(
      `${timeStr} | ${sbdPrefix}XAC THUC THU CONG`,
    );
    if (!snapshot) return false;

    const eventId = `ev-manual-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const evidenceId = `img-manual-${now}-${Math.random().toString(36).slice(2, 6)}`;

    const manualEvent: ProctorEvent = {
      id: eventId,
      timestamp: now,
      timeStr,
      type: 'manual_capture',
      label: 'Chụp ảnh xác thực thủ công',
      detail:
        'Ảnh xác thực khuôn mặt thí sinh được chụp trực tiếp từ camera thật.',
      severity: 'info',
      durationSec: 0,
      evidenceId,
      isManualVerification: true,
    };

    const manualEvidence: EvidenceItem = {
      id: evidenceId,
      eventId,
      timestamp: now,
      timeStr,
      reason: 'Ảnh xác thực thủ công',
      detail: 'Ảnh xác thực trực tiếp từ phần cứng camera',
      severity: 'info',
      imageDataUrl: snapshot,
      isManual: true,
    };

    setEvents((prev) => [manualEvent, ...prev]);
    setEvidence((prev) => [manualEvidence, ...prev].slice(0, MAX_EVIDENCE_ITEMS));
    audioRef.current?.playCaptureTone();
    showBanner(
      'Đã lưu ảnh xác thực thủ công',
      'Khung hình thật đã được lưu vào Thư viện ảnh bằng chứng.',
      'info',
    );
    return true;
  }, [showBanner]);

  const stats = useMemo(() => {
    let warningCount = 0;
    let criticalCount = 0;
    let manualCaptureCount = 0;
    for (const ev of events) {
      if (ev.severity === 'warning') warningCount += 1;
      else if (ev.severity === 'critical') criticalCount += 1;
      else if (ev.isManualVerification) manualCaptureCount += 1;
    }
    return {
      totalViolations: warningCount + criticalCount,
      warningCount,
      criticalCount,
      manualCaptureCount,
    };
  }, [events]);

  const evidenceById = useMemo(() => {
    const map: Record<string, EvidenceItem> = {};
    for (const item of evidence) {
      map[item.id] = item;
    }
    return map;
  }, [evidence]);

  const endMonitoringAndShowReport = useCallback(
    (liveResolutionOverride?: string) => {
      const endedAt = Date.now();
      let finalElapsed = elapsedSec;
      if (activeRunStartMsRef.current !== null) {
        finalElapsed =
          accumulatedSecRef.current +
          Math.max(0, Math.floor((endedAt - activeRunStartMsRef.current) / 1000));
        accumulatedSecRef.current = finalElapsed;
        activeRunStartMsRef.current = null;
        setElapsedSec(finalElapsed);
      }

      // Synchronously mark session ended BEFORE exiting fullscreen so fullscreenchange never logs a false violation
      isMonitoringRef.current = false;
      intentionalFullscreenExitRef.current = true;
      setIsMonitoring(false);
      setShowFullscreenExitWarning(false);
      setFullscreenBlockedReason(null);

      void exitBrowserFullscreen();

      const startedAt = sessionStartRef.current || endedAt - finalElapsed * 1000;

      const summary: SessionSummary = {
        sessionId: sessionIdRef.current,
        startedAt,
        endedAt,
        elapsedSec: finalElapsed,
        proctorMode: proctorModeRef.current,
        peakFaceCount: peakFaceCountRef.current,
        candidate: {...candidateRef.current},
        sensitivityLabel: `${sensitivityRef.current.label} (${sensitivityRef.current.description})`,
        cameraSourceType,
        cameraSourceLabel,
        devicePlatform: isMobile ? 'mobile' : 'desktop',
        resolution: liveResolutionOverride || resolutionText,
        totalViolations: stats.totalViolations,
        warningCount: stats.warningCount,
        criticalCount: stats.criticalCount,
        manualCaptureCount: stats.manualCaptureCount,
        events,
        evidence,
      };

      setSessionSummary(summary);
    },
    [
      cameraSourceLabel,
      cameraSourceType,
      elapsedSec,
      evidence,
      events,
      isMobile,
      resolutionText,
      stats.criticalCount,
      stats.manualCaptureCount,
      stats.totalViolations,
      stats.warningCount,
    ],
  );

  const startNewSession = useCallback(() => {
    isMonitoringRef.current = false;
    intentionalFullscreenExitRef.current = true;
    setIsMonitoring(false);
    setElapsedSec(0);
    accumulatedSecRef.current = 0;
    activeRunStartMsRef.current = null;
    peakFaceCountRef.current = 0;
    fullscreenExitCountRef.current = 0;
    wasInFullscreenRef.current = Boolean(getActiveFullscreenElement());
    setFullscreenExitCount(0);
    setShowFullscreenExitWarning(false);
    setFullscreenBlockedReason(null);
    setEvents([]);
    setEvidence([]);
    setActiveBanner(null);
    setSessionSummary(null);
    cooldownMapRef.current = {};
    sessionIdRef.current = generateSessionId();
    sessionStartRef.current = 0;
    void exitBrowserFullscreen();
  }, []);

  const closeSummaryModal = useCallback(() => {
    setSessionSummary(null);
  }, []);

  const recentEvents = useMemo(
    () => events.slice(0, MAX_DISPLAY_EVENTS),
    [events],
  );

  return {
    isMonitoring,
    elapsedSec,
    soundEnabled,
    fullscreenLockEnabled,
    isFullscreen,
    fullscreenExitCount,
    showFullscreenExitWarning,
    fullscreenBlockedReason,
    proctorMode,
    sensitivityId,
    sensitivity,
    candidate,
    events,
    recentEvents,
    evidence,
    evidenceById,
    totalViolations: stats.totalViolations,
    warningCount: stats.warningCount,
    criticalCount: stats.criticalCount,
    manualCaptureCount: stats.manualCaptureCount,
    activeBanner,
    sessionSummary,
    toggleSound,
    toggleFullscreenLock,
    reenterFullscreen,
    setProctorMode,
    setSensitivityId,
    updateCandidate,
    recordLiveFaceCount,
    startMonitoring,
    endMonitoringAndShowReport,
    startNewSession,
    closeSummaryModal,
    handleViolationTriggered,
    captureManualVerification,
  };
}
