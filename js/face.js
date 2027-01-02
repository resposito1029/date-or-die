// Is there a real, live face in front of the camera? Runs on the phone; no image or measurement leaves it.
// It says "a face that blinked", never whose face. Uses Google's MediaPipe, served from vendor/face.
(() => {
  let loading = null;
  const load = () => {
    loading ??= (async () => {
      const at = (f) => new URL(`vendor/face/${f}`, document.baseURI).href;
      const { FaceLandmarker } = await import(at('vision_bundle.mjs'));
      return FaceLandmarker.createFromOptions(
        { wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') },
        { baseOptions: { modelAssetPath: at('face_landmarker.task'), delegate: 'CPU' }, runningMode: 'VIDEO', outputFaceBlendshapes: true, numFaces: 2 });
    })().catch((err) => { loading = null; throw err; }); // a next try starts fresh
    return loading;
  };

  // How clear is the face? Measured on the face alone, shrunk to 160 pixels wide, in grey.
  // Limits come from sharp and blurred face photos: sharp 0.60 to 0.72, clearly blurred under 0.3.
  const W = 160, EDGE = 5, REACH = 4;
  const pad = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const clarity = (video, { left, right, top, bottom }) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    const H = Math.max(40, Math.min(320, Math.round(W * ((bottom - top) * vh) / ((right - left) * vw))));
    pad.canvas.width = W; pad.canvas.height = H;
    pad.drawImage(video, left * vw, top * vh, (right - left) * vw, (bottom - top) * vh, 0, 0, W, H);
    const { data } = pad.getImageData(0, 0, W, H);
    const grey = new Float32Array(W * H);
    for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2];
    // Judged by the brightest parts, not the average, so skin colour doesn't count as bad light.
    const sorted = grey.slice().sort();
    if (sorted[Math.floor(sorted.length * 0.9)] < 65) return 'dark';
    if (sorted[Math.floor(sorted.length * 0.6)] >= 250) return 'bright'; // 40% burnt out
    // Blur it once more: a sharp picture loses a lot of detail, a blurred one hardly any.
    let detail = 0, lost = 0;
    for (const step of [1, W]) {
      const mean = (i) => { let sum = 0; for (let k = -REACH; k <= REACH; k++) sum += grey[i + k * step]; return sum; };
      for (let y = EDGE; y < H - EDGE; y++) for (let x = EDGE; x < W - EDGE; x++) {
        const i = y * W + x, change = Math.abs(grey[i] - grey[i - step]);
        detail += change;
        lost += Math.max(0, change - Math.abs(mean(i) - mean(i - step)) / (2 * REACH + 1));
      }
    }
    return lost / detail > 0.3 ? 'ok' : 'blurry'; // no detail at all gives NaN, so blurry
  };

  // none: no face. many: more than one. far: too small or cut off. off: not in the middle. ok: one face, well placed.
  const read = ({ faceLandmarks: faces, faceBlendshapes: shapes }, video) => {
    if (!faces.length) return { state: 'none' };
    if (faces.length > 1) return { state: 'many' };
    const xs = faces[0].map((p) => p.x), ys = faces[0].map((p) => p.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // The page shows the middle of the picture, 4 wide by 5 high. Place and size are judged in that part.
    const [vw, vh] = [video.videoWidth, video.videoHeight];
    const shownW = Math.min(1, (vh * 0.8) / vw), shownH = Math.min(1, (vw * 1.25) / vh);
    if ((right - left) / shownW < 0.25 || left < 0 || right > 1 || top < 0 || bottom > 1) return { state: 'far' };
    if (Math.abs((left + right) / 2 - 0.5) / shownW > 0.2 || Math.abs((top + bottom) / 2 - 0.5) / shownH > 0.22) return { state: 'off' };
    const score = Object.fromEntries(shapes[0].categories.map((c) => [c.categoryName, c.score]));
    return { state: 'ok', box: { left, right, top, bottom }, eyes: (score.eyeBlinkLeft + score.eyeBlinkRight) / 2, mouth: score.jawOpen };
  };

  // Resolves on the first frame with open eyes after a blink or an opened mouth that is also clear, so that frame is the selfie.
  // Scores are compared with this person's own resting face. Losing the face starts over.
  const waitForBlink = async (video, { onState, active }) => {
    const model = await load();
    let rest = null, moved = false, frame = -1, unclearSince = 0;
    while (active()) {
      if (video.readyState >= 2 && video.currentTime !== frame) {
        frame = video.currentTime;
        const now = read(model.detectForVideo(video, performance.now()), video);
        const quality = now.state === 'ok' ? clarity(video, now.box) : 'ok';
        // One blurred frame while moving is normal, so only a picture that stays unclear gets a message.
        unclearSince = quality === 'ok' ? 0 : unclearSince || Date.now();
        onState(now.state !== 'ok' ? now.state : unclearSince && Date.now() - unclearSince > 500 ? quality : 'ok');
        if (now.state !== 'ok') { rest = null; moved = false; } else {
          rest = { eyes: Math.min(rest?.eyes ?? 1, now.eyes), mouth: Math.min(rest?.mouth ?? 1, now.mouth) };
          const eyes = now.eyes - rest.eyes, mouth = now.mouth - rest.mouth;
          if (eyes > 0.3 || mouth > 0.3) moved = true;
          else if (moved && quality === 'ok' && eyes < 0.12 && mouth < 0.12) return true;
        }
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    return false;
  };
  window.DOD_FACE = { load, waitForBlink };
})();
