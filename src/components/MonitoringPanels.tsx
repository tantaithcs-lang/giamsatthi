import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  RotateCcw,
  ScanFace,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {formatDurationMMSS} from '../utils/reportExport';
import type {
  EvidenceItem,
  PostureStatus,
  ProctorEvent,
  ProctorMetrics,
} from '../types/proctoring';

type EventFilterType = 'all' | 'critical' | 'warning' | 'info';

interface MonitoringPanelsProps {
  isMonitoring: boolean;
  elapsedSec: number;
  metrics: ProctorMetrics;
  recentEvents: ProctorEvent[];
  evidence: EvidenceItem[];
  evidenceById: Record<string, EvidenceItem>;
  totalViolations: number;
  warningCount: number;
  criticalCount: number;
  mobileTab: 'status' | 'log' | 'evidence';
  onChangeMobileTab: (tab: 'status' | 'log' | 'evidence') => void;
  onInspectEvidence: (item: EvidenceItem) => void;
  onInspectEventEvidence: (event: ProctorEvent) => void;
  onResetTrackedSeats?: () => void;
}

function postureLabelVN(posture: PostureStatus): string {
  switch (posture) {
    case 'straight':
      return 'Nhìn thẳng màn hình';
    case 'left':
      return 'Quay đầu sang trái';
    case 'right':
      return 'Quay đầu sang phải';
    case 'down':
      return 'Cúi đầu nhìn xuống';
    case 'neighbor':
      return 'Nghi ngờ trao đổi với thí sinh bên cạnh';
    case 'talking':
      return 'Nghi ngờ nói chuyện / thì thầm';
    case 'missing':
      return 'Không phát hiện khuôn mặt / Rời vị trí';
    case 'multiple':
      return 'Phát hiện nhiều người trong khung hình';
    case 'occluded':
      return 'Che khuất khuôn mặt / Quá tối';
    case 'spoof_photo':
      return 'Nghi ngờ ảnh tĩnh / Video đóng băng';
    case 'spoof_screen':
      return 'Nghi ngờ màn hình phụ trước camera';
    default:
      return 'Đang chờ tín hiệu camera thật';
  }
}

export function MonitoringPanels({
  isMonitoring,
  elapsedSec,
  metrics,
  recentEvents,
  evidence,
  evidenceById,
  totalViolations,
  warningCount,
  criticalCount,
  mobileTab,
  onChangeMobileTab,
  onInspectEvidence,
  onInspectEventEvidence,
  onResetTrackedSeats,
}: MonitoringPanelsProps) {
  const [eventFilter, setEventFilter] = useState<EventFilterType>('all');
  const [selectedTrackFilter, setSelectedTrackFilter] = useState<string | null>(
    null,
  );

  const effectiveTrackFilter =
    metrics.proctorMode === 'room' ? selectedTrackFilter : null;

  const filteredEvents = useMemo(() => {
    return recentEvents.filter((ev) => {
      if (eventFilter !== 'all' && ev.severity !== eventFilter) return false;
      if (effectiveTrackFilter && ev.trackId !== effectiveTrackFilter) {
        return false;
      }
      return true;
    });
  }, [effectiveTrackFilter, eventFilter, recentEvents]);

  const overallDisplay = (() => {
    if (metrics.posture === 'standby') {
      return {
        label: 'Chưa kích hoạt',
        textClass: 'text-slate-600',
        bgClass: 'bg-slate-100 border-slate-200',
        icon: Clock,
      };
    }
    if (metrics.overallStatus === 'critical') {
      return {
        label: 'Cảnh báo vi phạm',
        textClass: 'text-red-700',
        bgClass: 'bg-red-50 border-red-200',
        icon: ShieldAlert,
      };
    }
    if (metrics.overallStatus === 'warning') {
      return {
        label: 'Cần chú ý',
        textClass: 'text-amber-700',
        bgClass: 'bg-amber-50 border-amber-200',
        icon: AlertTriangle,
      };
    }
    return {
      label: 'Bình thường',
      textClass: 'text-emerald-700',
      bgClass: 'bg-emerald-50 border-emerald-200',
      icon: CheckCircle2,
    };
  })();

  const StatusIcon = overallDisplay.icon;
  const holdThreshold = Math.max(0.5, metrics.holdThresholdSec || 2);

  return (
    <div className="space-y-4">
      {/* Mobile-Only 3-Tab Segmented Navigation (< 1024px) */}
      <div
        className="lg:hidden grid grid-cols-3 gap-1 p-1 bg-white rounded-xl border border-slate-200"
        role="tablist"
        aria-label="Chuyển mục thông tin giám sát"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'status'}
          onClick={() => onChangeMobileTab('status')}
          className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            mobileTab === 'status'
              ? 'bg-[#042544] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Trạng thái
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'log'}
          onClick={() => onChangeMobileTab('log')}
          className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            mobileTab === 'log'
              ? 'bg-[#042544] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Nhật ký ({recentEvents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'evidence'}
          onClick={() => onChangeMobileTab('evidence')}
          className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            mobileTab === 'evidence'
              ? 'bg-[#042544] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Bằng chứng ({evidence.length})
        </button>
      </div>

      {/* SECTION 1: Status & Real-Time Metrics */}
      <section
        className={`bg-white rounded-xl border border-slate-200 p-4 space-y-4 ${
          mobileTab === 'status' ? 'block' : 'hidden lg:block'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Trạng thái &amp; Chỉ số thời gian thực
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isMonitoring
                ? `Đang ghi nhận vi phạm liên tục ≥ ${holdThreshold.toFixed(1)} giây`
                : 'Chế độ xem trước — bấm "Bắt đầu giám sát" để ghi nhật ký'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[11px] font-medium text-slate-500">
              Đồng hồ thi
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-[#042544] leading-none mt-1">
              {formatDurationMMSS(elapsedSec)}
            </div>
          </div>
        </div>

        {/* Current Overall Status + Posture Summary */}
        <div
          className={`rounded-lg border px-3.5 py-3 flex items-start justify-between gap-3 ${overallDisplay.bgClass}`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <StatusIcon
              className={`w-5 h-5 shrink-0 mt-0.5 ${overallDisplay.textClass}`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className={`text-sm font-bold ${overallDisplay.textClass}`}>
                {overallDisplay.label}
              </div>
              <div className="text-xs text-slate-700 mt-0.5 flex items-center gap-1.5">
                <UserCheck
                  className="w-3.5 h-3.5 text-slate-500 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {metrics.proctorMode === 'room' ? (
                    <>
                      Phòng thi:{' '}
                      <strong className="font-semibold">
                        {metrics.faceCount === 0
                          ? 'Chưa thấy thí sinh nào'
                          : metrics.flaggedFaceCount > 0
                            ? `${metrics.flaggedFaceCount}/${metrics.faceCount} thí sinh có dấu hiệu bất thường`
                            : `${metrics.faceCount} thí sinh đang làm bài nghiêm túc`}
                      </strong>
                    </>
                  ) : (
                    <>
                      Tư thế:{' '}
                      <strong className="font-semibold">
                        {postureLabelVN(metrics.posture)}
                      </strong>
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>
          {metrics.faceCount > 0 && metrics.proctorMode === 'single' && (
            <div className="text-right font-mono tabular-nums text-[11px] text-slate-600 shrink-0">
              <div>Yaw {metrics.yawDeg}°</div>
              <div>Pitch {metrics.pitchDeg}°</div>
            </div>
          )}
          {metrics.proctorMode === 'room' && (
            <div className="text-right font-mono tabular-nums text-[11px] text-slate-600 shrink-0">
              <div className="font-semibold text-slate-800">
                {metrics.faceCount}/{metrics.maxFacesCapacity} mặt
              </div>
              <div className={metrics.flaggedFaceCount > 0 ? 'text-red-700 font-semibold' : ''}>
                Bất thường: {metrics.flaggedFaceCount}
              </div>
            </div>
          )}
        </div>

        {/* Active continuous violation countdown bar */}
        {isMonitoring && metrics.activeIssueLabel && metrics.activeIssueSeconds > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-amber-800 truncate pr-2">
                Đang phát hiện: {metrics.activeIssueLabel}
              </span>
              <span className="font-mono tabular-nums text-amber-800 shrink-0">
                {Math.min(holdThreshold, metrics.activeIssueSeconds).toFixed(1)}s /{' '}
                {holdThreshold.toFixed(1)}s
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{
                  width: `${Math.min(100, (metrics.activeIssueSeconds / holdThreshold) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Single Mode: Anti-Spoofing Row | Room Mode: Live Multi-Candidate Roster */}
        {metrics.proctorMode === 'room' ? (
          <div className="pt-2.5 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Users className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                <span>Theo dõi độc lập từng thí sinh ({metrics.trackedCandidates.length})</span>
              </div>
              <div className="flex items-center gap-2">
                {!isMonitoring && onResetTrackedSeats && metrics.trackedCandidates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTrackFilter(null);
                      onResetTrackedSeats();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900 cursor-pointer whitespace-nowrap"
                    title="Đánh lại số thứ tự TS-01, TS-02... theo vị trí hiện tại"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Đặt lại mã TS</span>
                  </button>
                )}
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  Tối đa {metrics.maxFacesCapacity}
                </span>
              </div>
            </div>

            {metrics.trackedCandidates.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                Hướng camera về phía phòng thi. Hệ thống sẽ tự động gắn mã <strong className="font-mono">TS-01, TS-02...</strong> và kiểm tra hành vi (quay trái/phải, cúi sâu, nói chuyện, trao đổi bài, rời vị trí) cho từng thí sinh riêng biệt.
              </p>
            ) : (
              <div className="max-h-[190px] overflow-y-auto proctor-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-0.5">
                {metrics.trackedCandidates.map((cand) => {
                  const isFiltered = selectedTrackFilter === cand.trackId;
                  return (
                    <button
                      key={cand.trackId}
                      type="button"
                      onClick={() =>
                        setSelectedTrackFilter((prev) =>
                          prev === cand.trackId ? null : cand.trackId,
                        )
                      }
                      title="Nhấp để lọc nhật ký riêng cho thí sinh này"
                      className={`text-left rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isFiltered
                          ? 'ring-2 ring-blue-600 border-blue-600 bg-blue-50/70 text-slate-900'
                          : cand.severity === 'critical'
                            ? 'bg-red-50 border-red-200 text-red-900 hover:border-red-300'
                            : cand.severity === 'warning'
                              ? 'bg-amber-50 border-amber-200 text-amber-900 hover:border-amber-300'
                              : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[11px] shrink-0">
                            {cand.trackId}
                          </span>
                          <span className="truncate font-medium">
                            {cand.postureLabel}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono tabular-nums opacity-75 mt-0.5">
                          Yaw {cand.yawDeg}° · Pitch {cand.pitchDeg}°
                          {cand.activeIssueSeconds > 0
                            ? ` · ${cand.activeIssueSeconds.toFixed(1)}s`
                            : ''}
                        </div>
                      </div>
                      {cand.violationCount > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-red-700 shrink-0">
                          {cand.violationCount} lỗi
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <ScanFace
                className={`w-4 h-4 shrink-0 ${
                  metrics.antiSpoof.status === 'suspect_photo' ||
                  metrics.antiSpoof.status === 'suspect_screen'
                    ? 'text-red-600'
                    : metrics.antiSpoof.status === 'live'
                      ? 'text-emerald-600'
                      : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span className="font-semibold text-slate-700 whitespace-nowrap">
                Chống giả mạo:
              </span>
              <span
                className={`font-semibold truncate ${
                  metrics.antiSpoof.status === 'suspect_photo' ||
                  metrics.antiSpoof.status === 'suspect_screen'
                    ? 'text-red-700'
                    : metrics.antiSpoof.status === 'live'
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
              >
                {metrics.antiSpoof.status === 'suspect_screen'
                  ? 'Nghi ngờ màn hình phụ'
                  : metrics.antiSpoof.status === 'suspect_photo'
                    ? 'Nghi ngờ ảnh tĩnh'
                    : metrics.antiSpoof.status === 'live'
                      ? 'Người thật (Live)'
                      : metrics.antiSpoof.status === 'calibrating'
                        ? 'Đang hiệu chuẩn...'
                        : 'Chờ khuôn mặt'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500">
              <span>Chớp mắt: {metrics.antiSpoof.blinkCount}</span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Cử động:{' '}
                {metrics.antiSpoof.microMotionLevel === 'frozen'
                  ? 'Đóng băng'
                  : metrics.antiSpoof.microMotionLevel === 'low'
                    ? 'Thấp'
                    : metrics.antiSpoof.microMotionLevel === 'normal'
                      ? 'Tự nhiên'
                      : '—'}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>Màn hình: {metrics.antiSpoof.screenRiskPct}%</span>
            </div>
          </div>
        )}

        {/* 4 Metric Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-xs text-slate-500">Thời gian thi</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatDurationMMSS(elapsedSec)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-xs text-slate-500">Tổng sự kiện</div>
            <div className="text-lg font-bold font-mono tabular-nums text-blue-700 mt-0.5">
              {totalViolations}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-xs text-slate-500">Cần chú ý</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-600 mt-0.5">
              {warningCount}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-xs text-slate-500">Nghiêm trọng</div>
            <div className="text-lg font-bold font-mono tabular-nums text-red-600 mt-0.5">
              {criticalCount}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Event Log (Newest 30 events + Interactive Severity Filter) */}
      <section
        className={`bg-white rounded-xl border border-slate-200 overflow-hidden ${
          mobileTab === 'log' ? 'block' : 'hidden lg:block'
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Nhật ký sự kiện</h2>
              <p className="text-xs text-slate-500">
                Tối đa 30 sự kiện mới nhất · Nhấp vào sự kiện có ảnh để phóng to
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-slate-600">
              {filteredEvents.length}/{recentEvents.length}
            </span>
          </div>

          {/* Interactive Severity Filter Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                {id: 'all', label: 'Tất cả'},
                {id: 'critical', label: 'Nghiêm trọng'},
                {id: 'warning', label: 'Cần chú ý'},
                {id: 'info', label: 'Xác thực'},
              ] as Array<{id: EventFilterType; label: string}>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEventFilter(opt.id)}
                className={`flex-1 min-h-[34px] px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  eventFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {effectiveTrackFilter && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              <span>
                Đang lọc riêng sự kiện của thí sinh{' '}
                <strong className="font-mono font-bold">
                  {effectiveTrackFilter}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedTrackFilter(null)}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Bỏ lọc
              </button>
            </div>
          )}
        </div>

        <div className="max-h-[280px] overflow-y-auto proctor-scroll divide-y divide-slate-100">
          {filteredEvents.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                {recentEvents.length === 0
                  ? 'Chưa có sự kiện nào được ghi nhận'
                  : effectiveTrackFilter
                    ? `Chưa có sự kiện nào của thí sinh ${effectiveTrackFilter}`
                    : 'Không có sự kiện nào thuộc mục lọc này'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {recentEvents.length === 0
                  ? 'Khi phiên giám sát hoạt động, mọi vi phạm hoặc ảnh xác thực thủ công sẽ xuất hiện tại đây theo thời gian thực.'
                  : effectiveTrackFilter
                    ? 'Nhấn "Bỏ lọc" hoặc chọn lại thẻ thí sinh để xem toàn bộ nhật ký phòng thi.'
                    : 'Hãy chuyển bộ lọc về "Tất cả" để xem toàn bộ nhật ký.'}
              </p>
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const linkedEvidence = ev.evidenceId
                ? evidenceById[ev.evidenceId]
                : undefined;
              const hasPhoto = Boolean(linkedEvidence);
              const severityText =
                ev.severity === 'critical'
                  ? 'Nghiêm trọng'
                  : ev.severity === 'warning'
                    ? 'Cần chú ý'
                    : 'Xác thực';
              const severityColor =
                ev.severity === 'critical'
                  ? 'text-red-700'
                  : ev.severity === 'warning'
                    ? 'text-amber-700'
                    : 'text-emerald-700';

              return (
                <div
                  key={ev.id}
                  onClick={() => hasPhoto && onInspectEventEvidence(ev)}
                  onKeyDown={(e) => {
                    if (hasPhoto && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onInspectEventEvidence(ev);
                    }
                  }}
                  role={hasPhoto ? 'button' : undefined}
                  tabIndex={hasPhoto ? 0 : undefined}
                  className={`px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
                    hasPhoto
                      ? 'hover:bg-slate-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600'
                      : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono tabular-nums text-slate-500">
                        {ev.timeStr}
                      </span>
                      {ev.trackId && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono font-bold text-slate-800">
                            {ev.trackId}
                          </span>
                        </>
                      )}
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className={`font-semibold ${severityColor}`}>
                        {severityText}
                      </span>
                      {ev.durationSec > 0 && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {ev.durationSec.toFixed(1)}s
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5 leading-snug">
                      {ev.label}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                      {ev.detail}
                    </p>
                  </div>

                  {hasPhoto && linkedEvidence && (
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <img
                        src={linkedEvidence.imageDataUrl}
                        alt={`Bằng chứng: ${ev.label}`}
                        className="w-14 h-11 rounded object-cover border border-slate-200 bg-slate-900"
                      />
                      <span className="text-[11px] font-medium text-blue-700 inline-flex items-center gap-1">
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        Xem ảnh
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* SECTION 3: Real Evidence Photo Gallery (2-Column Grid) */}
      <section
        className={`bg-white rounded-xl border border-slate-200 overflow-hidden ${
          mobileTab === 'evidence' ? 'block' : 'hidden lg:block'
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Thư viện ảnh bằng chứng
            </h2>
            <p className="text-xs text-slate-500">
              Ảnh chụp trực tiếp từ khung hình camera thật · Nhấp để phóng to
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-slate-600">
            {evidence.length} ảnh
          </span>
        </div>

        <div className="p-3.5 max-h-[300px] overflow-y-auto proctor-scroll">
          {evidence.length === 0 ? (
            <div className="py-6 text-center">
              <Camera
                className="w-6 h-6 text-slate-400 mx-auto mb-2"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-slate-700">
                Chưa có ảnh bằng chứng
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                Hệ thống tự động chụp ảnh thật khi phát hiện vi phạm hoặc khi bạn bấm "Chụp ảnh xác thực thủ công".
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {evidence.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onInspectEvidence(item)}
                  className="group text-left rounded-lg border border-slate-200 overflow-hidden bg-white hover:border-blue-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
                    <img
                      src={item.imageDataUrl}
                      alt={item.reason}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>
                  <div className="p-2">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-mono tabular-nums text-slate-500">
                        {item.timeStr}
                      </span>
                      <span
                        className={`font-semibold ${
                          item.severity === 'critical'
                            ? 'text-red-700'
                            : item.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {item.severity === 'critical'
                          ? 'Nghiêm trọng'
                          : item.severity === 'warning'
                            ? 'Cần chú ý'
                            : 'Xác thực'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                      {item.reason}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Local Privacy & Security Assurance Note */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-start gap-3">
        <Lock
          className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <p className="text-xs text-slate-600 leading-relaxed">
          <strong className="text-slate-900 font-semibold">
            Bảo mật xử lý cục bộ 100%:
          </strong>{' '}
          Toàn bộ luồng video từ camera thật được phân tích trực tiếp bằng AI MediaPipe WebGL/WASM ngay trên trình duyệt thiết bị của bạn, không truyền tải video lên máy chủ ngoài. Phần cứng camera tự động giải phóng ngay khi tắt hoặc rời trang.
        </p>
      </div>
    </div>
  );
}
