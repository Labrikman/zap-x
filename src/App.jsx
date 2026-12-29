import React, { useState, useEffect, useRef, useCallback } from 'react';
import SampleBankBar from './components/SampleBankBar';
// ==========================================
// 1. UTILITAIRES MUSICAUX & PITCH DETECTION
// ==========================================

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const BASE_PITCH_OPTIONS = [
  { label: 'AUTO (A4 / 440)', freq: 440 },
  { label: 'C3 (130.8 Hz)', freq: 130.81 },
  { label: 'E3 (164.8 Hz)', freq: 164.81 },
  { label: 'A3 (220.0 Hz)', freq: 220.0 },
  { label: 'C4 (261.6 Hz)', freq: 261.63 },
  { label: 'A4 (440.0 Hz)', freq: 440.0 },
];

const TEST_NOTES = [
  { name: 'E2', freq: 82.41 },
  { name: 'A2', freq: 110.0 },
  { name: 'D3', freq: 146.83 },
  { name: 'G3', freq: 196.0 },
  { name: 'B3', freq: 246.94 },
  { name: 'E4', freq: 329.63 },
  { name: 'A4', freq: 440.0 },
];

function freqToNoteName(freq) {
  if (!freq || freq <= 0) return '---';
  const noteNum = 12 * (Math.log(freq / 440) / Math.log(2));
  const midi = Math.round(noteNum) + 69;
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function getRMS(buffer) {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i] * buffer[i];
  }
  return Math.sqrt(sum / buffer.length);
}

// Autocorrélation optimisée pour guitare monophonique (70Hz - 1300Hz)
function autoCorrelate(buffer, sampleRate) {
  const SIZE = buffer.length;
  const rms = getRMS(buffer);
  if (rms < 0.015) return -1;

  let r1 = 0;
  let r2 = SIZE - 1;
  const thres = 0.2;

  for (let i = 0; i < SIZE / 2; i++) {
    if (Math.abs(buffer[i]) < thres) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < SIZE / 2; i++) {
    if (Math.abs(buffer[SIZE - i]) < thres) {
      r2 = SIZE - i;
      break;
    }
  }

  const trimmed = buffer.slice(r1, r2);
  const newSize = trimmed.length;
  if (newSize < 32) return -1;

  const c = new Float32Array(newSize);
  for (let i = 0; i < newSize; i++) {
    let sum = 0;
    for (let j = 0; j < newSize - i; j++) {
      sum += trimmed[j] * trimmed[j + i];
    }
    c[i] = sum;
  }

  let d = 0;
  while (d < newSize - 1 && c[d] > c[d + 1]) d++;

  let maxVal = -1;
  let maxPos = -1;
  for (let i = d; i < newSize; i++) {
    if (c[i] > maxVal) {
      maxVal = c[i];
      maxPos = i;
    }
  }

  if (maxPos <= 0) return -1;
  const freq = sampleRate / maxPos;
  return freq > 70 && freq < 1300 ? freq : -1;
}

// Génère un son de "Laser / Zap Électrique" synthétique par défaut
function createDefaultLaserBuffer(audioCtx) {
  const sampleRate = audioCtx.sampleRate;
  const duration = 0.45;
  const length = Math.floor(sampleRate * duration);
  const buffer = audioCtx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const progress = t / duration;
    // Glissando descendant de type laser sci-fi centré autour de A4 (440Hz)
    const freq = 1320 * Math.pow(0.18, progress) + 60 * Math.sin(t * 95);
    phase += (2 * Math.PI * freq) / sampleRate;

    // Forme d'onde agressive (dent de scie + sinus + légère saturation)
    const raw = 0.6 * Math.sin(phase) + 0.4 * ((phase / Math.PI) % 2 - 1);
    const env = Math.pow(1 - progress, 1.4);
    data[i] = Math.max(-1, Math.min(1, raw * 1.4)) * env * 0.7;
  }
  return buffer;
}

// ==========================================
// 2. COMPOSANT POTARD PIXEL-ART
// ==========================================

function PixelKnob({ label, value, min, max, step = 0.01, unit = '', displayValue, onChange, accent = '#00f5d4' }) {
  const draggingRef = useRef(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);

  const normalized = (value - min) / (max - min);
  const angle = -135 + normalized * 270;

  const handlePointerDown = (e) => {
    e.preventDefault();
    draggingRef.current = true;
    startYRef.current = e.clientY;
    startValRef.current = value;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    const deltaY = startYRef.current - e.clientY;
    const sensitivity = (max - min) / 140;
    let nextVal = startValRef.current + deltaY * sensitivity;
    nextVal = Math.max(min, Math.min(max, nextVal));
    if (step) {
      nextVal = Math.round(nextVal / step) * step;
    }
    onChange(nextVal);
  };

  const handlePointerUp = (e) => {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore si déjà relâché
    }
  };

  return (
    <div className="zapx-knob-wrap">
      <div className="zapx-knob-label">{label}</div>
      <div
        className="zapx-knob-outer"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title={`${label}: ${displayValue ?? value}${unit}`}
      >
        <div
          className="zapx-knob-cap"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <div className="zapx-knob-notch" style={{ backgroundColor: accent }} />
        </div>
      </div>
      <div className="zapx-knob-val" style={{ color: accent }}>
        {displayValue !== undefined ? displayValue : value}
        {unit}
      </div>
    </div>
  );
}
function playGranularPitchShifted({
  ctx,
  buffer,
  destination,
  pitchRatio,
  startTime = ctx.currentTime,
  durationSec = buffer.duration,
  loop = false,
  grainSizeSec = 0.055,
  overlap = 0.5,
}) {
  const clampedRatio = Math.max(0.25, Math.min(4.0, pitchRatio));
  const hopSec = Math.max(0.015, grainSizeSec * (1 - overlap));
  const activeSources = [];

  const schedulePass = (passStart, passDuration) => {
    const grainCount = Math.max(1, Math.ceil(passDuration / hopSec));

    for (let i = 0; i < grainCount; i++) {
      const grainOffsetInPass = i * hopSec;
      const grainStart = passStart + grainOffsetInPass;
      const remaining = passDuration - grainOffsetInPass;
      const len = Math.min(grainSizeSec, Math.max(0.02, remaining));

      // Curseur dans le buffer : avance à vitesse réelle (1x), borné au buffer
      const readPos = (grainOffsetInPass % buffer.duration);
      const maxReadable = Math.max(0.01, (buffer.duration - readPos) / clampedRatio);
      const grainDur = Math.min(len, maxReadable);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = clampedRatio;

      const grainGain = ctx.createGain();
      const fade = Math.min(0.012, grainDur * 0.35);
      grainGain.gain.setValueAtTime(0.0001, grainStart);
      grainGain.gain.linearRampToValueAtTime(1, grainStart + fade);
      grainGain.gain.setValueAtTime(1, Math.max(grainStart + fade, grainStart + grainDur - fade));
      grainGain.gain.linearRampToValueAtTime(0.0001, grainStart + grainDur);

      src.connect(grainGain);
      grainGain.connect(destination);

      src.start(grainStart, readPos, grainDur * clampedRatio);
      activeSources.push(src);
    }
  };

  if (!loop) {
    schedulePass(startTime, durationSec);
    return {
      stop: () => {
        activeSources.forEach((s) => {
          try { s.stop(); } catch {}
        });
      },
    };
  }

  // Mode Freeze en boucle sans accélération
  let loopTimer = null;
  let stopped = false;

  const runLoop = (nextStart) => {
    if (stopped) return;
    schedulePass(nextStart, durationSec);
    const msUntilNext = Math.max(40, (nextStart + durationSec - ctx.currentTime - 0.04) * 1000);
    loopTimer = setTimeout(() => runLoop(nextStart + durationSec), msUntilNext);
  };

  runLoop(startTime);

  return {
    stop: () => {
      stopped = true;
      if (loopTimer) clearTimeout(loopTimer);
      activeSources.forEach((s) => {
        try { s.stop(); } catch {}
      });
    },
  };
}


// ==========================================
// 3. COMPOSANT PRINCIPAL : ZAP-X
// ==========================================

export default function App() {
  // États des paramètres de la pédale
  const [bypassed, setBypassed] = useState(false); // false = ON (actif)
  const [isFrozen, setIsFrozen] = useState(false);
  const [mix, setMix] = useState(0.75); // 0 à 1 (Dry / Wet)
  const [delay, setDelay] = useState(0.0); // 0 à 3.0s
  const [lengthMult, setLengthMult] = useState(1.0); // 0.1 à 2.0
  const [pitchSemi, setPitchSemi] = useState(0); // -12 à +12 demi-tons

  // États audio & sample
  const [sampleName, setSampleName] = useState('SYNTH_ZAP.WAV');
  const [basePitchFreq, setBasePitchFreq] = useState(440);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState('');
  const [detectedFreq, setDetectedFreq] = useState(0);
  const [lastTriggeredFreq, setLastTriggeredFreq] = useState(440);
  const [isTriggeredFlash, setIsTriggeredFlash] = useState(false);
  const [sampleStart, setSampleStart] = useState(0); // 0 à 0.95 (pourcentage du début)
  const [sampleEnd, setSampleEnd] = useState(1);     // 0.05 à 1.0 (pourcentage de la fin)
  // Progression de l'appui long (1s pour Freeze)
  const [holdProgress, setHoldProgress] = useState(0);

  // Références Audio API
  const audioCtxRef = useRef(null);
  const sampleBufferRef = useRef(null);
  const wetGainRef = useRef(null);
  const dryGainRef = useRef(null);
  const analyserRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(null);
  const lastRmsRef = useRef(0);
  const lastTriggerTimeRef = useRef(0);
  const freezeSourceRef = useRef(null);
  const freezeGainRef = useRef(null);

  const [followNote, setFollowNote] = useState(false);

  const followActiveRef = useRef(false);
  const followTimerRef = useRef(null);
  const followFreqRef = useRef(0);
  const lastSignalTimeRef = useRef(0);

  // Refs pour éviter les closures obsolètes dans requestAnimationFrame
  const paramsRef = useRef({
  bypassed,
  isFrozen,
  mix,
  delay,
  lengthMult,
  pitchSemi,
  basePitchFreq,
  lastTriggeredFreq,
  sampleStart,
  sampleEnd,
});

useEffect(() => {
  paramsRef.current = {
    bypassed,
    isFrozen,
    mix,
    delay,
    lengthMult,
    pitchSemi,
    basePitchFreq,
    lastTriggeredFreq,
    sampleStart,
    sampleEnd,
  };
}, [bypassed, isFrozen, mix, delay, lengthMult, pitchSemi, basePitchFreq, lastTriggeredFreq, sampleStart, sampleEnd]);

  // Refs pour le footswitch 1s
  const holdTimerRef = useRef(null);
  const holdRafRef = useRef(null);
  const holdStartRef = useRef(0);
  const isLongPressRef = useRef(false);

  // Initialisation paresseuse de l'AudioContext
  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      dryGain.gain.value = bypassed ? 1 : 1 - mix;
      wetGain.gain.value = bypassed ? 0 : mix;

      dryGain.connect(ctx.destination);
      wetGain.connect(ctx.destination);

      dryGainRef.current = dryGain;
      wetGainRef.current = wetGain;

      // Génère le sample laser par défaut
      sampleBufferRef.current = createDefaultLaserBuffer(ctx);
    }

    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, [bypassed, mix]);

  // Met à jour le mix Dry/Wet et le Bypass en temps réel
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || !dryGainRef.current || !wetGainRef.current) return;
    const now = ctx.currentTime;
    const targetDry = bypassed ? 1 : 1 - mix;
    const targetWet = bypassed ? 0 : mix;
    dryGainRef.current.gain.setTargetAtTime(targetDry, now, 0.015);
    wetGainRef.current.gain.setTargetAtTime(targetWet, now, 0.015);
  }, [bypassed, mix]);

  // Déclenchement du sample avec pitch-tracking, délai et longueur
  const triggerSample = useCallback((freq, forcePlay = false) => {
    const ctx = ensureAudioContext();
    const buffer = sampleBufferRef.current;
    const p = paramsRef.current;

    if (!buffer || (p.bypassed && !forcePlay)) return;

    const targetFreq = freq > 0 ? freq : p.lastTriggeredFreq;
    if (freq > 0) {
      setDetectedFreq(freq);
      setLastTriggeredFreq(freq);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    // Calcul du pitch shifting : ratio guitare/base + offset potard (en demi-tons)
    const trackingRatio = targetFreq / (p.basePitchFreq || 440);
    const knobRatio = Math.pow(2, p.pitchSemi / 12);
    const pitchRatio = trackingRatio * knobRatio;

    const startOffset = buffer.duration * p.sampleStart;
const endOffset = buffer.duration * Math.max(p.sampleStart + 0.02, p.sampleEnd);
const sliceDuration = Math.max(0.03, endOffset - startOffset);

const startTime = ctx.currentTime + p.delay;
const duration = Math.max(0.05, sliceDuration * p.lengthMult);

envGain.gain.setValueAtTime(0.001, startTime);
envGain.gain.linearRampToValueAtTime(1.0, startTime + 0.01);
envGain.gain.setValueAtTime(1.0, Math.max(startTime + 0.01, startTime + duration - 0.025));
envGain.gain.linearRampToValueAtTime(0.0001, startTime + duration);

source.connect(envGain);
envGain.connect(wetGainRef.current || ctx.destination);

source.start(startTime, startOffset, duration);

    playGranularPitchShifted({
      ctx,
      buffer,
      destination: envGain,
      pitchRatio,
      startTime,
      durationSec: duration,
    });

    source.connect(envGain);
    envGain.connect(wetGainRef.current || ctx.destination);

    source.start(startTime);
    source.stop(startTime + duration + 0.03);

    // Flash visuel de déclenchement
    setIsTriggeredFlash(true);
    setTimeout(() => setIsTriggeredFlash(false), 120);
  }, [ensureAudioContext]);

  const stopFollowLoop = useCallback(() => {
    followActiveRef.current = false;
    followFreqRef.current = 0;
    if (followTimerRef.current) {
      clearTimeout(followTimerRef.current);
      followTimerRef.current = null;
    }
  }, []);

  const startOrUpdateFollow = useCallback((freq) => {
    const p = paramsRef.current;
    if (!p.followNote || p.bypassed || p.isFrozen || freq <= 0) return;

    lastSignalTimeRef.current = performance.now();
    followFreqRef.current = freq;

    if (followActiveRef.current) return;
    followActiveRef.current = true;

    const step = () => {
      const cur = paramsRef.current;
      const elapsedSilence = performance.now() - lastSignalTimeRef.current;

      // Si la note s'arrête (plus de signal > 220ms), on coupe la répétition
      if (!cur.followNote || cur.bypassed || cur.isFrozen || elapsedSilence > 220) {
        stopFollowLoop();
        return;
      }

      const activeFreq = followFreqRef.current || cur.lastTriggeredFreq || 440;
      triggerSample(activeFreq);

      const bufDur = sampleBufferRef.current?.duration || 0.45;
      const intervalMs = Math.max(90, Math.min(1200, bufDur * cur.lengthMult * 1000));
      followTimerRef.current = setTimeout(step, intervalMs);
    };

    step();
  }, [stopFollowLoop, triggerSample]);


  // Gestion du mode FREEZE (boucle continue sur la dernière note détectée)
  const startFreeze = useCallback(() => {
    const ctx = ensureAudioContext();
    const buffer = sampleBufferRef.current;
    if (!buffer) return;

    if (freezeSourceRef.current) {
      try {
        freezeSourceRef.current.stop();
      } catch {
        // ignore
      }
    }

    const p = paramsRef.current;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
const startOffset = buffer.duration * p.sampleStart;
const endOffset = buffer.duration * Math.max(p.sampleStart + 0.02, p.sampleEnd);
source.loopStart = startOffset;
source.loopEnd = endOffset;
    const trackingRatio = (p.lastTriggeredFreq || 440) / (p.basePitchFreq || 440);
    const knobRatio = Math.pow(2, p.pitchSemi / 12);
    source.playbackRate.value = Math.max(0.2, Math.min(4.0, trackingRatio * knobRatio));

    const envGain = ctx.createGain();
    envGain.gain.setValueAtTime(0.01, ctx.currentTime);
    envGain.gain.linearRampToValueAtTime(0.95, ctx.currentTime + 0.03);

    source.connect(envGain);
    envGain.connect(wetGainRef.current || ctx.destination);
source.start(0, startOffset);

    freezeSourceRef.current = source;
    freezeGainRef.current = envGain;
    setIsFrozen(true);
  }, [ensureAudioContext]);

  const stopFreeze = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (freezeGainRef.current && ctx) {
      const now = ctx.currentTime;
      freezeGainRef.current.gain.setTargetAtTime(0.0001, now, 0.04);
    }
    if (freezeSourceRef.current && ctx) {
      const src = freezeSourceRef.current;
      setTimeout(() => {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }, 150);
    }
    freezeSourceRef.current = null;
    freezeGainRef.current = null;
    setIsFrozen(false);
  }, []);

  // Import d'un sample audio utilisateur (.wav, .mp3, .ogg)
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const ctx = ensureAudioContext();
      const arrayBuffer = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      sampleBufferRef.current = decoded;
      setSampleName(file.name.toUpperCase().slice(0, 18));
    } catch {
      setSampleName('ERR_FORMAT');
    }
  };

  // Boucle de détection guitare (RMS onset + autocorrélation)
  const startDetectionLoop = useCallback(() => {
    const analyser = analyserRef.current;
    const ctx = audioCtxRef.current;
    if (!analyser || !ctx) return;

    const buffer = new Float32Array(analyser.fftSize);

    const loop = () => {
      if (!analyserRef.current) return;
      analyser.getFloatTimeDomainData(buffer);

      const rms = getRMS(buffer);
      const now = performance.now();

      // Détection d'attaque (Onset) avec cooldown de 110ms
      const isOnset = rms > 0.035 && rms > lastRmsRef.current * 1.65 && now - lastTriggerTimeRef.current > 110;
      lastRmsRef.current = rms * 0.8 + lastRmsRef.current * 0.2;

    if (rms > 0.02) {
      const freq = autoCorrelate(buffer, ctx.sampleRate);
      if (freq > 0) {
        setDetectedFreq(freq);
        lastSignalTimeRef.current = now;

        if (!paramsRef.current.bypassed && !paramsRef.current.isFrozen) {
          if (paramsRef.current.followNote) {
            startOrUpdateFollow(freq);
          } else if (isOnset) {
            lastTriggerTimeRef.current = now;
            triggerSample(freq);
          }
        }
      }
    } else if (followActiveRef.current && now - lastSignalTimeRef.current > 220) {
      stopFollowLoop();
    }


      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  }, [triggerSample]);

  useEffect(() => {
    if (bypassed || isFrozen || !followNote) {
      stopFollowLoop();
    }
  }, [bypassed, isFrozen, followNote, stopFollowLoop]);

  // Activation / désactivation de l'entrée guitare (Micro / Interface Audio)
  const toggleMicInput = async () => {
    if (micActive) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      analyserRef.current = null;
      setMicActive(false);
      return;
    }

    setMicError('');
    try {
      const ctx = ensureAudioContext();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      micStreamRef.current = stream;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;

      source.connect(analyser);
      // Route le signal guitare direct vers la sortie Dry
      source.connect(dryGainRef.current);

      analyserRef.current = analyser;
      setMicActive(true);
      startDetectionLoop();
    } catch {
      setMicError('MIC REFUSÉ');
    }
  };

  // Nettoyage à la fermeture
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Gestion du footswitch (clic court = bypass, appui long 1s = FREEZE)
  const handleSwitchDown = (e) => {
    e.preventDefault();
    ensureAudioContext();
    isLongPressRef.current = false;
    holdStartRef.current = performance.now();

    const animateHold = () => {
      const elapsed = performance.now() - holdStartRef.current;
      const pct = Math.min(100, (elapsed / 1000) * 100);
      setHoldProgress(pct);
      if (pct < 100) {
        holdRafRef.current = requestAnimationFrame(animateHold);
      }
    };
    holdRafRef.current = requestAnimationFrame(animateHold);

    holdTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setHoldProgress(100);
      startFreeze();
    }, 1000);
  };

  const handleSwitchUp = (e) => {
    e.preventDefault();
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setHoldProgress(0);

    if (isLongPressRef.current) {
      stopFreeze();
    } else {
      setBypassed((prev) => !prev);
    }
  };

  // Détermine la couleur de la LED
  const ledClass = isFrozen
    ? 'led-freeze'
    : bypassed
    ? 'led-off'
    : isTriggeredFlash
    ? 'led-flash'
    : 'led-on';

  return (
    <div className="zapx-studio">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');
      `}</style>
      <div className="zapx-pedal-shell">
        {/* Jacks audio décoratifs */}
        <div className="zapx-jack zapx-jack-in" />
        <div className="zapx-jack zapx-jack-out" />
        <div className="zapx-jack-label zapx-jack-label-out">OUT</div>
        <div className="zapx-jack-label zapx-jack-label-in">IN</div>

        {/* En-tête + LED */}
        <div className="zapx-header">
          <div>
            <div className="zapx-title">ZAP-X</div>
            <div className="zapx-subtitle">PITCH SAMPLE TRIGGER</div>
          </div>
          <div className="zapx-led-box">
            <div className={`zapx-led ${ledClass}`} />
            <div className="zapx-led-txt">
              {isFrozen ? 'FREEZE' : bypassed ? 'BYPASS' : 'ACTIVE'}
            </div>
          </div>
        </div>

        {/* 4 Potards principaux */}
        <div className="zapx-knobs-grid">
          <PixelKnob
            label="MIX"
            value={mix}
            min={0}
            max={1}
            step={0.01}
            unit="%"
            displayValue={Math.round(mix * 100)}
            onChange={setMix}
            accent="#00f5d4"
          />
          <PixelKnob
            label="DELAY"
            value={delay}
            min={0}
            max={3.0}
            step={0.05}
            unit="s"
            displayValue={delay.toFixed(2)}
            onChange={setDelay}
            accent="#ffbe0b"
          />
          <PixelKnob
            label="LENGTH"
            value={lengthMult}
            min={0.1}
            max={2.0}
            step={0.05}
            unit="%"
            displayValue={Math.round(lengthMult * 100)}
            onChange={setLengthMult}
            accent="#00bbf9"
          />
          <PixelKnob
            label="PITCH"
            value={pitchSemi}
            min={-12}
            max={12}
            step={1}
            unit="st"
            displayValue={pitchSemi > 0 ? `+${pitchSemi}` : pitchSemi}
            onChange={setPitchSemi}
            accent="#ff006e"
          />
        </div>

        {/* Écran d'info Sample & Pitch Tracking */}
        <div className="zapx-screen">
          <div className="zapx-screen-row">
            <span className="zapx-sample-name">{sampleName}</span>
            <span className="zapx-pitch-readout">
              {freqToNoteName(detectedFreq)} {detectedFreq > 0 ? `${Math.round(detectedFreq)}Hz` : ''}
            </span>
          </div>

          <div className="zapx-btn-row">
            <label className="zapx-btn">
              IMPORT WAV/MP3
              <input
                type="file"
                accept="audio/wav,audio/mpeg,audio/ogg"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
              />
            </label>
            <button
              type="button"
              className={`zapx-btn ${micActive ? 'zapx-btn-active' : ''}`}
              onClick={toggleMicInput}
            >
              {micActive ? 'GUITAR ON' : 'GUITAR IN'}
            </button>
          </div>
          <div
  style={{
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px',
    marginTop: '6px',
    padding: '8px',
    background: '#11131f',
    border: '2px solid #2b304d',
  }}
>
  <PixelKnob
    label="START"
    value={sampleStart}
    min={0}
    max={0.95}
    step={0.01}
    unit="%"
    displayValue={Math.round(sampleStart * 100)}
    onChange={(val) => {
      setSampleStart(val);
      if (val >= sampleEnd - 0.05) {
        setSampleEnd(Math.min(1, val + 0.05));
      }
    }}
    accent="#4cc9f0"
  />
  <PixelKnob
    label="END"
    value={sampleEnd}
    min={0.05}
    max={1}
    step={0.01}
    unit="%"
    displayValue={Math.round(sampleEnd * 100)}
    onChange={(val) => {
      setSampleEnd(val);
      if (val <= sampleStart + 0.05) {
        setSampleStart(Math.max(0, val - 0.05));
      }
    }}
    accent="#f72585"
  />
</div>
          <button
            type="button"
            className={`zapx-btn ${followNote ? 'zapx-btn-active' : ''}`}
            onClick={() => setFollowNote((prev) => !prev)}
          >
            {followNote ? 'FOLLOW ON' : 'FOLLOW OFF'}
          </button>

          <select
            className="zapx-select"
            value={basePitchFreq}
            onChange={(e) => setBasePitchFreq(Number(e.target.value))}
          >
            {BASE_PITCH_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.freq}>
                BASE: {opt.label}
              </option>
            ))}
          </select>

          {micError && <div className="zapx-err">{micError}</div>}

          {/* Clavier de test guitare pour essayer sans instrument */}
          <div style={{ fontSize: '6px', color: '#7c85a6', marginTop: '2px' }}>
            TEST TRIGGER (GUITAR NOTES):
          </div>
          <div className="zapx-test-bar">
            {TEST_NOTES.map((n) => (
              <button
                key={n.name}
                type="button"
                className="zapx-note-key"
                onPointerDown={(e) => {
                  e.preventDefault();
                  triggerSample(n.freq, true);
                }}
              >
                {n.name}
              </button>
            ))}
          </div>
        </div>

        {/* Footswitch tactile (Clic = ON/OFF, Appui 1s = FREEZE) */}
        <div className="zapx-footswitch-wrap">
          <div
            className={`zapx-footswitch ${isFrozen ? 'zapx-footswitch-frozen' : ''}`}
            onPointerDown={handleSwitchDown}
            onPointerUp={handleSwitchUp}
            onPointerLeave={() => {
              if (holdTimerRef.current) {
                clearTimeout(holdTimerRef.current);
                holdTimerRef.current = null;
              }
              if (holdRafRef.current) {
                cancelAnimationFrame(holdRafRef.current);
                holdRafRef.current = null;
              }
              setHoldProgress(0);
              if (isLongPressRef.current) stopFreeze();
            }}
          >
            <div className="zapx-switch-title">
              {isFrozen ? 'FREEZE LOCK' : bypassed ? 'ENGAGE' : 'BYPASS'}
            </div>
            <div className="zapx-switch-hint">
              TAP: ON/OFF • HOLD 1S: FREEZE
            </div>
            <div
              className="zapx-hold-bar"
              style={{ width: `${holdProgress}%` }}
            />
          </div>
        </div>
      </div>

    </div>
  );
}