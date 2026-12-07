import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import {
  captureVideoSnapshot,
  detectFaceQuick,
  extractFaceDescriptor,
  LIVENESS_CHALLENGES,
  loadFaceModels,
  pickRandomChallenge,
} from '../lib/faceEngine';

const ENROLL_PROMPTS = [
  'Shot 1 of 3: Look straight at the camera',
  'Shot 2 of 3: Turn head slightly LEFT',
  'Shot 3 of 3: Turn head slightly RIGHT',
];

export default function FaceCamera({
  mode = 'verify', // 'verify' | 'enroll'
  requireLiveness = true,
  onCaptured,
  onCancel,
  busy = false,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const loopRef = useRef(null);
  const busyExtractRef = useRef(false);
  const completedRef = useRef(false);

  // Liveness internal state stored in ref for 60fps/RAF-free polling without stale closures
  const livenessStateRef = useRef({
    challenge: pickRandomChallenge(),
    baselineEar: 0,
    sawEyeClosed: false,
    sawHeadTurn: false,
    stableFrames: 0,
    passed: false,
  });

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [faceDetected, setFaceDetected] = useState(false);
  const [statusText, setStatusText] = useState('Loading Face ID AI models...');
  const [challenge, setChallenge] = useState(livenessStateRef.current.challenge);
  const [livenessPassed, setLivenessPassed] = useState(false);
  const [extracting, setExtracting] = useState(false);

  // Enrollment state
  const [enrollShots, setEnrollShots] = useState([]); // [{ descriptor, preview }]
  const [enrollError, setEnrollError] = useState('');

  const stopCamera = () => {
    if (loopRef.current) {
      clearTimeout(loopRef.current);
      loopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    completedRef.current = false;

    async function init() {
      try {
        setStatusText('Loading Face ID models...');
        await loadFaceModels();
        if (!active) return;
        setModelsReady(true);

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error(
            'Camera API unavailable. On mobile browsers, please open this app over HTTPS (or localhost on PC).'
          );
        }

        setStatusText('Starting front camera...');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraReady(true);
        setStatusText(
          mode === 'enroll'
            ? ENROLL_PROMPTS[0]
            : requireLiveness
            ? livenessStateRef.current.challenge.instruction
            : 'Hold steady inside the frame...'
        );
      } catch (err) {
        if (!active) return;
        setCameraError(err.message || 'Unable to access camera. Check browser permissions.');
      }
    }

    init();
    return () => {
      active = false;
      stopCamera();
    };
  }, [mode, requireLiveness]);

  // Real-time face + liveness detection loop
  useEffect(() => {
    if (!modelsReady || !cameraReady || cameraError) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled || completedRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || busyExtractRef.current) {
        loopRef.current = setTimeout(tick, 180);
        return;
      }

      try {
        const det = await detectFaceQuick(video);
        if (cancelled) return;

        if (!det) {
          setFaceDetected(false);
          if (mode === 'verify') {
            setStatusText('Center your face inside the oval frame');
          }
          loopRef.current = setTimeout(tick, 180);
          return;
        }

        setFaceDetected(true);

        if (mode === 'verify') {
          const st = livenessStateRef.current;
          const { ear, yawRatio } = det.metrics;

          if (!requireLiveness) {
            st.stableFrames += 1;
            setStatusText('Face locked! Verifying...');
            if (st.stableFrames >= 2 && !completedRef.current) {
              await finalizeVerify('direct');
              return;
            }
          } else if (!st.passed) {
            if (st.challenge.id === 'blink') {
              // Adaptive eye aspect ratio baseline
              if (ear > st.baselineEar) {
                st.baselineEar = st.baselineEar === 0 ? ear : st.baselineEar * 0.6 + ear * 0.4;
              } else if (st.baselineEar === 0) {
                st.baselineEar = ear;
              }

              const closeThresh = Math.min(0.245, st.baselineEar * 0.8);
              const openThresh = Math.min(0.265, st.baselineEar * 0.89);

              if (!st.sawEyeClosed) {
                if (ear < closeThresh) {
                  st.sawEyeClosed = true;
                  setStatusText('Blink detected! Now open your eyes...');
                } else {
                  setStatusText('Look at the camera and blink naturally');
                }
              } else if (ear >= openThresh) {
                st.passed = true;
                setLivenessPassed(true);
                setStatusText('Liveness verified! Capturing Face ID...');
                await finalizeVerify('blink');
                return;
              }
            } else {
              // turn_head challenge
              if (!st.sawHeadTurn) {
                if (yawRatio < 0.39 || yawRatio > 0.61) {
                  st.sawHeadTurn = true;
                  setStatusText('Great! Now look straight at the camera...');
                } else {
                  setStatusText('Turn your head slightly left or right');
                }
              } else if (yawRatio >= 0.42 && yawRatio <= 0.58) {
                st.passed = true;
                setLivenessPassed(true);
                setStatusText('Liveness verified! Capturing Face ID...');
                await finalizeVerify('turn_head');
                return;
              }
            }
          }
        }
      } catch {
        // Ignore transient frame errors
      }

      if (!cancelled && !completedRef.current) {
        loopRef.current = setTimeout(tick, 160);
      }
    };

    const finalizeVerify = async (challengeId) => {
      if (busyExtractRef.current || completedRef.current) return;
      busyExtractRef.current = true;
      setExtracting(true);
      try {
        const video = videoRef.current;
        const extracted = await extractFaceDescriptor(video);
        if (!extracted) {
          busyExtractRef.current = false;
          setExtracting(false);
          setStatusText('Hold still for a moment, retrying Face ID...');
          loopRef.current = setTimeout(tick, 200);
          return;
        }
        const photoDataUrl = captureVideoSnapshot(video, 480);
        completedRef.current = true;
        onCaptured?.({
          descriptor: extracted.descriptor,
          photoDataUrl,
          liveness: {
            passed: true,
            challenge: challengeId,
          },
        });
      } catch (err) {
        busyExtractRef.current = false;
        setExtracting(false);
        setStatusText(err.message || 'Face extraction failed, retrying...');
        loopRef.current = setTimeout(tick, 300);
      }
    };

    loopRef.current = setTimeout(tick, 200);
    return () => {
      cancelled = true;
      if (loopRef.current) clearTimeout(loopRef.current);
    };
  }, [modelsReady, cameraReady, cameraError, mode, requireLiveness, onCaptured]);

  const switchChallenge = () => {
    const next =
      LIVENESS_CHALLENGES.find((c) => c.id !== livenessStateRef.current.challenge.id) || LIVENESS_CHALLENGES[0];
    livenessStateRef.current = {
      challenge: next,
      baselineEar: 0,
      sawEyeClosed: false,
      sawHeadTurn: false,
      stableFrames: 0,
      passed: false,
    };
    setChallenge(next);
    setLivenessPassed(false);
    setStatusText(next.instruction);
  };

  // Enrollment manual shot capture
  const captureEnrollShot = async () => {
    if (!videoRef.current || extracting) return;
    setEnrollError('');
    setExtracting(true);
    try {
      const extracted = await extractFaceDescriptor(videoRef.current);
      if (!extracted) {
        setEnrollError('No clear face detected. Ensure good lighting and look towards the camera.');
        return;
      }
      const preview = captureVideoSnapshot(videoRef.current, 360);
      const next = [...enrollShots, { descriptor: extracted.descriptor, preview }];
      setEnrollShots(next);
      if (next.length < 3) {
        setStatusText(ENROLL_PROMPTS[next.length]);
      } else {
        setStatusText('All 3 Face ID angles captured! Ready to save.');
      }
    } catch (err) {
      setEnrollError(err.message || 'Failed to capture face scan.');
    } finally {
      setExtracting(false);
    }
  };

  // Fallback photo upload enrollment for managers
  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEnrollError('');
    setExtracting(true);
    try {
      await loadFaceModels();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read image file'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Invalid image file'));
        el.src = dataUrl;
      });
      const extracted = await extractFaceDescriptor(img);
      if (!extracted) {
        setEnrollError('No clear face detected in the uploaded photo. Use a front-facing portrait photo.');
        return;
      }
      // Resize to reasonable JPEG preview
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 360 / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const preview = canvas.toDataURL('image/jpeg', 0.85);

      const next = [...enrollShots, { descriptor: extracted.descriptor, preview }].slice(0, 3);
      setEnrollShots(next);
      setStatusText(`Photo added (${next.length}/3). You can save now or add more angles.`);
    } catch (err) {
      setEnrollError(err.message || 'Could not process photo.');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const finishEnroll = () => {
    if (enrollShots.length === 0) return;
    onCaptured?.({
      descriptors: enrollShots.map((s) => s.descriptor),
      photoDataUrl: enrollShots[0].preview,
    });
  };

  return (
    <div className="w-full space-y-3">
      {/* Camera viewport */}
      <div className="relative w-full aspect-[4/3] max-h-[380px] bg-slate-950 rounded-2xl overflow-hidden shadow-inner border border-slate-800">
        {cameraError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
            <AlertTriangle className="w-10 h-10 text-amber-400 mb-3" />
            <p className="font-semibold text-sm mb-1">Camera Not Available</p>
            <p className="text-xs text-slate-300 max-w-xs">{cameraError}</p>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover -scale-x-100"
            />

            {/* Face guide oval overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`relative w-48 h-60 sm:w-52 sm:h-64 rounded-[50%] border-[3px] transition-colors duration-200 overflow-hidden ${
                  livenessPassed
                    ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]'
                    : faceDetected
                    ? 'border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.5)]'
                    : 'border-amber-400/80 border-dashed shadow-[0_0_0_9999px_rgba(2,6,23,0.58)]'
                }`}
              >
                {cameraReady && !livenessPassed && (
                  <div className="animate-scanline absolute inset-x-0 h-12 bg-gradient-to-b from-transparent via-emerald-400/30 to-transparent" />
                )}
              </div>
            </div>

            {/* Top badges */}
            <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold backdrop-blur-md ${
                  faceDetected
                    ? 'bg-emerald-500/85 text-white'
                    : 'bg-slate-900/75 text-amber-300'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${faceDetected ? 'bg-white animate-pulse' : 'bg-amber-400'}`} />
                {!modelsReady ? 'Loading AI...' : faceDetected ? 'Face Locked' : 'Align Face'}
              </span>

              {mode === 'verify' && requireLiveness && !livenessPassed && cameraReady && (
                <button
                  type="button"
                  onClick={switchChallenge}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-900/80 text-slate-100 hover:bg-slate-800 backdrop-blur-md cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Switch Check
                </button>
              )}
            </div>

            {/* Bottom live instruction bar */}
            <div className="absolute bottom-3 inset-x-3">
              <div className="bg-slate-900/85 backdrop-blur-md text-white px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 border border-white/10">
                {extracting || busy ? (
                  <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
                ) : livenessPassed ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Eye className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span className="text-xs sm:text-sm font-medium leading-tight">{statusText}</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Mode-specific controls */}
      {mode === 'verify' ? (
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>
              {requireLiveness
                ? `Anti-spoof active: ${challenge.shortLabel}`
                : 'Face ID matching active'}
            </span>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-medium cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {enrollError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {enrollError}
            </div>
          )}

          {/* Thumbnails of captured shots */}
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((idx) => {
              const shot = enrollShots[idx];
              return (
                <div
                  key={idx}
                  className={`relative aspect-[4/3] rounded-xl border-2 overflow-hidden flex items-center justify-center ${
                    shot
                      ? 'border-emerald-500 bg-slate-900'
                      : 'border-dashed border-slate-300 bg-slate-100 text-slate-400'
                  }`}
                >
                  {shot ? (
                    <>
                      <img src={shot.preview} alt={`Scan ${idx + 1}`} className="w-full h-full object-cover" />
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 bg-slate-900/80 rounded-full absolute top-1.5 right-1.5" />
                    </>
                  ) : (
                    <span className="text-[11px] font-semibold">Angle {idx + 1}</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!cameraError && enrollShots.length < 3 && (
              <button
                type="button"
                disabled={!cameraReady || !faceDetected || extracting}
                onClick={captureEnrollShot}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-semibold text-sm transition cursor-pointer"
              >
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                Capture Angle {enrollShots.length + 1}/3
              </button>
            )}

            <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer">
              <Upload className="w-4 h-4" />
              Upload Photo
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
            </label>

            {enrollShots.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setEnrollShots([]);
                  setStatusText(ENROLL_PROMPTS[0]);
                }}
                className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={enrollShots.length === 0 || busy}
              onClick={finishEnroll}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-semibold cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Save Face ID ({enrollShots.length} {enrollShots.length === 1 ? 'sample' : 'samples'})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
