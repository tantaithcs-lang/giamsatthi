import type {
  DetectedFace,
  LightingLevel,
  NeighborPairLink,
  PostureStatus,
  SensitivityPreset,
  SnapshotHighlightBox,
  TrackedCandidateState,
  ViolationType,
} from '../types/proctoring';

export interface MultiFaceViolationEvent {
  type: ViolationType;
  label: string;
  detail: string;
  severity: 'warning' | 'critical';
  durationSec: number;
  trackId: string;
  highlightBoxes: SnapshotHighlightBox[];
}

interface InternalFaceTrack {
  seatNumber: number;
  trackId: string;
  firstSeenAt: number;
  lastSeenAt: number;
  // Smoothed normalized bbox & pose
  x: number;
  y: number;
  width: number;
  height: number;
  yawDeg: number;
  pitchDeg: number;
  // Rolling mouth aspect ratio samples for talking/whispering detection
  marSamples: Array<{ts: number; mar: number}>;
  // Independent per-candidate continuous violation hold timer
  activeCondition: {
    type: ViolationType | null;
    startedAt: number;
    lastFiredAt: number;
  };
  // Independent missing-seat timer (if stable candidate disappears mid-exam)
  missingStartedAt: number | null;
  missingFiredAt: number;
  violationCount: number;
  // Latest rendered UI state
  posture: PostureStatus;
  postureLabel: string;
  severity: 'normal' | 'warning' | 'critical';
  activeIssueLabel: string | null;
  activeIssueSeconds: number;
  isTalking: boolean;
  neighborTrackId: string | null;
}

export interface MultiFaceUpdateResult {
  candidates: TrackedCandidateState[];
  neighborLinks: NeighborPairLink[];
  triggeredViolations: MultiFaceViolationEvent[];
  overallStatus: 'normal' | 'warning' | 'critical';
  flaggedCount: number;
  primaryIssueLabel: string | null;
  primaryIssueSeconds: number;
}

function computeIoU(
  a: {x: number; y: number; width: number; height: number},
  b: {x: number; y: number; width: number; height: number},
): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;
  const unionArea = a.width * a.height + b.width * b.height - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

function formatSeatId(seatNumber: number): string {
  return `TS-${String(seatNumber).padStart(2, '0')}`;
}

function computeMarActivity(samples: Array<{ts: number; mar: number}>): {
  isTalking: boolean;
  marStd: number;
  avgMar: number;
} {
  if (samples.length < 14) {
    return {isTalking: false, marStd: 0, avgMar: 0};
  }
  let sum = 0;
  let openFrames = 0;
  for (const s of samples) {
    sum += s.mar;
    if (s.mar > 0.14) openFrames += 1;
  }
  const avg = sum / samples.length;
  let sq = 0;
  for (const s of samples) {
    const d = s.mar - avg;
    sq += d * d;
  }
  const std = Math.sqrt(sq / samples.length);
  const openRatio = openFrames / samples.length;

  // Count distinct mean-crossings (syllable lip cycles) so a single slow yawn is NOT flagged as talking
  let crossings = 0;
  let prevAbove = samples[0].mar > avg + 0.015;
  for (let i = 1; i < samples.length; i++) {
    const currAbove = samples[i].mar > avg + 0.015;
    if (currAbove !== prevAbove) {
      crossings += 1;
      prevAbove = currAbove;
    }
  }

  // Talking produces repeated lip oscillation (>= 5 transitions / ~3 cycles in 2.6s) + sufficient MAR variance
  const isTalking =
    std > 0.05 && avg > 0.085 && openRatio > 0.22 && crossings >= 5;
  return {isTalking, marStd: std, avgMar: avg};
}

/**
 * Multi-Object Face Tracker & Per-Candidate Behavior Analyzer for Exam Room Proctoring.
 *
 * Assigns persistent seat IDs (TS-01, TS-02, ... up to 30+ candidates), tracks every face
 * independently across frames, evaluates individual head pose (left/right/down), talking/whispering,
 * mutual neighbor interaction (leaning close or turning toward adjacent candidate), and seat departure.
 */
interface DormantSeat {
  seatNumber: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
  expiredAt: number;
  violationCount: number;
}

export class MultiFaceTracker {
  private tracks: Map<number, InternalFaceTrack> = new Map();
  private dormantSeats: DormantSeat[] = [];

  public reset(): void {
    this.tracks.clear();
    this.dormantSeats = [];
  }

  public resetViolationCounts(): void {
    for (const track of this.tracks.values()) {
      track.violationCount = 0;
      track.activeCondition = {type: null, startedAt: 0, lastFiredAt: 0};
      track.missingStartedAt = null;
      track.missingFiredAt = 0;
    }
    this.dormantSeats = [];
  }

  private allocateSeatNumber(
    now: number,
    det: DetectedFace,
  ): {seatNumber: number; restoredViolations: number} {
    // Prune dormant seat memory older than 25 seconds
    this.dormantSeats = this.dormantSeats.filter(
      (s) => now - s.expiredAt <= 25_000,
    );

    // 1. Check if a returning face sits in the exact same seat zone as a recently disappeared student
    const dCx = det.x + det.width * 0.5;
    const dCy = det.y + det.height * 0.5;
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let i = 0; i < this.dormantSeats.length; i++) {
      const seat = this.dormantSeats[i];
      if (this.tracks.has(seat.seatNumber)) continue;
      const dist = Math.hypot(dCx - seat.cx, dCy - seat.cy);
      const radius = Math.max(0.07, Math.max(seat.width, seat.height) * 1.15);
      if (dist <= radius && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const restored = this.dormantSeats.splice(bestIdx, 1)[0];
      return {
        seatNumber: restored.seatNumber,
        restoredViolations: restored.violationCount,
      };
    }

    // 2. Otherwise allocate the lowest unused seat number (1..N) to prevent ID inflation over long exams
    const used = new Set<number>();
    for (const num of this.tracks.keys()) used.add(num);
    for (const seat of this.dormantSeats) used.add(seat.seatNumber);

    let candidate = 1;
    while (used.has(candidate)) {
      candidate += 1;
    }
    return {seatNumber: candidate, restoredViolations: 0};
  }

  public update(
    now: number,
    detections: DetectedFace[],
    isMirrored: boolean,
    isMonitoring: boolean,
    sensitivity: SensitivityPreset,
    lighting: LightingLevel,
  ): MultiFaceUpdateResult {
    const triggeredViolations: MultiFaceViolationEvent[] = [];

    // 1. Sort incoming detections spatially (top-to-bottom rows, left-to-right columns)
    // so newly created TS-01, TS-02, ... IDs naturally follow classroom seating order!
    const sortedDetections = [...detections].sort((a, b) => {
      const aRow = Math.floor((a.y + a.height * 0.5) * 5);
      const bRow = Math.floor((b.y + b.height * 0.5) * 5);
      if (aRow !== bRow) return aRow - bRow;
      const ax = isMirrored ? 1 - (a.x + a.width * 0.5) : a.x + a.width * 0.5;
      const bx = isMirrored ? 1 - (b.x + b.width * 0.5) : b.x + b.width * 0.5;
      return ax - bx;
    });

    // 2. Match detections to existing tracks using greedy minimum-cost (IoU + center distance)
    const activeTrackList = Array.from(this.tracks.values());
    const pairs: Array<{trackIdx: number; detIdx: number; score: number}> = [];

    for (let t = 0; t < activeTrackList.length; t++) {
      const track = activeTrackList[t];
      const tCx = track.x + track.width * 0.5;
      const tCy = track.y + track.height * 0.5;
      const maxRadius = Math.max(0.08, Math.max(track.width, track.height) * 1.45);

      for (let d = 0; d < sortedDetections.length; d++) {
        const det = sortedDetections[d];
        const dCx = det.x + det.width * 0.5;
        const dCy = det.y + det.height * 0.5;
        const dist = Math.hypot(tCx - dCx, tCy - dCy);
        const iou = computeIoU(track, det);

        if (iou > 0.12 || dist <= maxRadius) {
          const score = iou * 2.2 - dist / maxRadius;
          pairs.push({trackIdx: t, detIdx: d, score});
        }
      }
    }

    pairs.sort((a, b) => b.score - a.score);
    const matchedTracks = new Set<number>();
    const matchedDets = new Set<number>();
    const visibleTracks: InternalFaceTrack[] = [];

    for (const pair of pairs) {
      if (matchedTracks.has(pair.trackIdx) || matchedDets.has(pair.detIdx)) {
        continue;
      }
      matchedTracks.add(pair.trackIdx);
      matchedDets.add(pair.detIdx);

      const track = activeTrackList[pair.trackIdx];
      const det = sortedDetections[pair.detIdx];
      const effectiveYaw = isMirrored ? -det.yawDeg : det.yawDeg;

      // Light exponential smoothing for rock-steady HUD boxes & angles
      const alphaPos = 0.65;
      const alphaPose = 0.55;
      track.x = track.x * (1 - alphaPos) + det.x * alphaPos;
      track.y = track.y * (1 - alphaPos) + det.y * alphaPos;
      track.width = track.width * (1 - alphaPos) + det.width * alphaPos;
      track.height = track.height * (1 - alphaPos) + det.height * alphaPos;
      track.yawDeg = track.yawDeg * (1 - alphaPose) + effectiveYaw * alphaPose;
      track.pitchDeg = track.pitchDeg * (1 - alphaPose) + det.pitchDeg * alphaPose;
      track.lastSeenAt = now;
      track.missingStartedAt = null;

      if (typeof det.mouthRatio === 'number') {
        track.marSamples.push({ts: now, mar: det.mouthRatio});
        while (track.marSamples.length > 0 && now - track.marSamples[0].ts > 2600) {
          track.marSamples.shift();
        }
      }

      visibleTracks.push(track);
    }

    // 3. Create new tracks (or recover dormant seat IDs) for unmatched detections
    for (let d = 0; d < sortedDetections.length; d++) {
      if (matchedDets.has(d)) continue;
      const det = sortedDetections[d];
      const {seatNumber, restoredViolations} = this.allocateSeatNumber(now, det);
      const effectiveYaw = isMirrored ? -det.yawDeg : det.yawDeg;

      const newTrack: InternalFaceTrack = {
        seatNumber,
        trackId: formatSeatId(seatNumber),
        firstSeenAt: now,
        lastSeenAt: now,
        x: det.x,
        y: det.y,
        width: det.width,
        height: det.height,
        yawDeg: effectiveYaw,
        pitchDeg: det.pitchDeg,
        marSamples:
          typeof det.mouthRatio === 'number'
            ? [{ts: now, mar: det.mouthRatio}]
            : [],
        activeCondition: {type: null, startedAt: 0, lastFiredAt: 0},
        missingStartedAt: null,
        missingFiredAt: 0,
        violationCount: restoredViolations,
        posture: 'straight',
        postureLabel: 'Nhìn thẳng',
        severity: 'normal',
        activeIssueLabel: null,
        activeIssueSeconds: 0,
        isTalking: false,
        neighborTrackId: null,
      };
      this.tracks.set(seatNumber, newTrack);
      visibleTracks.push(newTrack);
    }

    // 4. Handle disappeared tracks (seat departure detection during active exam + stale pruning)
    const holdMs = sensitivity.holdMs;
    const cooldownMs = sensitivity.cooldownMs;

    for (const [seatNum, track] of this.tracks.entries()) {
      const absentMs = now - track.lastSeenAt;
      if (absentMs === 0) continue;

      const wasStableCandidate = track.lastSeenAt - track.firstSeenAt >= 4000;
      if (isMonitoring && wasStableCandidate && absentMs >= 600) {
        if (track.missingStartedAt === null) {
          track.missingStartedAt = track.lastSeenAt;
        }
        const missingDurationMs = now - track.missingStartedAt;
        if (
          missingDurationMs >= Math.max(holdMs, 2500) &&
          (track.missingFiredAt === 0 ||
            now - track.missingFiredAt >= cooldownMs * 1.5)
        ) {
          track.missingFiredAt = now;
          track.violationCount += 1;
          triggeredViolations.push({
            type: 'candidate_left_seat',
            label: `${track.trackId} rời vị trí / khuất khỏi camera`,
            detail: `Không còn nhận diện thấy khuôn mặt thí sinh ${track.trackId} tại vị trí ngồi ban đầu.`,
            severity: 'critical',
            durationSec: Number((missingDurationMs / 1000).toFixed(1)),
            trackId: track.trackId,
            highlightBoxes: [
              {
                x: track.x,
                y: track.y,
                width: track.width,
                height: track.height,
                label: `${track.trackId} · Rời vị trí`,
                severity: 'critical',
              },
            ],
          });
        }
      }

      // Move tracks missing for > 6s into dormant seat memory (allows clean ID recovery if they return)
      if (absentMs > 6000) {
        if (wasStableCandidate) {
          this.dormantSeats.push({
            seatNumber: track.seatNumber,
            cx: track.x + track.width * 0.5,
            cy: track.y + track.height * 0.5,
            width: track.width,
            height: track.height,
            expiredAt: now,
            violationCount: track.violationCount,
          });
        }
        this.tracks.delete(seatNum);
      }
    }

    // 5. Pairwise Neighbor Interaction Analysis across ALL visible candidates
    // Detects: (a) two adjacent students turning toward each other, or (b) leaning heads unusually close
    const neighborFlagByTrack = new Map<
      string,
      {peer: InternalFaceTrack; reason: string}
    >();
    const neighborLinks: NeighborPairLink[] = [];

    for (let i = 0; i < visibleTracks.length; i++) {
      for (let j = i + 1; j < visibleTracks.length; j++) {
        const a = visibleTracks[i];
        const b = visibleTracks[j];

        // Screen-space horizontal centers (respecting mirror orientation so left/right matches yaw)
        const aCxRaw = a.x + a.width * 0.5;
        const aCyRaw = a.y + a.height * 0.5;
        const bCxRaw = b.x + b.width * 0.5;
        const bCyRaw = b.y + b.height * 0.5;

        const aCxScreen = isMirrored ? 1 - aCxRaw : aCxRaw;
        const bCxScreen = isMirrored ? 1 - bCxRaw : bCxRaw;

        const avgW = (a.width + b.width) * 0.5;
        const avgH = (a.height + b.height) * 0.5;
        const scaleRatio =
          Math.max(a.width, b.width) / Math.max(0.005, Math.min(a.width, b.width));
        const dxScreen = bCxScreen - aCxScreen; // positive means B is to the RIGHT of A on screen
        const absDx = Math.abs(dxScreen);
        const absDy = Math.abs(bCyRaw - aCyRaw);

        // Must be in the same depth plane (face width ratio <= 1.75x) and same row horizontally
        if (scaleRatio > 1.75 || absDy > avgH * 1.45 || absDx > avgW * 3.6) continue;

        const centerDist = Math.hypot(absDx, absDy);
        const headsLeaningClose = centerDist < avgW * 1.38;

        // Check if A turns toward B and/or B turns toward A
        const turnThreshold = Math.max(14, sensitivity.yawDeg - 4);
        const aTurnsTowardB =
          dxScreen > 0 ? a.yawDeg > turnThreshold : a.yawDeg < -turnThreshold;
        const bTurnsTowardA =
          dxScreen > 0 ? b.yawDeg < -turnThreshold : b.yawDeg > turnThreshold;

        if (aTurnsTowardB && bTurnsTowardA) {
          const reason = `Quay đầu trao đổi trực diện (${a.trackId} ↔ ${b.trackId})`;
          neighborFlagByTrack.set(a.trackId, {peer: b, reason});
          neighborFlagByTrack.set(b.trackId, {peer: a, reason});
          neighborLinks.push({
            fromTrackId: a.trackId,
            toTrackId: b.trackId,
            fromCenterX: aCxRaw,
            fromCenterY: aCyRaw,
            toCenterX: bCxRaw,
            toCenterY: bCyRaw,
            reason,
          });
        } else if (headsLeaningClose && (aTurnsTowardB || bTurnsTowardA)) {
          const reason = `Ghé sát đầu nghi ngờ trao đổi (${a.trackId} ↔ ${b.trackId})`;
          neighborFlagByTrack.set(a.trackId, {peer: b, reason});
          neighborFlagByTrack.set(b.trackId, {peer: a, reason});
          neighborLinks.push({
            fromTrackId: a.trackId,
            toTrackId: b.trackId,
            fromCenterX: aCxRaw,
            fromCenterY: aCyRaw,
            toCenterX: bCxRaw,
            toCenterY: bCyRaw,
            reason,
          });
        }
      }
    }

    // 6. Per-Candidate Behavior Evaluation & Independent Hold Timer / Violation Emission
    const candidates: TrackedCandidateState[] = [];
    let overallStatus: 'normal' | 'warning' | 'critical' = 'normal';
    let flaggedCount = 0;
    let primaryIssueLabel: string | null = null;
    let primaryIssueSeconds = 0;

    for (const track of visibleTracks) {
      const marInfo = computeMarActivity(track.marSamples);
      track.isTalking = marInfo.isTalking;

      const neighborHit = neighborFlagByTrack.get(track.trackId);
      track.neighborTrackId = neighborHit ? neighborHit.peer.trackId : null;

      let posture: PostureStatus = 'straight';
      let postureLabel = 'Nhìn thẳng';
      let severity: 'normal' | 'warning' | 'critical' = 'normal';
      let issue: {
        type: ViolationType;
        label: string;
        detail: string;
        severity: 'warning' | 'critical';
        highlightBoxes: SnapshotHighlightBox[];
      } | null = null;

      const edgeClipped =
        track.x < 0.008 ||
        track.y < 0.008 ||
        track.x + track.width > 0.992 ||
        track.y + track.height > 0.992;

      if (neighborHit) {
        posture = 'neighbor';
        postureLabel = `Trao đổi ${neighborHit.peer.trackId}`;
        severity = 'critical';
        issue = {
          type: 'neighbor_interaction',
          label: `Nghi ngờ trao đổi bài (${track.trackId} ↔ ${neighborHit.peer.trackId})`,
          detail: neighborHit.reason,
          severity: 'critical',
          highlightBoxes: [
            {
              x: track.x,
              y: track.y,
              width: track.width,
              height: track.height,
              label: `${track.trackId} · Trao đổi`,
              severity: 'critical',
            },
            {
              x: neighborHit.peer.x,
              y: neighborHit.peer.y,
              width: neighborHit.peer.width,
              height: neighborHit.peer.height,
              label: `${neighborHit.peer.trackId} · Trao đổi`,
              severity: 'critical',
            },
          ],
        };
      } else if (lighting === 'very_dark' || (edgeClipped && track.width < 0.06)) {
        posture = 'occluded';
        postureLabel = 'Che khuất / Thiếu sáng';
        severity = 'warning';
        issue = {
          type: 'occluded_or_dark',
          label: `${track.trackId}: Che khuất mặt hoặc thiếu sáng`,
          detail: `Khuôn mặt thí sinh ${track.trackId} bị khuất một phần hoặc quá tối.`,
          severity: 'warning',
          highlightBoxes: [
            {
              x: track.x,
              y: track.y,
              width: track.width,
              height: track.height,
              label: `${track.trackId} · Che khuất`,
              severity: 'warning',
            },
          ],
        };
      } else if (track.yawDeg < -sensitivity.yawDeg) {
        posture = 'left';
        postureLabel = 'Quay trái';
        severity = 'warning';
        issue = {
          type: 'head_left',
          label: `${track.trackId}: Quay đầu sang trái`,
          detail: `Thí sinh ${track.trackId} quay đầu lệch trái ${Math.abs(Math.round(track.yawDeg))}° (ngưỡng ${sensitivity.yawDeg}°).`,
          severity: 'warning',
          highlightBoxes: [
            {
              x: track.x,
              y: track.y,
              width: track.width,
              height: track.height,
              label: `${track.trackId} · Quay trái`,
              severity: 'warning',
            },
          ],
        };
      } else if (track.yawDeg > sensitivity.yawDeg) {
        posture = 'right';
        postureLabel = 'Quay phải';
        severity = 'warning';
        issue = {
          type: 'head_right',
          label: `${track.trackId}: Quay đầu sang phải`,
          detail: `Thí sinh ${track.trackId} quay đầu lệch phải ${Math.abs(Math.round(track.yawDeg))}° (ngưỡng ${sensitivity.yawDeg}°).`,
          severity: 'warning',
          highlightBoxes: [
            {
              x: track.x,
              y: track.y,
              width: track.width,
              height: track.height,
              label: `${track.trackId} · Quay phải`,
              severity: 'warning',
            },
          ],
        };
      } else if (track.pitchDeg > sensitivity.pitchDownDeg + 3) {
        // Slightly more forgiving pitch down in classroom mode since students write on paper desks
        posture = 'down';
        postureLabel = 'Cúi đầu sâu';
        severity = 'warning';
        issue = {
          type: 'head_down',
          label: `${track.trackId}: Cúi đầu bất thường`,
          detail: `Thí sinh ${track.trackId} cúi đầu sâu (${Math.round(track.pitchDeg)}°) có dấu hiệu nhìn xuống gầm bàn / tài liệu.`,
          severity: 'warning',
          highlightBoxes: [
            {
              x: track.x,
              y: track.y,
              width: track.width,
              height: track.height,
              label: `${track.trackId} · Cúi đầu sâu`,
              severity: 'warning',
            },
          ],
        };
      } else if (marInfo.isTalking) {
        posture = 'talking';
        postureLabel = 'Nghi ngờ nói chuyện';
        severity = 'warning';
        issue = {
          type: 'talking_detected',
          label: `${track.trackId}: Nghi ngờ nói chuyện / thì thầm`,
          detail: `Phát hiện khẩu hình miệng của thí sinh ${track.trackId} chuyển động liên tục bất thường.`,
          severity: 'warning',
          highlightBoxes: [
            {
              x: track.x,
              y: track.y,
              width: track.width,
              height: track.height,
              label: `${track.trackId} · Nói chuyện`,
              severity: 'warning',
            },
          ],
        };
      }

      // Update per-candidate continuous hold timer
      let activeIssueSeconds = 0;
      if (isMonitoring && issue) {
        if (track.activeCondition.type === issue.type) {
          const heldMs = now - track.activeCondition.startedAt;
          activeIssueSeconds = heldMs / 1000;

          if (
            heldMs >= holdMs &&
            (track.activeCondition.lastFiredAt === 0 ||
              now - track.activeCondition.lastFiredAt >= cooldownMs)
          ) {
            track.activeCondition.lastFiredAt = now;
            track.violationCount += 1;

            // Avoid duplicate pair violation firing twice for both A and B on the same frame
            const isDuplicatePeerViolation =
              issue.type === 'neighbor_interaction' &&
              neighborHit &&
              track.seatNumber > neighborHit.peer.seatNumber;

            if (!isDuplicatePeerViolation) {
              triggeredViolations.push({
                type: issue.type,
                label: issue.label,
                detail: issue.detail,
                severity: issue.severity,
                durationSec: Number((heldMs / 1000).toFixed(1)),
                trackId: track.trackId,
                highlightBoxes: issue.highlightBoxes,
              });
            }

            track.activeCondition.startedAt = now;
            activeIssueSeconds = 0;
          }
        } else {
          track.activeCondition = {
            type: issue.type,
            startedAt: now,
            lastFiredAt: 0,
          };
          activeIssueSeconds = 0;
        }
      } else {
        track.activeCondition = {type: null, startedAt: 0, lastFiredAt: 0};
      }

      track.posture = posture;
      track.postureLabel = postureLabel;
      track.severity = severity;
      track.activeIssueLabel = issue ? issue.label : null;
      track.activeIssueSeconds = Number(activeIssueSeconds.toFixed(1));

      if (severity !== 'normal') {
        flaggedCount += 1;
        if (severity === 'critical') {
          overallStatus = 'critical';
        } else if (overallStatus === 'normal') {
          overallStatus = 'warning';
        }
        if (
          activeIssueSeconds >= primaryIssueSeconds &&
          issue
        ) {
          primaryIssueSeconds = activeIssueSeconds;
          primaryIssueLabel = issue.label;
        }
      }

      candidates.push({
        trackId: track.trackId,
        seatNumber: track.seatNumber,
        x: track.x,
        y: track.y,
        width: track.width,
        height: track.height,
        yawDeg: Math.round(track.yawDeg),
        pitchDeg: Math.round(track.pitchDeg),
        posture,
        postureLabel,
        severity,
        activeIssueLabel: track.activeIssueLabel,
        activeIssueSeconds: track.activeIssueSeconds,
        violationCount: track.violationCount,
        isTalking: track.isTalking,
        neighborTrackId: track.neighborTrackId,
      });
    }

    // Sort candidates list for clean scanning: critical first, then warning, then by seat number
    candidates.sort((a, b) => {
      const rank = (s: 'normal' | 'warning' | 'critical') =>
        s === 'critical' ? 0 : s === 'warning' ? 1 : 2;
      const rDiff = rank(a.severity) - rank(b.severity);
      if (rDiff !== 0) return rDiff;
      return a.seatNumber - b.seatNumber;
    });

    return {
      candidates,
      neighborLinks,
      triggeredViolations,
      overallStatus,
      flaggedCount,
      primaryIssueLabel,
      primaryIssueSeconds: Number(primaryIssueSeconds.toFixed(1)),
    };
  }
}
