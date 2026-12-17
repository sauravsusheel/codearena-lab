import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Video,
} from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';

interface RemoteProctorGuardProps {
  attemptId: string;
  studentName: string;
  usn: string;
  hardwareVerified: boolean;
  compactTopDock?: boolean;
  onHardwareVerified: () => void;
  onViolation: (eventType: 'FACE_MISSING' | 'MULTIPLE_FACES' | 'AUDIO_SPIKE', reason: string) => void;
  onExitPrecheck?: () => void;
}

/**
 * Fallback frame analyzer when window.FaceDetector is unavailable.
 * Estimates skin-tone / face presence and horizontal distinct clusters across a compact 64x48 canvas.
 */
function analyzeFrameFallback(video: HTMLVideoElement, canvas: HTMLCanvasElement): { faceCount: number; hasMotionOrPerson: boolean } {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) {
    return { faceCount: 1, hasMotionOrPerson: true };
  }
  const w = 64;
  const h = 48;
  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(video, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Measure brightness + horizontal skin-tone distribution across 8 vertical columns
  const colSkinCounts = new Array<number>(8).fill(0);
  let totalBrightness = 0;
  let totalSkin = 0;

  for (let y = 4; y < h - 4; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      totalBrightness += r * 0.299 + g * 0.587 + b * 0.114;

      const isSkin =
        r > 70 &&
        g > 40 &&
        b > 20 &&
        Math.max(r, g, b) - Math.min(r, g, b) > 12 &&
        Math.abs(r - g) > 10 &&
        r > g &&
        r > b;
      if (isSkin) {
        totalSkin++;
        const colIdx = Math.min(7, Math.floor((x / w) * 8));
        colSkinCounts[colIdx]++;
      }
    }
  }

  const avgBrightness = totalBrightness / (w * h);
  if (avgBrightness < 12 || totalSkin < 28) {
    // Camera covered or candidate stepped out of frame
    return { faceCount: 0, hasMotionOrPerson: false };
  }

  // Count distinct separated clusters separated by low-skin columns
  let clusters = 0;
  let inCluster = false;
  for (let c = 0; c < colSkinCounts.length; c++) {
    if (colSkinCounts[c] >= 18) {
      if (!inCluster) {
        clusters++;
        inCluster = true;
      }
    } else {
      inCluster = false;
    }
  }

  if (clusters >= 2 && totalSkin > 140) {
    return { faceCount: clusters, hasMotionOrPerson: true };
  }
  return { faceCount: 1, hasMotionOrPerson: true };
}

export const RemoteProctorGuard: React.FC<RemoteProctorGuardProps> = ({
  attemptId,
  studentName,
  usn,
  hardwareVerified,
  compactTopDock = false,
  onHardwareVerified,
  onViolation,
  onExitPrecheck,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const missingSecondsRef = useRef(0);
  const missingWarningsRef = useRef(0);
  const multiFaceStreakRef = useRef(0);
  const highNoiseSecondsRef = useRef(0);
  const noiseWarningsRef = useRef(0);
  const terminatedRef = useRef(false);

  const [permissionState, setPermissionState] = useState<'requesting' | 'ready' | 'denied'>('requesting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);

  const setupMedia = async () => {
    setPermissionState('requesting');
    setErrorMsg(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Webcam/Microphone API not available in this browser context.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: true,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
      }

      setPermissionState('ready');
    } catch (err: any) {
      setPermissionState('denied');
      setErrorMsg(
        err?.message || 'Camera & Microphone permissions are mandatory for Remote AI-Proctored Assessments.'
      );
    }
  };

  useEffect(() => {
    void setupMedia();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Re-attach video stream whenever view transitions from precheck gate to compact PiP
  useEffect(() => {
    if (permissionState === 'ready' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [permissionState, hardwareVerified]);

  // Continuous AI Frame & Audio Monitoring Loop
  useEffect(() => {
    if (permissionState !== 'ready' || !hardwareVerified) return;
    terminatedRef.current = false;

    const canvas = canvasRef.current || document.createElement('canvas');
    canvasRef.current = canvas;
    const FaceDetectorCtor = (window as any).FaceDetector;
    const nativeDetector = FaceDetectorCtor ? new FaceDetectorCtor({ fastMode: true, maxDetectedFaces: 5 }) : null;
    const audioBuf = new Uint8Array(analyserRef.current?.fftSize || 1024);

    const interval = setInterval(async () => {
      if (terminatedRef.current) return;

      // 1. Audio decibel monitor
      let currentDb = 38;
      if (analyserRef.current) {
        analyserRef.current.getByteTimeDomainData(audioBuf);
        let sumSq = 0;
        for (let i = 0; i < audioBuf.length; i++) {
          const v = (audioBuf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / audioBuf.length);
        currentDb = Math.max(32, Math.min(96, Math.round(92 + 20 * Math.log10(Math.max(rms, 0.0009)))));

        if (currentDb > 65) {
          highNoiseSecondsRef.current += 1;
          if (highNoiseSecondsRef.current >= 4) {
            noiseWarningsRef.current += 1;
            highNoiseSecondsRef.current = 0;
            const warnMsg = `High Noise Detected (${currentDb} dB · Warning ${noiseWarningsRef.current}/2)`;
            setWarningBanner(warnMsg);
            void codeArenaApi.smartLogProctorEvent(attemptId, 'AI_AUDIO_SPIKE', warnMsg).catch(() => {});
            if (noiseWarningsRef.current >= 2) {
              terminatedRef.current = true;
              onViolation('AUDIO_SPIKE', `Violation: Sustained High Ambient Noise (${currentDb} dB)`);
              return;
            }
          }
        } else {
          highNoiseSecondsRef.current = Math.max(0, highNoiseSecondsRef.current - 1);
        }
      }

      // 2. Video Face Presence & Multi-Person Verification
      const video = videoRef.current;
      let detectedCount = 1;
      if (video && video.readyState >= 2) {
        if (nativeDetector) {
          try {
            const faces = await nativeDetector.detect(video);
            detectedCount = Array.isArray(faces) ? faces.length : 0;
          } catch {
            detectedCount = analyzeFrameFallback(video, canvas).faceCount;
          }
        } else {
          detectedCount = analyzeFrameFallback(video, canvas).faceCount;
        }
      }

      if (detectedCount > 1) {
        multiFaceStreakRef.current += 1;
        setWarningBanner(`CRITICAL: Multiple People Detected (${detectedCount} faces in frame)`);
        if (multiFaceStreakRef.current >= 2) {
          terminatedRef.current = true;
          void codeArenaApi
            .smartLogProctorEvent(attemptId, 'MULTIPLE_FACES', `Multiple faces detected (${detectedCount})`)
            .catch(() => {});
          onViolation('MULTIPLE_FACES', 'Violation: Multiple People Detected in Frame');
          return;
        }
      } else {
        multiFaceStreakRef.current = 0;
      }

      if (detectedCount === 0) {
        missingSecondsRef.current += 1;
        if (missingSecondsRef.current === 5) {
          missingWarningsRef.current += 1;
          const warnMsg = `Candidate Face Missing for 5s (Warning ${missingWarningsRef.current}/2) — return into camera view.`;
          setWarningBanner(warnMsg);
          void codeArenaApi.smartLogProctorEvent(attemptId, 'FACE_MISSING_WARNING', warnMsg).catch(() => {});
        }
        if (missingSecondsRef.current >= 10 || missingWarningsRef.current >= 2) {
          terminatedRef.current = true;
          onViolation('FACE_MISSING', 'Violation: Candidate Face Missing');
          return;
        }
      } else {
        missingSecondsRef.current = 0;
        if (detectedCount === 1 && currentDb <= 65) {
          setWarningBanner(null);
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [permissionState, hardwareVerified, attemptId, onViolation]);

  // PRE-EXAM HARDWARE VERIFICATION GATE
  if (!hardwareVerified) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-amber-400/50 w-full max-w-lg overflow-hidden shadow-2xl">
          <div className="bg-gradient-to-r from-[#08172c] to-[#0f294d] px-5 py-4 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30">
                <Camera size={18} />
              </div>
              <div>
                <h3 className="font-serif font-bold text-base">AI Remote Proctoring — Hardware Check</h3>
                <p className="text-[11px] text-amber-200">
                  {studentName} ({usn}) · Remote Session
                </p>
              </div>
            </div>
            {onExitPrecheck && (
              <button
                type="button"
                onClick={onExitPrecheck}
                className="text-xs px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 font-semibold"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="p-5 space-y-4">
            <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 aspect-video flex items-center justify-center">
              <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
              {permissionState === 'requesting' && (
                <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center text-white text-xs gap-2">
                  <RefreshCw size={22} className="animate-spin text-amber-400" />
                  <span>Requesting Webcam &amp; Microphone Access...</span>
                </div>
              )}
              {permissionState === 'denied' && (
                <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center text-rose-300 text-xs p-4 text-center gap-2">
                  <AlertTriangle size={24} className="text-rose-400" />
                  <p className="font-bold">{errorMsg}</p>
                </div>
              )}
              {permissionState === 'ready' && (
                <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600/90 text-white">Camera Ready</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600/90 text-white">Microphone Active</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#08172c]/90 text-amber-300">Single-Person &amp; Audio AI Enabled</span>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-950 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-amber-600" />
                <span>Mandatory AI Proctoring Rules</span>
              </div>
              <p>• Keep your face clearly visible inside the camera frame (absent &gt;5s warns, 10s terminates).</p>
              <p>• Only 1 person may appear in the frame (&gt;1 person triggers immediate termination).</p>
              <p>• Maintain quiet surroundings (&gt;65 dB sustained background speech logs audio spikes).</p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              {permissionState === 'denied' ? (
                <button
                  type="button"
                  onClick={() => void setupMedia()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-[#0a1e3b] font-bold text-xs hover:bg-amber-400"
                >
                  <RefreshCw size={13} />
                  <span>Retry Camera &amp; Mic Check</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={permissionState !== 'ready'}
                  onClick={onHardwareVerified}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm disabled:opacity-50"
                >
                  <Video size={14} />
                  <span>Unlock Exam Editor &amp; Start AI Proctoring</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // COMPACT TOP-DOCKED PROCTOR CAMERA + WARNINGS-ONLY OVERLAY
  return (
    <>
      {warningBanner && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-md w-[92%] rounded-xl bg-rose-600 text-white px-4 py-2.5 shadow-2xl border border-rose-300 flex items-center gap-2 text-xs font-bold animate-pulse">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{warningBanner}</span>
        </div>
      )}

      <div
        className={
          compactTopDock
            ? 'w-32 sm:w-36 h-20 rounded-xl border border-amber-400/60 bg-slate-950 shadow-md overflow-hidden relative shrink-0'
            : 'fixed top-4 right-4 z-[55] w-36 h-24 rounded-xl border border-amber-400/60 bg-slate-950 shadow-xl overflow-hidden'
        }
        title="AI Remote Proctoring Camera Active"
      >
        <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
        <div className="absolute top-1 left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#08172c]/85 text-[9px] font-bold text-amber-300">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
            AI PROCTOR
          </span>
        </div>
      </div>
    </>
  );
};

export default RemoteProctorGuard;
