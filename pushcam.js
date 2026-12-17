// Kamera-Zähler für Liegestütze.
// Läuft komplett auf dem iPhone: Die Bilderkennung (MediaPipe Pose, Open Source von Google)
// liegt mit im App-Ordner (vendor/mediapipe) und wird beim ersten Benutzen geladen und
// danach offline aus dem Zwischenspeicher genommen. Kein Bild verlässt das Gerät.
//
// Gezählt wird über den Ellbogenwinkel (Schulter–Ellbogen–Handgelenk) auf der besser
// sichtbaren Körperseite: Arm gestreckt (oben) → gebeugt (unten) → wieder gestreckt = 1.

const BASE = new URL('./vendor/mediapipe', import.meta.url).href;

// Körperpunkte von MediaPipe Pose
const P = { lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24 };

/** Zählt Wiederholungen aus einer Folge von Ellbogenwinkeln (rein rechnerisch, testbar). */
export class RepCounter {
  constructor({ up = 145, down = 105, minRepMs = 450, smooth = 0.45 } = {}) {
    Object.assign(this, { up, down, minRepMs, smooth });
    this.reset();
  }
  reset() {
    this.count = 0;
    this.phase = 'wait'; // wait → up → down → up …
    this.angle = null;
    this.lastRep = -Infinity;
  }
  /** angle in Grad, t in ms. Gibt true zurück, wenn gerade eine Wiederholung fertig wurde. */
  push(angle, t) {
    this.angle = this.angle == null ? angle : this.angle + (angle - this.angle) * this.smooth;
    const a = this.angle;
    if (this.phase === 'wait') { if (a >= this.up) this.phase = 'up'; return false; }
    if (this.phase === 'up') { if (a <= this.down) this.phase = 'down'; return false; }
    if (this.phase === 'down' && a >= this.up) {
      this.phase = 'up';
      if (t - this.lastRep >= this.minRepMs) { this.count++; this.lastRep = t; return true; }
    }
    return false;
  }
  /** 0 = Arme gestreckt, 1 = tief genug unten */
  depth() {
    if (this.angle == null) return 0;
    return Math.max(0, Math.min(1, (this.up + 10 - this.angle) / (this.up + 10 - this.down)));
  }
}

function angleAt(a, b, c) {
  const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (!d) return NaN;
  return (Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180) / Math.PI;
}

let landmarkerPromise = null;
async function loadLandmarker(onStatus) {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      onStatus && onStatus('Bilderkennung wird geladen …');
      const { FilesetResolver, PoseLandmarker } = await import('./vendor/mediapipe/vision_bundle.mjs');
      const fileset = await FilesetResolver.forVisionTasks(BASE);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: `${BASE}/pose_landmarker_lite.task`, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try {
        return await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
      } catch (e) {
        console.warn('GPU nicht verfügbar, nutze CPU', e);
        return PoseLandmarker.createFromOptions(fileset, opts('CPU'));
      }
    })().catch((e) => { landmarkerPromise = null; throw e; });
  }
  return landmarkerPromise;
}

/**
 * Startet Kamera + Erkennung.
 * opts: { video, canvas, facing: 'user'|'environment', onRep(count), onFrame({depth, seen, side}), onStatus(text) }
 */
export async function startCounter(opts) {
  const { video, canvas, onRep, onFrame, onStatus } = opts;
  const counter = new RepCounter();
  let stream = null, raf = 0, stopped = false, lastVideoTime = -1, lastTs = 0;

  const landmarker = await loadLandmarker(onStatus);
  if (stopped) return null;

  onStatus && onStatus('Kamera wird gestartet …');
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: opts.facing || 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  video.muted = true;
  video.setAttribute('playsinline', '');
  await video.play();

  const ctx = canvas.getContext('2d');

  const loop = () => {
    if (stopped) return;
    raf = requestAnimationFrame(loop);
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const W = video.videoWidth, H = video.videoHeight;
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    let ts = performance.now();
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;
    let res;
    try { res = landmarker.detectForVideo(video, ts); } catch (e) { console.warn(e); return; }
    ctx.clearRect(0, 0, W, H);
    const lm = res && res.landmarks && res.landmarks[0];
    if (!lm) { onFrame && onFrame({ seen: false, depth: counter.depth(), phase: counter.phase }); return; }

    const px = (i) => ({ x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility ?? 1 });
    const left = [px(P.lSh), px(P.lEl), px(P.lWr), px(P.lHip)];
    const right = [px(P.rSh), px(P.rEl), px(P.rWr), px(P.rHip)];
    const vis = (s) => s[0].v + s[1].v + s[2].v;
    const side = vis(left) >= vis(right) ? left : right;
    const [sh, el, wr, hip] = side;
    const ok = sh.v > 0.5 && el.v > 0.5 && wr.v > 0.5;

    // Skelett zeichnen
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(4, W / 160);
    ctx.strokeStyle = ok ? '#a3d65c' : 'rgba(255,255,255,.5)';
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(sh.x, sh.y); ctx.lineTo(el.x, el.y); ctx.lineTo(wr.x, wr.y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const p of side) { ctx.beginPath(); ctx.arc(p.x, p.y, ctx.lineWidth * 1.1, 0, Math.PI * 2); ctx.fill(); }

    if (!ok) { onFrame && onFrame({ seen: false, depth: counter.depth(), phase: counter.phase }); return; }

    // Plausibilität: In der Liegestütz-Position zeigt der Arm grob quer zum Oberkörper.
    // Steht man nur herum (Arme hängen am Körper), wird nicht gezählt.
    const torsoArm = hip.v > 0.4 ? angleAt(hip, sh, wr) : 90;
    const elbow = angleAt(sh, el, wr);
    if (!Number.isFinite(elbow)) return;
    if (torsoArm < 35) { onFrame && onFrame({ seen: true, ready: false, depth: counter.depth(), phase: counter.phase }); return; }

    if (counter.push(elbow, ts) && onRep) onRep(counter.count);
    onFrame && onFrame({ seen: true, ready: true, depth: counter.depth(), phase: counter.phase, angle: counter.angle });
  };
  raf = requestAnimationFrame(loop);
  onStatus && onStatus('');

  return {
    counter,
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      try { video.pause(); } catch (e) { /* egal */ }
      video.srcObject = null;
    },
    setCount(n) { counter.count = Math.max(0, n); },
  };
}

/** Lädt die Bilderkennung schon vorab (z. B. beim Öffnen der Seite), ohne Kamera. */
export function preload() { return loadLandmarker().then(() => true, () => false); }
