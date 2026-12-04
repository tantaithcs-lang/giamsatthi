import type {AntiSpoofTelemetry, DetectedFace, LivenessStatus} from '../types/proctoring';

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
}

interface LandmarkSample {
  ts: number;
  ear: number;
  mar: number;
  browRatio: number;
  centerX: number;
  centerY: number;
  faceMotionDelta: number;
}

const ANALYSIS_W = 128;
const ANALYSIS_H = 96;
const FACE_CROP_SIZE = 32;
const HISTORY_WINDOW_MS = 10_000;
const CALIBRATION_MS = 3_000;

function dist2D(a: LandmarkPoint, b: LandmarkPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Eye Aspect Ratio (EAR) from MediaPipe 478 Face Landmarks */
function computeEyeAspectRatio(lm: LandmarkPoint[]): number {
  // Left eye: outer 33, inner 133, upper 160/158, lower 144/153
  const lHoriz = dist2D(lm[33], lm[133]);
  const lVert = (dist2D(lm[160], lm[144]) + dist2D(lm[158], lm[153])) * 0.5;
  const leftEar = lHoriz > 1e-4 ? lVert / lHoriz : 0.25;

  // Right eye: outer 263, inner 362, upper 385/387, lower 380/373
  const rHoriz = dist2D(lm[263], lm[362]);
  const rVert = (dist2D(lm[385], lm[380]) + dist2D(lm[387], lm[373])) * 0.5;
  const rightEar = rHoriz > 1e-4 ? rVert / rHoriz : 0.25;

  return (leftEar + rightEar) * 0.5;
}

/** Mouth Aspect Ratio (MAR) for involuntary lip/jaw micro-movement */
function computeMouthAspectRatio(lm: LandmarkPoint[]): number {
  const horiz = dist2D(lm[78], lm[308]);
  const vert = dist2D(lm[13], lm[14]);
  return horiz > 1e-4 ? vert / horiz : 0;
}

/** Eyebrow-to-eye vertical ratio normalized by inter-ocular distance */
function computeBrowRatio(lm: LandmarkPoint[]): number {
  const eyeDist = Math.max(1e-4, dist2D(lm[33], lm[263]));
  const leftBrowLift = dist2D(lm[105], lm[159]) / eyeDist;
  const rightBrowLift = dist2D(lm[334], lm[386]) / eyeDist;
  return (leftBrowLift + rightBrowLift) * 0.5;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / values.length;
  let sq = 0;
  for (const v of values) {
    const d = v - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / values.length);
}

/**
 * Multi-Cue Local Anti-Spoofing (Presentation Attack Detection) Engine.
 * Runs 100% locally on real video pixels + MediaPipe 478 facial landmarks:
 *  1. Static photo / frozen replay: tracks blink count (EAR), involuntary non-rigid
 *     facial micro-expression variance (EAR, MAR, eyebrow ratio), and pixel-level
 *     inter-frame delta inside the face ROI.
 *  2. Secondary screen replay (phone/tablet/monitor held in front of camera):
 *     analyzes rectangular bezel edge projections surrounding the face, backlight
 *     contrast step, specular glass glare ratio, high-frequency Moire/grid energy,
 *     and abnormal screen blue-channel chromatic cast.
 */
export class AntiSpoofAnalyzer {
  private fullCanvas: HTMLCanvasElement | null = null;
  private cropCanvas: HTMLCanvasElement | null = null;
  private prevFaceLuma: Float32Array | null = null;

  private samples: LandmarkSample[] = [];
  private firstFaceSeenAt = 0;
  private lastBlinkAt = 0;
  private blinkCount = 0;
  private wasEyeClosed = false;
  private baselineEar = 0.27;

  // Exponentially smoothed scores [0..1] to suppress single-frame noise
  private smoothPhotoRisk = 0;
  private smoothScreenRisk = 0;
  private lastAnalyzeTs = 0;
  private cachedTelemetry: AntiSpoofTelemetry = this.createIdleTelemetry();

  public reset(): void {
    this.samples = [];
    this.prevFaceLuma = null;
    this.firstFaceSeenAt = 0;
    this.lastBlinkAt = 0;
    this.blinkCount = 0;
    this.wasEyeClosed = false;
    this.baselineEar = 0.27;
    this.smoothPhotoRisk = 0;
    this.smoothScreenRisk = 0;
    this.lastAnalyzeTs = 0;
    this.cachedTelemetry = this.createIdleTelemetry();
  }

  private createIdleTelemetry(): AntiSpoofTelemetry {
    return {
      status: 'standby',
      blinkCount: 0,
      photoRiskPct: 0,
      screenRiskPct: 0,
      microMotionLevel: 'unknown',
      reason: null,
    };
  }

  private ensureCanvases(): {
    fullCtx: CanvasRenderingContext2D | null;
    cropCtx: CanvasRenderingContext2D | null;
  } {
    if (typeof document === 'undefined') {
      return {fullCtx: null, cropCtx: null};
    }
    if (!this.fullCanvas) {
      this.fullCanvas = document.createElement('canvas');
      this.fullCanvas.width = ANALYSIS_W;
      this.fullCanvas.height = ANALYSIS_H;
    }
    if (!this.cropCanvas) {
      this.cropCanvas = document.createElement('canvas');
      this.cropCanvas.width = FACE_CROP_SIZE;
      this.cropCanvas.height = FACE_CROP_SIZE;
    }
    return {
      fullCtx: this.fullCanvas.getContext('2d', {willReadFrequently: true}),
      cropCtx: this.cropCanvas.getContext('2d', {willReadFrequently: true}),
    };
  }

  /**
   * Computes pixel-level motion inside the face crop (for static photo/frozen stream)
   * AND secondary-screen cues (bezel edges, backlight step, Moire high-freq energy, glare).
   */
  private analyzeFramePixels(
    source: HTMLVideoElement | HTMLImageElement,
    srcW: number,
    srcH: number,
    face: DetectedFace,
  ): {
    faceMotionDelta: number;
    screenCueScore: number;
    screenDetail: string | null;
  } {
    const {fullCtx, cropCtx} = this.ensureCanvases();
    if (!fullCtx || !cropCtx || srcW <= 0 || srcH <= 0) {
      return {faceMotionDelta: 5, screenCueScore: 0, screenDetail: null};
    }

    try {
      // 1. Face ROI crop motion delta (32x32 luma buffer)
      const sx = Math.max(0, Math.floor(face.x * srcW));
      const sy = Math.max(0, Math.floor(face.y * srcH));
      const sw = Math.max(8, Math.min(srcW - sx, Math.floor(face.width * srcW)));
      const sh = Math.max(8, Math.min(srcH - sy, Math.floor(face.height * srcH)));

      cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, FACE_CROP_SIZE, FACE_CROP_SIZE);
      const cropData = cropCtx.getImageData(0, 0, FACE_CROP_SIZE, FACE_CROP_SIZE).data;
      const totalCropPixels = FACE_CROP_SIZE * FACE_CROP_SIZE;
      const currLuma = new Float32Array(totalCropPixels);

      let glarePixels = 0;
      let blueRatioSum = 0;
      let skinLikePixels = 0;

      for (let i = 0; i < totalCropPixels; i++) {
        const idx = i * 4;
        const r = cropData[idx];
        const g = cropData[idx + 1];
        const b = cropData[idx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        currLuma[i] = luma;

        // Specular screen glass glare: very bright & near-achromatic highlight
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        if (luma > 242 && maxC - minC < 18) {
          glarePixels += 1;
        }

        const rgbSum = r + g + b;
        if (rgbSum > 90 && luma < 235) {
          blueRatioSum += b / rgbSum;
          skinLikePixels += 1;
        }
      }

      let faceMotionDelta = 4.0;
      if (this.prevFaceLuma && this.prevFaceLuma.length === totalCropPixels) {
        let diffSum = 0;
        for (let i = 0; i < totalCropPixels; i++) {
          diffSum += Math.abs(currLuma[i] - this.prevFaceLuma[i]);
        }
        faceMotionDelta = diffSum / totalCropPixels;
      }
      this.prevFaceLuma = currLuma;

      // High-frequency Moire / pixel-grid alternating energy inside inner face region
      let hfEnergySum = 0;
      let hfCount = 0;
      for (let y = 4; y < FACE_CROP_SIZE - 4; y++) {
        for (let x = 4; x < FACE_CROP_SIZE - 4; x++) {
          const c = currLuma[y * FACE_CROP_SIZE + x];
          const laplacian = Math.abs(
            4 * c -
              currLuma[(y - 1) * FACE_CROP_SIZE + x] -
              currLuma[(y + 1) * FACE_CROP_SIZE + x] -
              currLuma[y * FACE_CROP_SIZE + (x - 1)] -
              currLuma[y * FACE_CROP_SIZE + (x + 1)],
          );
          hfEnergySum += laplacian;
          hfCount += 1;
        }
      }
      const meanHfEnergy = hfCount > 0 ? hfEnergySum / hfCount : 0;

      // 2. Full-frame analysis (128x96) for rectangular screen bezel + backlight contrast step
      fullCtx.drawImage(source, 0, 0, ANALYSIS_W, ANALYSIS_H);
      const fullData = fullCtx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;
      const fullLuma = new Float32Array(ANALYSIS_W * ANALYSIS_H);
      for (let i = 0; i < ANALYSIS_W * ANALYSIS_H; i++) {
        const idx = i * 4;
        fullLuma[i] =
          0.299 * fullData[idx] +
          0.587 * fullData[idx + 1] +
          0.114 * fullData[idx + 2];
      }

      const fx1 = Math.max(2, Math.floor(face.x * ANALYSIS_W));
      const fy1 = Math.max(2, Math.floor(face.y * ANALYSIS_H));
      const fx2 = Math.min(ANALYSIS_W - 3, Math.ceil((face.x + face.width) * ANALYSIS_W));
      const fy2 = Math.min(ANALYSIS_H - 3, Math.ceil((face.y + face.height) * ANALYSIS_H));

      // Search a surrounding band around the face for sharp straight horizontal & vertical bezel edges
      const padX = Math.max(6, Math.round((fx2 - fx1) * 0.55));
      const padY = Math.max(6, Math.round((fy2 - fy1) * 0.55));
      const rx1 = Math.max(2, fx1 - padX);
      const ry1 = Math.max(2, fy1 - padY);
      const rx2 = Math.min(ANALYSIS_W - 3, fx2 + padX);
      const ry2 = Math.min(ANALYSIS_H - 3, fy2 + padY);

      const bandW = Math.max(1, rx2 - rx1);
      const bandH = Math.max(1, ry2 - ry1);

      let strongTopEdge = 0;
      let strongBottomEdge = 0;
      let strongLeftEdge = 0;
      let strongRightEdge = 0;

      // Horizontal lines above & below the face
      for (let y = ry1; y < fy1; y++) {
        let edgeHits = 0;
        for (let x = rx1; x <= rx2; x++) {
          const gy = Math.abs(
            fullLuma[(y + 1) * ANALYSIS_W + x] - fullLuma[(y - 1) * ANALYSIS_W + x],
          );
          if (gy > 34) edgeHits += 1;
        }
        strongTopEdge = Math.max(strongTopEdge, edgeHits / bandW);
      }

      for (let y = fy2; y <= ry2; y++) {
        let edgeHits = 0;
        for (let x = rx1; x <= rx2; x++) {
          const gy = Math.abs(
            fullLuma[(y + 1) * ANALYSIS_W + x] - fullLuma[(y - 1) * ANALYSIS_W + x],
          );
          if (gy > 34) edgeHits += 1;
        }
        strongBottomEdge = Math.max(strongBottomEdge, edgeHits / bandW);
      }

      // Vertical lines left & right of the face
      for (let x = rx1; x < fx1; x++) {
        let edgeHits = 0;
        for (let y = ry1; y <= ry2; y++) {
          const gx = Math.abs(
            fullLuma[y * ANALYSIS_W + (x + 1)] - fullLuma[y * ANALYSIS_W + (x - 1)],
          );
          if (gx > 34) edgeHits += 1;
        }
        strongLeftEdge = Math.max(strongLeftEdge, edgeHits / bandH);
      }

      for (let x = fx2; x <= rx2; x++) {
        let edgeHits = 0;
        for (let y = ry1; y <= ry2; y++) {
          const gx = Math.abs(
            fullLuma[y * ANALYSIS_W + (x + 1)] - fullLuma[y * ANALYSIS_W + (x - 1)],
          );
          if (gx > 34) edgeHits += 1;
        }
        strongRightEdge = Math.max(strongRightEdge, edgeHits / bandH);
      }

      const bezelSidesDetected =
        (strongTopEdge > 0.52 ? 1 : 0) +
        (strongBottomEdge > 0.52 ? 1 : 0) +
        (strongLeftEdge > 0.52 ? 1 : 0) +
        (strongRightEdge > 0.52 ? 1 : 0);

      // Compare brightness inside the face region vs outer frame margins (glowing phone screen effect)
      let innerSum = 0;
      let innerCount = 0;
      let outerSum = 0;
      let outerCount = 0;
      for (let y = 0; y < ANALYSIS_H; y += 2) {
        for (let x = 0; x < ANALYSIS_W; x += 2) {
          const val = fullLuma[y * ANALYSIS_W + x];
          if (x >= fx1 && x <= fx2 && y >= fy1 && y <= fy2) {
            innerSum += val;
            innerCount += 1;
          } else if (x < rx1 || x > rx2 || y < ry1 || y > ry2) {
            outerSum += val;
            outerCount += 1;
          }
        }
      }

      const innerMean = innerCount > 0 ? innerSum / innerCount : 120;
      const outerMean = outerCount > 0 ? outerSum / outerCount : innerMean;
      const backlightDelta = innerMean - outerMean;

      const glareRatio = glarePixels / totalCropPixels;
      const meanBlueRatio = skinLikePixels > 0 ? blueRatioSum / skinLikePixels : 0.31;

      // Multi-cue fusion for secondary screen replay (requires multiple independent cues!)
      let screenCueScore = 0;
      const activeReasons: string[] = [];

      // Rectangular bezel frame surrounding face (at least 3 strong straight borders)
      if (bezelSidesDetected >= 3) {
        screenCueScore += 0.45;
        activeReasons.push('khung viền chữ nhật quanh mặt');
      } else if (bezelSidesDetected === 2 && (strongLeftEdge > 0.58 && strongRightEdge > 0.58)) {
        screenCueScore += 0.25;
      }

      // Glowing backlight contrast step around a smaller screen held before camera
      if (backlightDelta > 48 && face.width < 0.58) {
        screenCueScore += 0.28;
        activeReasons.push('vùng phát sáng màn hình bất thường');
      }

      // High-frequency Moire / pixel matrix pattern on skin area
      if (meanHfEnergy > 24) {
        screenCueScore += 0.22;
        activeReasons.push('nhiễu sọc điểm ảnh Moiré');
      }

      // Specular glass glare on screen surface
      if (glareRatio > 0.045) {
        screenCueScore += 0.2;
        activeReasons.push('phản xạ chói mặt kính');
      }

      // Cool LCD/OLED blue cast on face region
      if (meanBlueRatio > 0.365 && innerMean > 105) {
        screenCueScore += 0.18;
        activeReasons.push('ám xanh ánh sáng màn hình');
      }

      return {
        faceMotionDelta,
        screenCueScore: Math.min(1, screenCueScore),
        screenDetail:
          activeReasons.length > 0 ? activeReasons.slice(0, 2).join(', ') : null,
      };
    } catch {
      return {faceMotionDelta: 5, screenCueScore: 0, screenDetail: null};
    }
  }

  /**
   * Processes one live frame for single-face anti-spoofing.
   * Throttled internally to ~8 Hz for zero UI lag on phones and laptops.
   */
  public analyze(
    now: number,
    source: HTMLVideoElement | HTMLImageElement,
    srcW: number,
    srcH: number,
    face: DetectedFace | null,
    landmarks: LandmarkPoint[] | null,
    faceCount: number,
  ): AntiSpoofTelemetry {
    if (faceCount !== 1 || !face || !landmarks || landmarks.length < 400) {
      if (faceCount === 0) {
        // Keep blink count lightly decaying only when face vanishes for > 2s
        if (this.samples.length > 0 && now - this.samples[this.samples.length - 1].ts > 2500) {
          this.reset();
        }
      }
      return {
        ...this.cachedTelemetry,
        status: faceCount === 0 ? 'standby' : this.cachedTelemetry.status,
      };
    }

    // Throttle pixel analysis to ~125ms (~8 Hz)
    if (now - this.lastAnalyzeTs < 125) {
      return this.cachedTelemetry;
    }
    this.lastAnalyzeTs = now;

    if (this.firstFaceSeenAt === 0) {
      this.firstFaceSeenAt = now;
      this.lastBlinkAt = now;
    }

    const ear = computeEyeAspectRatio(landmarks);
    const mar = computeMouthAspectRatio(landmarks);
    const browRatio = computeBrowRatio(landmarks);

    // Track adaptive open-eye baseline EAR and real blinks
    if (!this.wasEyeClosed && ear > 0.16 && ear < 0.42) {
      this.baselineEar = this.baselineEar * 0.94 + ear * 0.06;
    }
    const blinkThreshold = Math.max(0.12, this.baselineEar * 0.74);
    const isEyeClosed = ear < blinkThreshold;
    if (this.wasEyeClosed && !isEyeClosed) {
      // Completed a natural blink cycle!
      this.blinkCount += 1;
      this.lastBlinkAt = now;
    }
    this.wasEyeClosed = isEyeClosed;

    const pixelRes = this.analyzeFramePixels(source, srcW, srcH, face);

    this.samples.push({
      ts: now,
      ear,
      mar,
      browRatio,
      centerX: face.x + face.width * 0.5,
      centerY: face.y + face.height * 0.5,
      faceMotionDelta: pixelRes.faceMotionDelta,
    });

    // Keep sliding 10-second window
    while (this.samples.length > 0 && now - this.samples[0].ts > HISTORY_WINDOW_MS) {
      this.samples.shift();
    }

    const elapsedPresenceMs = now - this.firstFaceSeenAt;
    if (elapsedPresenceMs < CALIBRATION_MS || this.samples.length < 14) {
      this.cachedTelemetry = {
        status: 'calibrating',
        blinkCount: this.blinkCount,
        photoRiskPct: 0,
        screenRiskPct: Math.round(this.smoothScreenRisk * 100),
        microMotionLevel: 'unknown',
        reason: 'Đang hiệu chuẩn đặc trưng người thật...',
      };
      return this.cachedTelemetry;
    }

    // Compute real micro-expression & pixel motion statistics across the sliding window
    const earStd = stdDev(this.samples.map((s) => s.ear));
    const marStd = stdDev(this.samples.map((s) => s.mar));
    const browStd = stdDev(this.samples.map((s) => s.browRatio));
    const posStd =
      stdDev(this.samples.map((s) => s.centerX)) +
      stdDev(this.samples.map((s) => s.centerY));

    let avgPixelDelta = 0;
    for (const s of this.samples) avgPixelDelta += s.faceMotionDelta;
    avgPixelDelta /= this.samples.length;

    const timeSinceBlinkSec = (now - this.lastBlinkAt) / 1000;

    // 1. Static Photo / Frozen Frame Detection Score
    // Real humans show subtle eyelid/mouth/pixel micro-motion even when seated calmly.
    // A static photo (still or slightly hand-held) exhibits dead-flat internal landmarks + no blink.
    const internalExpressionFrozen =
      earStd < 0.0045 && marStd < 0.0055 && browStd < 0.0045;
    const pixelsNearlyFrozen = avgPixelDelta < 2.1;
    const rigidPhotoMoving = posStd > 0.012 && internalExpressionFrozen && timeSinceBlinkSec > 8;

    let rawPhotoRisk = 0;
    if (pixelsNearlyFrozen && internalExpressionFrozen) {
      rawPhotoRisk = timeSinceBlinkSec > 6 ? 0.92 : 0.72;
    } else if (rigidPhotoMoving) {
      // Hand-held printed photo moves globally, yet internal eye/mouth geometry stays completely frozen
      rawPhotoRisk = 0.85;
    } else if (pixelsNearlyFrozen && timeSinceBlinkSec > 9) {
      rawPhotoRisk = 0.78;
    } else if (internalExpressionFrozen && timeSinceBlinkSec > 12) {
      rawPhotoRisk = 0.65;
    } else {
      rawPhotoRisk = Math.max(0, 0.25 - earStd * 18 - avgPixelDelta * 0.04);
    }

    // Smooth both scores to prevent sudden false spikes
    this.smoothPhotoRisk = this.smoothPhotoRisk * 0.82 + rawPhotoRisk * 0.18;
    this.smoothScreenRisk =
      this.smoothScreenRisk * 0.8 + pixelRes.screenCueScore * 0.2;

    // If the user just blinked naturally, strongly reward liveness & drop static photo risk
    if (timeSinceBlinkSec < 2.5) {
      this.smoothPhotoRisk *= 0.45;
    }

    const photoRiskPct = Math.round(Math.min(100, this.smoothPhotoRisk * 100));
    const screenRiskPct = Math.round(Math.min(100, this.smoothScreenRisk * 100));

    let status: LivenessStatus = 'live';
    let reason: string | null = null;

    if (this.smoothScreenRisk >= 0.68) {
      status = 'suspect_screen';
      reason = pixelRes.screenDetail
        ? `Phát hiện dấu hiệu màn hình phụ (${pixelRes.screenDetail}).`
        : 'Phát hiện khung viền và ánh sáng đặc trưng của màn hình phụ đặt trước camera.';
    } else if (this.smoothPhotoRisk >= 0.7 && elapsedPresenceMs >= 7000) {
      status = 'suspect_photo';
      reason = rigidPhotoMoving
        ? 'Khuôn mặt di chuyển cứng như ảnh in, không có cử động mắt/miệng tự nhiên.'
        : 'Khung hình khuôn mặt đóng băng, không có cử động vi mô và không chớp mắt.';
    }

    const microMotionLevel: AntiSpoofTelemetry['microMotionLevel'] =
      pixelsNearlyFrozen || internalExpressionFrozen
        ? 'frozen'
        : avgPixelDelta < 3.4
          ? 'low'
          : 'normal';

    this.cachedTelemetry = {
      status,
      blinkCount: this.blinkCount,
      photoRiskPct,
      screenRiskPct,
      microMotionLevel,
      reason,
    };

    return this.cachedTelemetry;
  }
}
