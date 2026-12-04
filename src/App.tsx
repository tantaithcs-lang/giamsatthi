import {useCallback, useEffect, useRef, useState} from 'react';
import {CameraControls} from './components/CameraControls';
import {CameraViewport} from './components/CameraViewport';
import {EvidenceLightboxModal} from './components/EvidenceLightboxModal';
import {ExamSetupBar} from './components/ExamSetupBar';
import {FullscreenWarningBanner} from './components/FullscreenWarningBanner';
import {GuideModal} from './components/GuideModal';
import {HeaderBar} from './components/HeaderBar';
import {IpCameraModal} from './components/IpCameraModal';
import {MonitoringPanels} from './components/MonitoringPanels';
import {SessionReportModal} from './components/SessionReportModal';
import {useDeviceCamera} from './hooks/useDeviceCamera';
import {useExamSession} from './hooks/useExamSession';
import {useFaceProctor, type ViolationTriggerPayload} from './hooks/useFaceProctor';
import type {
  EvidenceItem,
  ProctorEvent,
  SnapshotHighlightBox,
} from './types/proctoring';

export default function App() {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mobileTab, setMobileTab] = useState<'status' | 'log' | 'evidence'>('status');
  const [isIpModalOpen, setIsIpModalOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [inspectedEvidence, setInspectedEvidence] = useState<EvidenceItem | null>(null);

  // Ref bridges so useExamSession and useFaceProctor communicate cleanly with zero circular state
  const violationHandlerRef = useRef<(payload: ViolationTriggerPayload) => void>(() => {});
  const captureSnapshotRef = useRef<
    (captionText?: string, highlightBoxes?: SnapshotHighlightBox[]) => string | null
  >(() => null);
  const stableViolationCallback = useCallback((payload: ViolationTriggerPayload) => {
    violationHandlerRef.current(payload);
  }, []);
  const stableCaptureSnapshot = useCallback(
    (captionText?: string, highlightBoxes?: SnapshotHighlightBox[]) => {
      return captureSnapshotRef.current(captionText, highlightBoxes);
    },
    [],
  );

  // 1. Real hardware WebRTC & IP camera manager
  const camera = useDeviceCamera();

  const activeCameraLabel =
    camera.hardwareInfo?.label ||
    (camera.sourceType === 'ip'
      ? camera.ipConfig.name || 'Camera IP Gia Đình'
      : camera.isMobile
        ? camera.facingMode === 'user'
          ? 'Camera Trước'
          : 'Camera Sau'
        : 'Webcam thiết bị');

  const hardwareResolutionText = camera.hardwareInfo
    ? `${camera.hardwareInfo.width}×${camera.hardwareInfo.height}`
    : 'Chưa xác định';

  // 2. Exam session timer, violation logger, cooldowns, tab-switch guard, audio & report
  const session = useExamSession({
    captureSnapshot: stableCaptureSnapshot,
    cameraSourceType: camera.sourceType,
    cameraSourceLabel: activeCameraLabel,
    isMobile: camera.isMobile,
    resolutionText: hardwareResolutionText,
  });

  // 3. Local 100% browser-based MediaPipe FaceLandmarker AI engine (Single vs 30-face Room Mode)
  const proctor = useFaceProctor({
    videoRef: camera.videoRef,
    ipImageRef: camera.ipImageRef,
    overlayCanvasRef,
    cameraStatus: camera.status,
    sourceType: camera.sourceType,
    ipActiveMode: camera.ipActiveMode,
    isMirrored: camera.isMirrored,
    isMonitoring: session.isMonitoring,
    proctorMode: session.proctorMode,
    sensitivity: session.sensitivity,
    onViolationDetected: stableViolationCallback,
  });

  violationHandlerRef.current = session.handleViolationTriggered;
  captureSnapshotRef.current = proctor.captureSnapshot;

  const {recordLiveFaceCount} = session;
  useEffect(() => {
    recordLiveFaceCount(proctor.metrics.faceCount);
  }, [proctor.metrics.faceCount, recordLiveFaceCount]);

  const liveResolutionText =
    proctor.metrics.frameWidth > 0 && proctor.metrics.frameHeight > 0
      ? `${proctor.metrics.frameWidth}×${proctor.metrics.frameHeight}`
      : hardwareResolutionText;

  const handleInspectEventEvidence = useCallback(
    (event: ProctorEvent) => {
      const found =
        (event.evidenceId ? session.evidenceById[event.evidenceId] : undefined) ||
        session.evidence.find((item) => item.eventId === event.id);
      if (found) {
        setInspectedEvidence(found);
      }
    },
    [session.evidence, session.evidenceById],
  );

  const handleSwitchBackToDevice = useCallback(() => {
    camera.switchSourceType('device');
  }, [camera]);

  const handleEndMonitoring = useCallback(() => {
    session.endMonitoringAndShowReport(liveResolutionText);
  }, [liveResolutionText, session]);

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-900 flex flex-col">
      {/* Top Institutional Navy Header */}
      <HeaderBar
        cameraStatus={camera.status}
        sourceType={camera.sourceType}
        cameraLabel={activeCameraLabel}
        isMonitoring={session.isMonitoring}
        elapsedSec={session.elapsedSec}
        soundEnabled={session.soundEnabled}
        fullscreenLockEnabled={session.fullscreenLockEnabled}
        isFullscreen={session.isFullscreen}
        onEnterFullscreen={() => void session.reenterFullscreen()}
        onToggleSound={session.toggleSound}
        onOpenIpConfig={() => setIsIpModalOpen(true)}
        onOpenGuide={() => setIsGuideOpen(true)}
      />

      {/* Responsive Workspace: Desktop 2-Column (~58% / ~42%) | Mobile 1-Column */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* Persistent Fullscreen Exit Warning / Notice when exam session is active */}
        {session.isMonitoring && session.fullscreenLockEnabled && (
          <FullscreenWarningBanner
            showExitWarning={session.showFullscreenExitWarning}
            exitCount={session.fullscreenExitCount}
            blockedReason={session.fullscreenBlockedReason}
            onReenterFullscreen={() => void session.reenterFullscreen()}
          />
        )}

        {/* Candidate Profile, Single vs Room Mode, AI Sensitivity & Pre-Flight Readiness */}
        <ExamSetupBar
          candidate={session.candidate}
          proctorMode={session.proctorMode}
          sensitivityId={session.sensitivityId}
          fullscreenLockEnabled={session.fullscreenLockEnabled}
          isMonitoring={session.isMonitoring}
          cameraStatus={camera.status}
          metrics={proctor.metrics}
          onUpdateCandidate={session.updateCandidate}
          onChangeProctorMode={session.setProctorMode}
          onChangeSensitivity={session.setSensitivityId}
          onToggleFullscreenLock={session.toggleFullscreenLock}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column (~58% on Desktop = 7/12): 4:3 Real Camera + Controls + CTA */}
          <div className="lg:col-span-7 space-y-3.5">
            <CameraViewport
              videoRef={camera.videoRef}
              ipImageRef={camera.ipImageRef}
              overlayCanvasRef={overlayCanvasRef}
              sourceType={camera.sourceType}
              cameraStatus={camera.status}
              ipActiveMode={camera.ipActiveMode}
              ipImageSrc={camera.ipImageSrc}
              isMirrored={camera.isMirrored}
              isMobile={camera.isMobile}
              envDiagnostics={camera.envDiagnostics}
              isMonitoring={session.isMonitoring}
              error={camera.error}
              metrics={proctor.metrics}
              activeBanner={session.activeBanner}
              onStartDeviceCamera={() => void camera.startDeviceCamera()}
              onReconnect={() => void camera.reconnectCamera()}
              onOpenIpConfig={() => setIsIpModalOpen(true)}
              onSwitchBackToDevice={handleSwitchBackToDevice}
              onRetryAi={proctor.retryLoadAi}
              onIpStreamLost={camera.reportIpStreamLost}
            />

            <CameraControls
              isMobile={camera.isMobile}
              sourceType={camera.sourceType}
              cameraStatus={camera.status}
              devices={camera.devices}
              selectedDeviceId={camera.selectedDeviceId}
              facingMode={camera.facingMode}
              isMirrored={camera.isMirrored}
              hardwareInfo={camera.hardwareInfo}
              ipConfig={camera.ipConfig}
              metrics={proctor.metrics}
              isMonitoring={session.isMonitoring}
              onSwitchSource={camera.switchSourceType}
              onSelectDevice={(id) => void camera.selectDevice(id)}
              onRefreshDevices={() => void camera.refreshDevices()}
              onSwitchFacing={(mode) => void camera.switchFacingMode(mode)}
              onToggleFacing={() => void camera.toggleFacingMode()}
              onStartCamera={() => void camera.startDeviceCamera()}
              onStopCamera={camera.stopCamera}
              onReconnect={() => void camera.reconnectCamera()}
              onOpenIpConfig={() => setIsIpModalOpen(true)}
              onConnectIp={() => void camera.connectIpCamera()}
              onManualCapture={() => void session.captureManualVerification()}
              onStartMonitoring={session.startMonitoring}
              onEndMonitoring={handleEndMonitoring}
            />
          </div>

          {/* Right Column (~42% on Desktop = 5/12): Status, Log, Evidence Gallery & Privacy */}
          <div className="lg:col-span-5">
            <MonitoringPanels
              isMonitoring={session.isMonitoring}
              elapsedSec={session.elapsedSec}
              metrics={proctor.metrics}
              recentEvents={session.recentEvents}
              evidence={session.evidence}
              evidenceById={session.evidenceById}
              totalViolations={session.totalViolations}
              warningCount={session.warningCount}
              criticalCount={session.criticalCount}
              mobileTab={mobileTab}
              onChangeMobileTab={setMobileTab}
              onInspectEvidence={setInspectedEvidence}
              onInspectEventEvidence={handleInspectEventEvidence}
              onResetTrackedSeats={proctor.resetTrackedSeats}
            />
          </div>
        </div>
      </main>

      {/* Modals */}
      <IpCameraModal
        isOpen={isIpModalOpen}
        config={camera.ipConfig}
        configSaved={camera.ipConfigSaved}
        diagnostic={camera.ipDiagnostic}
        onChangeConfig={camera.updateIpConfig}
        onSaveConfig={camera.saveIpConfig}
        onTestConnection={() => void camera.testIpConnection()}
        onConnectIp={() => void camera.connectIpCamera()}
        onSwitchBackToDevice={handleSwitchBackToDevice}
        onClose={() => setIsIpModalOpen(false)}
      />

      <EvidenceLightboxModal
        item={inspectedEvidence}
        onClose={() => setInspectedEvidence(null)}
      />

      <SessionReportModal
        summary={session.sessionSummary}
        onClose={session.closeSummaryModal}
        onStartNewSession={session.startNewSession}
        onInspectEvidence={setInspectedEvidence}
      />

      <GuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
    </div>
  );
}
