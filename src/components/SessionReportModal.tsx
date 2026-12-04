import {useEffect} from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FileJson,
  Printer,
  RotateCcw,
  ShieldAlert,
  UserRound,
  X,
} from 'lucide-react';
import {
  downloadSessionReportHTML,
  downloadSessionReportJSON,
  formatDateTimeVN,
  formatDurationMMSS,
  printSessionReportPDF,
} from '../utils/reportExport';
import type {EvidenceItem, SessionSummary} from '../types/proctoring';

interface SessionReportModalProps {
  summary: SessionSummary | null;
  onClose: () => void;
  onStartNewSession: () => void;
  onInspectEvidence: (item: EvidenceItem) => void;
}

export function SessionReportModal({
  summary,
  onClose,
  onStartNewSession,
  onInspectEvidence,
}: SessionReportModalProps) {
  useEffect(() => {
    if (!summary) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, summary]);

  if (!summary) return null;

  const isCleanSession = summary.totalViolations === 0;
  const hasCandidateInfo = Boolean(
    summary.candidate.fullName.trim() ||
      summary.candidate.candidateId.trim() ||
      summary.candidate.examTitle.trim(),
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#042544] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <h2 id="report-modal-title" className="text-lg font-bold leading-tight">
              Báo cáo tổng kết phiên giám sát thi cử
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 font-mono tabular-nums">
              Mã phiên: {summary.sessionId} · {formatDateTimeVN(summary.startedAt)} —{' '}
              {formatDateTimeVN(summary.endedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng báo cáo phiên thi"
            className="w-10 h-10 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Report Body */}
        <div className="p-5 space-y-5 max-h-[72vh] overflow-y-auto proctor-scroll">
          {/* Verdict Banner */}
          <div
            className={`rounded-lg border px-4 py-3 flex items-start gap-3 ${
              isCleanSession
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : summary.criticalCount > 0
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {isCleanSession ? (
              <CheckCircle2
                className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : (
              <ShieldAlert
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  summary.criticalCount > 0 ? 'text-red-600' : 'text-amber-600'
                }`}
                aria-hidden="true"
              />
            )}
            <div className="text-xs sm:text-sm">
              <p className="font-bold">
                {isCleanSession
                  ? 'Phiên thi nghiêm túc — Không ghi nhận vi phạm'
                  : summary.criticalCount > 0
                    ? `Ghi nhận ${summary.criticalCount} cảnh báo mức Nghiêm trọng cần rà soát`
                    : `Ghi nhận ${summary.warningCount} lưu ý mức Cần chú ý trong phiên thi`}
              </p>
              <p className="mt-0.5 opacity-90">
                Nguồn camera đã dùng: <strong>{summary.cameraSourceLabel}</strong> (
                {summary.cameraSourceType === 'device'
                  ? 'Camera Thiết Bị WebRTC'
                  : 'Camera IP'}
                ) · Độ phân giải <span className="font-mono">{summary.resolution}</span> ·{' '}
                {summary.proctorMode === 'room'
                  ? `Phòng thi nhiều thí sinh (tối đa ${summary.peakFaceCount} khuôn mặt đồng thời)`
                  : 'Cá nhân (1 thí sinh)'}{' '}
                · Ngưỡng AI: <strong>{summary.sensitivityLabel}</strong>
              </p>
            </div>
          </div>

          {/* Candidate Profile Info (if provided) */}
          {hasCandidateInfo && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm text-slate-700">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <UserRound className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                {summary.candidate.fullName.trim() || 'Thí sinh chưa khai báo tên'}
              </span>
              {summary.candidate.candidateId.trim() && (
                <span>
                  SBD / MSSV:{' '}
                  <strong className="font-mono text-slate-900">
                    {summary.candidate.candidateId.trim()}
                  </strong>
                </span>
              )}
              {summary.candidate.examTitle.trim() && (
                <span>
                  Môn thi:{' '}
                  <strong className="text-slate-900">
                    {summary.candidate.examTitle.trim()}
                  </strong>
                </span>
              )}
            </div>
          )}

          {/* 4 Summary Stat Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="text-xs text-slate-500">Thời gian thi</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatDurationMMSS(summary.elapsedSec)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="text-xs text-slate-500">Tổng vi phạm</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                {summary.totalViolations}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="text-xs text-slate-500">Cần chú ý</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
                {summary.warningCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="text-xs text-slate-500">Nghiêm trọng</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
                {summary.criticalCount}
              </div>
            </div>
          </div>

          {/* Events Table Preview */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2">
              Danh sách sự kiện trong phiên ({summary.events.length})
            </h3>
            {summary.events.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 px-4 rounded-lg border border-slate-200 bg-slate-50">
                Không có sự kiện nào được ghi nhận trong phiên giám sát này.
              </p>
            ) : (
              <div className="rounded-lg border border-slate-200 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        Thời gian
                      </th>
                      <th className="py-2.5 px-3 font-semibold">Sự kiện</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        Mức độ
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                        Thời lượng
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.events.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {ev.timeStr}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">
                            {ev.label}
                          </div>
                          <div className="text-xs text-slate-500">{ev.detail}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                          <span
                            className={
                              ev.severity === 'critical'
                                ? 'text-red-700'
                                : ev.severity === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }
                          >
                            {ev.severity === 'critical'
                              ? 'Nghiêm trọng'
                              : ev.severity === 'warning'
                                ? 'Cần chú ý'
                                : 'Xác thực'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                          {ev.durationSec > 0 ? `${ev.durationSec.toFixed(1)}s` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Evidence Thumbnails Preview */}
          {summary.evidence.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-2">
                Ảnh bằng chứng thật đã lưu ({summary.evidence.length})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {summary.evidence.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => onInspectEvidence(img)}
                    className="text-left rounded-lg border border-slate-200 overflow-hidden hover:border-blue-500 transition-colors cursor-pointer"
                  >
                    <img
                      src={img.imageDataUrl}
                      alt={img.reason}
                      className="w-full aspect-[4/3] object-cover bg-slate-900"
                    />
                    <div className="p-2">
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {img.timeStr}
                      </div>
                      <div className="text-xs font-semibold text-slate-800 truncate">
                        {img.reason}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions: Download JSON/HTML + Start New Session */}
        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadSessionReportJSON(summary)}
              className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs sm:text-sm font-semibold text-slate-800 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <span>Tải báo cáo (JSON)</span>
            </button>
            <button
              type="button"
              onClick={() => downloadSessionReportHTML(summary)}
              className="min-h-[44px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Tải báo cáo (HTML)
              </span>
            </button>
            <button
              type="button"
              onClick={() => printSessionReportPDF(summary)}
              className="min-h-[44px] px-3.5 rounded-lg bg-[#042544] hover:bg-[#0a345c] text-white text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>In / Lưu PDF</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onStartNewSession}
            className="min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Bắt đầu phiên giám sát mới</span>
          </button>
        </div>
      </div>
    </div>
  );
}
