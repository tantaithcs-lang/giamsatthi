import {useState} from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Lock,
  Maximize2,
  SlidersHorizontal,
  UserRound,
  Users,
} from 'lucide-react';
import {
  ROOM_MODE_MAX_FACES,
  SENSITIVITY_PRESETS,
  type CameraStatus,
  type CandidateProfile,
  type ProctorMetrics,
  type ProctorMode,
  type SensitivityPresetId,
} from '../types/proctoring';

interface ExamSetupBarProps {
  candidate: CandidateProfile;
  proctorMode: ProctorMode;
  sensitivityId: SensitivityPresetId;
  fullscreenLockEnabled: boolean;
  isMonitoring: boolean;
  cameraStatus: CameraStatus;
  metrics: ProctorMetrics;
  onUpdateCandidate: (patch: Partial<CandidateProfile>) => void;
  onChangeProctorMode: (mode: ProctorMode) => void;
  onChangeSensitivity: (id: SensitivityPresetId) => void;
  onToggleFullscreenLock: () => void;
}

export function ExamSetupBar({
  candidate,
  proctorMode,
  sensitivityId,
  fullscreenLockEnabled,
  isMonitoring,
  cameraStatus,
  metrics,
  onUpdateCandidate,
  onChangeProctorMode,
  onChangeSensitivity,
  onToggleFullscreenLock,
}: ExamSetupBarProps) {
  const [expanded, setExpanded] = useState(false);

  const isRoomMode = proctorMode === 'room';
  const cameraReady = cameraStatus === 'active';
  const aiReady = metrics.aiStatus === 'ready';
  const faceAndLightReady = isRoomMode
    ? cameraReady && metrics.faceCount >= 1 && metrics.lighting !== 'very_dark'
    : cameraReady && metrics.faceCount === 1 && metrics.lighting !== 'very_dark';
  const fourthCheckReady = isRoomMode
    ? cameraReady && metrics.frameWidth >= 1280
    : cameraReady && metrics.antiSpoof.status === 'live';

  const readyCount =
    (cameraReady ? 1 : 0) +
    (aiReady ? 1 : 0) +
    (faceAndLightReady ? 1 : 0) +
    (fourthCheckReady ? 1 : 0);

  const activePreset = SENSITIVITY_PRESETS[sensitivityId];

  const candidateSummary = candidate.fullName.trim()
    ? `${candidate.fullName.trim()}${candidate.candidateId.trim() ? ` · ${candidate.candidateId.trim()}` : ''}${candidate.examTitle.trim() ? ` · ${candidate.examTitle.trim()}` : ''}`
    : isRoomMode
      ? 'Phòng thi tập trung · Theo dõi độc lập tối đa 30 thí sinh'
      : 'Chưa nhập thông tin thí sinh (tùy chọn cho báo cáo)';

  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Compact Header Row: Proctor Mode Switcher + Candidate Summary + Expand Button */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
          {/* Prominent Dual-Mode Segmented Control */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 shrink-0"
            role="tablist"
            aria-label="Chọn chế độ giám sát"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isRoomMode}
              disabled={isMonitoring && isRoomMode}
              title={
                isMonitoring && isRoomMode
                  ? 'Kết thúc phiên thi để đổi chế độ giám sát'
                  : 'Giám sát 1 thí sinh trực diện + chống giả mạo'
              }
              onClick={() => onChangeProctorMode('single')}
              className={`min-h-[38px] px-3 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                !isRoomMode
                  ? 'bg-[#042544] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Cá nhân (1 thí sinh)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRoomMode}
              disabled={isMonitoring && !isRoomMode}
              title={
                isMonitoring && !isRoomMode
                  ? 'Kết thúc phiên thi để đổi chế độ giám sát'
                  : `Theo dõi đồng thời tối đa ${ROOM_MODE_MAX_FACES} thí sinh trong phòng thi`
              }
              onClick={() => onChangeProctorMode('room')}
              className={`min-h-[38px] px-3 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isRoomMode
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Phòng thi (Tối đa {ROOM_MODE_MAX_FACES} thí sinh)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            {isMonitoring && (
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            )}
            <div className="flex flex-wrap items-center gap-x-2 text-xs sm:text-sm min-w-0">
              <span className="font-semibold text-slate-900 truncate">
                {candidateSummary}
              </span>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-600 whitespace-nowrap hidden md:inline">
                Ngưỡng AI: <strong className="text-slate-800">{activePreset.label}</strong>
              </span>
              {fullscreenLockEnabled && (
                <>
                  <span className="text-slate-300 hidden xl:inline" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-blue-700 font-medium whitespace-nowrap hidden xl:inline">
                    Tự động toàn màn hình
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="min-h-[40px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          <span>
            {isMonitoring
              ? 'Xem thiết lập phiên'
              : isRoomMode
                ? 'Thông tin phòng thi & Ngưỡng AI'
                : 'Thông tin thí sinh & Ngưỡng AI'}
          </span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Collapsible Candidate / Exam Room Profile & Sensitivity Settings */}
      {expanded && (
        <div className="px-4 py-3.5 border-t border-slate-100 bg-slate-50/60 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="candidate-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isRoomMode ? 'Tên giám thị / Điểm thi' : 'Họ và tên thí sinh'}
              </label>
              <input
                id="candidate-name"
                type="text"
                value={candidate.fullName}
                onChange={(e) => onUpdateCandidate({fullName: e.target.value})}
                disabled={isMonitoring}
                placeholder={isRoomMode ? 'VD: Phòng thi A203 - GV Trần Minh' : 'VD: Nguyễn Minh Anh'}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="candidate-id"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isRoomMode ? 'Mã phòng thi' : 'Số báo danh / MSSV'}
              </label>
              <input
                id="candidate-id"
                type="text"
                value={candidate.candidateId}
                onChange={(e) => onUpdateCandidate({candidateId: e.target.value})}
                disabled={isMonitoring}
                placeholder={isRoomMode ? 'VD: P203-CA1' : 'VD: SV2026-0142'}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="exam-title"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Môn thi / Ca thi
              </label>
              <input
                id="exam-title"
                type="text"
                value={candidate.examTitle}
                onChange={(e) => onUpdateCandidate({examTitle: e.target.value})}
                disabled={isMonitoring}
                placeholder="VD: Tin học đại cương · Ca 1"
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-700">
                Độ nhạy phát hiện vi phạm AI
              </div>
              <div className="inline-flex items-center p-1 bg-white rounded-lg border border-slate-200 gap-1">
                {(['strict', 'standard', 'flexible'] as SensitivityPresetId[]).map(
                  (id) => {
                    const preset = SENSITIVITY_PRESETS[id];
                    const active = sensitivityId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={isMonitoring}
                        onClick={() => onChangeSensitivity(id)}
                        className={`min-h-[38px] px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#042544] text-white'
                            : 'text-slate-600 hover:bg-slate-100 disabled:opacity-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  },
                )}
              </div>
              <p className="text-[11px] text-slate-500">{activePreset.description}</p>
            </div>

            <label
              className={`flex items-center gap-2.5 min-h-[44px] px-3.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-800 ${
                isMonitoring ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50'
              }`}
            >
              <input
                type="checkbox"
                checked={fullscreenLockEnabled}
                onChange={onToggleFullscreenLock}
                disabled={isMonitoring}
                className="w-4 h-4 accent-blue-600 rounded"
              />
              <Maximize2 className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <span>Tự động toàn màn hình & cảnh báo nếu thoát khi đang thi</span>
            </label>
          </div>
        </div>
      )}

      {/* Pre-Flight System Readiness Checklist (Visible before starting exam) */}
      {!isMonitoring && (
        <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
          <span className="font-semibold text-slate-700 whitespace-nowrap font-mono tabular-nums">
            Kiểm tra sẵn sàng ({readyCount}/4):
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 flex-1">
            <ReadinessItem ok={cameraReady} label="Camera thật" />
            <ReadinessItem
              ok={aiReady}
              label={
                aiReady && metrics.aiDelegate
                  ? `AI cục bộ (${metrics.aiDelegate} · ${metrics.maxFacesCapacity} mặt)`
                  : 'AI cục bộ'
              }
            />
            <ReadinessItem
              ok={faceAndLightReady}
              label={
                isRoomMode
                  ? `Đang thấy ${metrics.faceCount}/${ROOM_MODE_MAX_FACES} thí sinh & đủ sáng`
                  : '1 khuôn mặt & đủ sáng'
              }
            />
            <ReadinessItem
              ok={fourthCheckReady}
              label={
                isRoomMode
                  ? metrics.frameWidth >= 1280
                    ? `Độ phân giải HD (${metrics.frameWidth}×${metrics.frameHeight})`
                    : 'Khuyến nghị camera ≥ 720p cho phòng rộng'
                  : metrics.antiSpoof.status === 'calibrating'
                    ? 'Đang xác thực thực thể'
                    : 'Chống giả mạo (Live)'
              }
            />
          </div>
        </div>
      )}
    </section>
  );
}

function ReadinessItem({ok, label}: {ok: boolean; label: string}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
        ok ? 'text-emerald-700 font-medium' : 'text-slate-500'
      }`}
    >
      {ok ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
      ) : (
        <CircleAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}
