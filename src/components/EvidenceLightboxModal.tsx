import {useEffect} from 'react';
import {Download, X} from 'lucide-react';
import {formatDateTimeVN} from '../utils/reportExport';
import type {EvidenceItem} from '../types/proctoring';

interface EvidenceLightboxModalProps {
  item: EvidenceItem | null;
  onClose: () => void;
}

export function EvidenceLightboxModal({
  item,
  onClose,
}: EvidenceLightboxModalProps) {
  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const handleDownloadPhoto = () => {
    const link = document.createElement('a');
    link.href = item.imageDataUrl;
    link.download = `bang-chung-${item.timeStr.replace(/:/g, '-')}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const severityLabel =
    item.severity === 'critical'
      ? 'Nghiêm trọng'
      : item.severity === 'warning'
        ? 'Cần chú ý'
        : 'Ảnh xác thực thủ công';

  const severityColor =
    item.severity === 'critical'
      ? 'text-red-700'
      : item.severity === 'warning'
        ? 'text-amber-700'
        : 'text-emerald-700';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-lightbox-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="evidence-lightbox-title"
              className="text-base font-bold text-slate-900 truncate"
            >
              {item.reason}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
              <span className="font-mono tabular-nums">
                {formatDateTimeVN(item.timestamp)}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${severityColor}`}>
                {severityLabel}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ xem ảnh bằng chứng"
            className="w-10 h-10 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-slate-950 flex items-center justify-center">
          <img
            src={item.imageDataUrl}
            alt={item.reason}
            className="w-full max-h-[65vh] object-contain"
          />
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-slate-700 flex-1 min-w-[200px]">
            {item.detail}
          </p>
          <button
            type="button"
            onClick={handleDownloadPhoto}
            className="min-h-[44px] px-4 rounded-lg bg-[#042544] hover:bg-[#0a345c] text-white text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Tải ảnh JPEG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
