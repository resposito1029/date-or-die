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

  // none: no face. many: more than one. far: too small or cut off. ok: one clear face.
  const read = ({ faceLandmarks: faces, faceBlendshapes: shapes }) => {
    if (!faces.length) return { state: 'none' };
    if (faces.length > 1) return { state: 'many' };
    const xs = faces[0].map((p) => p.x), ys = faces[0].map((p) => p.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (right - left < 0.18 || left < 0 || right > 1 || top < 0 || bottom > 1) return { state: 'far' };
    const score = Object.fromEntries(shapes[0].categories.map((c) => [c.categoryName, c.score]));
    return { state: 'ok', eyes: (score.eyeBlinkLeft + score.eyeBlinkRight) / 2, mouth: score.jawOpen };
  };

  // Resolves on the first frame with open eyes after a blink or an opened mouth, so that frame is the selfie.
  // Scores are compared with this person's own resting face. Losing the face starts over.
  const waitForBlink = async (video, { onState, active }) => {
    const model = await load();
    let rest = null, moved = false, frame = -1;
    while (active()) {
      if (video.readyState >= 2 && video.currentTime !== frame) {
        frame = video.currentTime;
        const now = read(model.detectForVideo(video, performance.now()));
        onState(now.state);
        if (now.state !== 'ok') { rest = null; moved = false; } else {
          rest = { eyes: Math.min(rest?.eyes ?? 1, now.eyes), mouth: Math.min(rest?.mouth ?? 1, now.mouth) };
          const eyes = now.eyes - rest.eyes, mouth = now.mouth - rest.mouth;
          if (eyes > 0.3 || mouth > 0.3) moved = true;
          else if (moved && eyes < 0.12 && mouth < 0.12) return true;
        }
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    return false;
  };
  window.DOD_FACE = { load, waitForBlink };
})();
