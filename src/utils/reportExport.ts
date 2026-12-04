import type {SessionSummary, SeverityLevel} from '../types/proctoring';

export function formatDurationMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimeHHMMSS(timestamp: number): string {
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatDateTimeVN(timestamp: number): string {
  const d = new Date(timestamp);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function severityLabelVN(severity: SeverityLevel): string {
  switch (severity) {
    case 'critical':
      return 'Nghiêm trọng';
    case 'warning':
      return 'Cần chú ý';
    case 'info':
      return 'Xác thực';
    default:
      return 'Bình thường';
  }
}

export function buildReportHtmlDocument(summary: SessionSummary): string {
  const isRoomMode = summary.proctorMode === 'room';
  const modeLabel = isRoomMode
    ? `Phòng thi nhiều thí sinh (tối đa ${summary.peakFaceCount || 0} khuôn mặt đồng thời)`
    : 'Cá nhân (1 thí sinh)';
  const candidateName =
    summary.candidate.fullName.trim() ||
    (isRoomMode ? 'Giám sát phòng thi tập trung' : 'Chưa khai báo');
  const candidateId = summary.candidate.candidateId.trim() || '—';
  const examTitle = summary.candidate.examTitle.trim() || 'Phiên giám sát thi trực tuyến';

  const verdictText =
    summary.totalViolations === 0
      ? 'Đạt chuẩn nghiêm túc (Không ghi nhận vi phạm)'
      : summary.criticalCount > 0
        ? `Cảnh báo rủi ro cao (${summary.criticalCount} vi phạm Nghiêm trọng)`
        : `Cần giám thị rà soát (${summary.warningCount} lưu ý Cần chú ý)`;

  const eventRows = summary.events
    .map(
      (ev) => `
      <tr>
        <td style="font-family:monospace;white-space:nowrap;">${escapeHtml(ev.timeStr)}</td>
        <td>${
          ev.trackId
            ? `<span style="display:inline-block;background:#0F172A;color:#FFF;font-family:monospace;font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px;margin-right:6px;">${escapeHtml(ev.trackId)}</span>`
            : ''
        }<strong>${escapeHtml(ev.label)}</strong><br/><span style="color:#475569;font-size:12px;">${escapeHtml(ev.detail)}</span></td>
        <td style="white-space:nowrap;font-weight:600;color:${
          ev.severity === 'critical'
            ? '#DC2626'
            : ev.severity === 'warning'
              ? '#D97706'
              : '#059669'
        };">${escapeHtml(severityLabelVN(ev.severity))}</td>
        <td style="font-family:monospace;text-align:right;">${ev.durationSec > 0 ? `${ev.durationSec.toFixed(1)}s` : '—'}</td>
      </tr>`,
    )
    .join('');

  const evidenceCards = summary.evidence
    .map((item) => {
      const safeSrc = item.imageDataUrl.startsWith('data:image/')
        ? escapeHtml(item.imageDataUrl)
        : '';
      return `
      <div style="border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;background:#FFF;break-inside:avoid;">
        <img src="${safeSrc}" alt="${escapeHtml(item.reason)}" style="width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:#0F172A;" />
        <div style="padding:10px 12px;">
          <div style="font-size:12px;color:#64748B;font-family:monospace;">${escapeHtml(item.timeStr)} · ${escapeHtml(severityLabelVN(item.severity))}</div>
          <div style="font-size:13px;font-weight:600;color:#0F172A;margin-top:4px;">${escapeHtml(item.reason)}</div>
        </div>
      </div>`;
    })
    .join('');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Báo Cáo Phiên Giám Sát Thi Cử AI - ${escapeHtml(summary.sessionId)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#F1F5F9; color:#0F172A; margin:0; padding:24px; }
    .container { max-width:960px; margin:0 auto; background:#FFF; border:1px solid #E2E8F0; border-radius:12px; overflow:hidden; }
    .header { background:#042544; color:#FFF; padding:24px 28px; }
    .header h1 { margin:0; font-size:21px; }
    .header p { margin:6px 0 0; font-size:13px; color:#CBD5E1; }
    .section { padding:22px 28px; border-bottom:1px solid #E2E8F0; }
    .section:last-child { border-bottom:none; }
    .meta-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-bottom:16px; }
    .meta-item { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:10px 12px; font-size:13px; }
    .meta-item span { display:block; font-size:11px; color:#64748B; margin-bottom:2px; }
    .grid { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; }
    .stat { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:14px; }
    .stat-label { font-size:12px; color:#64748B; }
    .stat-val { font-size:24px; font-weight:700; margin-top:4px; font-variant-numeric:tabular-nums; }
    table { width:100%; border-collapse:collapse; font-size:13px; margin-top:12px; }
    th, td { text-align:left; padding:10px 12px; border-bottom:1px solid #E2E8F0; }
    th { background:#F8FAFC; color:#475569; font-weight:600; }
    .gallery { display:grid; grid-template-columns:repeat(2,1fr); gap:14px; margin-top:12px; }
    @media print { body { background:#FFF; padding:0; } .container { border:none; border-radius:0; } }
    @media (max-width:640px) { .grid, .meta-grid { grid-template-columns:repeat(2,1fr); } .gallery { grid-template-columns:1fr; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Báo Cáo Tổng Kết Phiên Giám Sát Thi Cử AI</h1>
      <p>Mã phiên: ${escapeHtml(summary.sessionId)} · Bắt đầu: ${escapeHtml(formatDateTimeVN(summary.startedAt))} · Kết thúc: ${escapeHtml(formatDateTimeVN(summary.endedAt))}</p>
    </div>
    <div class="section">
      <div class="meta-grid">
        <div class="meta-item"><span>${isRoomMode ? 'Giám thị / Phòng thi' : 'Thí sinh'}</span><strong>${escapeHtml(candidateName)}</strong></div>
        <div class="meta-item"><span>${isRoomMode ? 'Mã phòng thi' : 'Số báo danh / MSSV'}</span><strong>${escapeHtml(candidateId)}</strong></div>
        <div class="meta-item"><span>Môn thi / Ca thi</span><strong>${escapeHtml(examTitle)}</strong></div>
      </div>
      <p style="margin:0 0 14px;font-size:13px;color:#334155;">
        <strong>Đánh giá tổng quan:</strong> ${escapeHtml(verdictText)} ·
        <strong>Chế độ:</strong> ${escapeHtml(modeLabel)} ·
        <strong>Ngưỡng AI:</strong> ${escapeHtml(summary.sensitivityLabel)} ·
        <strong>Nguồn camera:</strong> ${escapeHtml(summary.cameraSourceLabel)} (${escapeHtml(summary.resolution)})
      </p>
      <div class="grid">
        <div class="stat"><div class="stat-label">Thời gian thi</div><div class="stat-val">${escapeHtml(formatDurationMMSS(summary.elapsedSec))}</div></div>
        <div class="stat"><div class="stat-label">Tổng vi phạm</div><div class="stat-val" style="color:#2563EB;">${summary.totalViolations}</div></div>
        <div class="stat"><div class="stat-label">Cần chú ý</div><div class="stat-val" style="color:#D97706;">${summary.warningCount}</div></div>
        <div class="stat"><div class="stat-label">Nghiêm trọng</div><div class="stat-val" style="color:#DC2626;">${summary.criticalCount}</div></div>
      </div>
    </div>
    <div class="section">
      <h2 style="margin:0 0 12px;font-size:16px;">Nhật ký sự kiện (${summary.events.length})</h2>
      ${
        summary.events.length === 0
          ? '<p style="color:#059669;font-size:14px;margin-top:10px;">Không ghi nhận sự kiện vi phạm nào trong suốt phiên thi.</p>'
          : `<table><thead><tr><th>Thời gian</th><th>Sự kiện</th><th>Mức độ</th><th style="text-align:right;">Thời lượng</th></tr></thead><tbody>${eventRows}</tbody></table>`
      }
    </div>
    <div class="section">
      <h2 style="margin:0 0 12px;font-size:16px;">Thư viện ảnh bằng chứng thật (${summary.evidence.length})</h2>
      ${
        summary.evidence.length === 0
          ? '<p style="color:#64748B;font-size:14px;margin-top:10px;">Chưa có ảnh bằng chứng nào được chụp.</p>'
          : `<div class="gallery">${evidenceCards}</div>`
      }
    </div>
  </div>
</body>
</html>`;
}

export function downloadSessionReportJSON(summary: SessionSummary): void {
  const payload = {
    tenUngDung: 'Giám Sát Thi Cử AI',
    maPhienThi: summary.sessionId,
    thongTinThiSinh: {
      hoVaTen: summary.candidate.fullName || 'Chưa khai báo',
      soBaoDanh: summary.candidate.candidateId || '',
      monThiCaThi: summary.candidate.examTitle || '',
    },
    cheDoGiamSat:
      summary.proctorMode === 'room'
        ? 'Phòng thi nhiều thí sinh (tối đa 30 khuôn mặt)'
        : 'Cá nhân (1 thí sinh)',
    soKhuonMatToiDaDongThoi: summary.peakFaceCount,
    nguongDoNhayAI: summary.sensitivityLabel,
    thoiGianBatDau: formatDateTimeVN(summary.startedAt),
    thoiGianKetThuc: formatDateTimeVN(summary.endedAt),
    thoiLuongThiGiay: summary.elapsedSec,
    thoiLuongHienThi: formatDurationMMSS(summary.elapsedSec),
    nguonCamera: {
      loai: summary.cameraSourceType === 'device' ? 'Camera Thiết Bị (WebRTC)' : 'Camera IP Mạng',
      tenThietBi: summary.cameraSourceLabel,
      nenTang: summary.devicePlatform === 'mobile' ? 'Điện thoại / Máy tính bảng' : 'Máy tính (Desktop / Laptop)',
      doPhanGiai: summary.resolution,
    },
    thongKe: {
      tongViPham: summary.totalViolations,
      soLanCanChuY: summary.warningCount,
      soLanNghiemTrong: summary.criticalCount,
      soAnhXacThucThuCong: summary.manualCaptureCount,
      tongAnhBangChung: summary.evidence.length,
    },
    nhatKySuKien: summary.events.map((ev) => ({
      id: ev.id,
      thoiDiem: ev.timeStr,
      maThiSinhTheoDoi: ev.trackId || null,
      loaiSuKien: ev.type,
      tenSuKien: ev.label,
      moTa: ev.detail,
      mucDo: severityLabelVN(ev.severity),
      thoiLuongGiay: ev.durationSec,
      maAnhBangChung: ev.evidenceId || null,
    })),
    anhBangChung: summary.evidence.map((img) => ({
      id: img.id,
      thoiDiem: img.timeStr,
      lyDo: img.reason,
      mucDo: severityLabelVN(img.severity),
      duLieuAnhBase64: img.imageDataUrl,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerFileDownload(blob, `bao-cao-giam-sat-${summary.sessionId}.json`);
}

export function downloadSessionReportHTML(summary: SessionSummary): void {
  const html = buildReportHtmlDocument(summary);
  const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
  triggerFileDownload(blob, `bao-cao-giam-sat-${summary.sessionId}.html`);
}

/** Opens native browser Print / Save-as-PDF dialog using an isolated hidden iframe (no window.open popup!) */
export function printSessionReportPDF(summary: SessionSummary): void {
  const html = buildReportHtmlDocument(summary);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
    }
  }, 300);
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
