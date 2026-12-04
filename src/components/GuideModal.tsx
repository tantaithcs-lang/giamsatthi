import {useEffect} from 'react';
import {BookOpen, Camera, Lock, ShieldAlert, X} from 'lucide-react';

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function GuideModal({isOpen, onClose}: GuideModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#042544] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-blue-300 shrink-0" aria-hidden="true" />
            <h2 id="guide-modal-title" className="text-base font-bold">
              Hướng dẫn sử dụng Giám Sát Thi Cử AI
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn sử dụng"
            className="w-10 h-10 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-slate-700 max-h-[72vh] overflow-y-auto proctor-scroll">
          <div className="space-y-1.5">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              1. Kết nối Camera thật (PC / Điện thoại / Camera IP)
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm leading-relaxed">
              <li>
                <strong>Trên Máy tính (PC / Laptop):</strong> Bấm <em>Cấp quyền &amp; Bật Camera thật</em>. Bạn có thể chọn nhanh giữa Webcam laptop hoặc Camera USB rời và bấm <em>Làm mới thiết bị</em> khi vừa cắm thêm camera.
              </li>
              <li>
                <strong>Trên Điện thoại / Máy tính bảng:</strong> Tự động ưu tiên Camera Trước (có lật gương tự nhiên). Dùng thanh <em>Camera Trước | Camera Sau</em> hoặc nút <em>Đổi camera</em> để chuyển ống kính an toàn.
              </li>
              <li>
                <strong>Camera IP Gia Đình:</strong> Chuyển sang tab <em>Camera IP Gia Đình</em> để nhập đường dẫn HTTP MJPEG hoặc HLS (<code className="font-mono">.m3u8</code>). Trình duyệt không phát trực tiếp <code className="font-mono">rtsp://</code>.
              </li>
            </ul>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-slate-100">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              2. Các tiêu chí AI giám sát khi bấm "Bắt đầu giám sát"
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm leading-relaxed">
              <li>
                <strong>Nghiêm trọng:</strong> Xuất hiện từ 2 khuôn mặt trở lên trong khung hình (≥ 2 giây), không phát hiện khuôn mặt / rời vị trí (≥ 2 giây), chuyển tab / thu nhỏ trình duyệt, hoặc phát hiện dấu hiệu <strong>giả mạo (Spoofing)</strong> như ảnh tĩnh/khung hình đóng băng hay màn hình phụ đặt trước camera.
              </li>
              <li>
                <strong>Chống giả mạo cục bộ (Anti-Spoofing):</strong> AI tự động phân tích nhịp chớp mắt tự nhiên, cử động vi mô khuôn mặt, khung viền chữ nhật quanh mặt, độ phản xạ chói mặt kính và nhiễu điểm ảnh Moiré để nhận diện ảnh in hoặc màn hình điện thoại/máy tính bảng đặt trước camera.
              </li>
              <li>
                <strong>Cần chú ý:</strong> Che khuất mặt / phòng quá tối (≥ 2 giây), quay đầu sang trái, quay đầu sang phải hoặc cúi đầu nhìn xuống liên tục ≥ 2 giây.
              </li>
              <li>
                <strong>Chế độ Phòng thi (Tối đa 30 thí sinh):</strong> Khi đặt camera quan sát cả phòng thi, hãy chuyển sang tab <em>Phòng thi (Tối đa 30 thí sinh)</em>. AI sẽ tự động gắn mã độc lập (<code className="font-mono">TS-01, TS-02...</code>) và theo dõi đồng thời từng thí sinh: quay đầu trái/phải, cúi sâu bất thường, nghi ngờ nói chuyện, quay sang trao đổi với thí sinh kế bên (kẻ nối đỏ hai khuôn mặt) và tự động khoanh vùng đúng thí sinh vi phạm trên ảnh bằng chứng. Khuyến nghị dùng camera HD/Full HD (≥ 720p/1080p) để bắt rõ cả thí sinh hàng ghế sau.
              </li>
              <li>
                <strong>Tùy chỉnh độ nhạy &amp; Khóa toàn màn hình:</strong> Trước khi thi, bạn có thể nhập thông tin thí sinh/phòng thi, chọn mức độ nhạy AI (<em>Nghiêm ngặt</em> / <em>Tiêu chuẩn</em> / <em>Linh hoạt</em>) và bật tùy chọn khóa toàn màn hình. Trong lúc đang thi, cấu hình phiên và nguồn camera sẽ tự động khóa để bảo toàn tính khách quan.
              </li>
              <li>
                <strong>Chống lặp cảnh báo:</strong> Mỗi loại vi phạm có khoảng nghỉ tự động (6–10 giây tùy mức độ nhạy), phát âm thanh bíp qua Web Audio API và tự động chụp khung hình thật lưu vào Thư viện bằng chứng.
              </li>
            </ul>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-slate-100">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              3. Quyền riêng tư &amp; Xuất báo cáo
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed">
              Mô hình AI nhận diện khuôn mặt MediaPipe chạy cục bộ 100% trên trình duyệt bằng WebGL/WASM, tuyệt đối không gửi video lên máy chủ. Khi hoàn thành bài thi, bấm <strong>Kết thúc &amp; Xem báo cáo</strong> để tải tệp tổng kết định dạng JSON, HTML hoặc bấm <strong>In / Lưu PDF</strong>.
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-lg bg-[#042544] hover:bg-[#0a345c] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
}
