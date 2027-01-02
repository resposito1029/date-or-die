// Replaces the camera with a drawn face, so the browser test can blink. drawFace({ eyes: 0 }) closes the eyes.
(() => {
  const c = document.createElement('canvas'); c.width = c.height = 640;
  const x = c.getContext('2d');
  let look = {};
  const oval = (a, b, w, h, f) => { x.fillStyle = f; x.beginPath(); x.ellipse(a, b, w, h, 0, 0, 7); x.fill(); };
  const face = ({ eyes = 1, mouth = 0 }) => {
    oval(320, 290, 165, 215, '#3a2518'); x.fillStyle = '#c99578'; x.fillRect(265, 440, 110, 150); oval(320, 640, 230, 110, '#334');
    const skin = x.createRadialGradient(300, 300, 20, 320, 330, 210); skin.addColorStop(0, '#ecc0a4'); skin.addColorStop(1, '#c08a6c'); oval(320, 330, 135, 180, skin);
    for (const side of [-1, 1]) {
      const e = 320 + side * 55;
      x.strokeStyle = '#3a2518'; x.lineWidth = 9; x.beginPath(); x.moveTo(e - 28, 268); x.quadraticCurveTo(e, 252, e + 28, 268); x.stroke();
      if (eyes) { oval(e, 300, 25, 12, '#fff'); oval(e, 300, 10, 10, '#4a3020'); oval(e, 300, 5, 5, '#000'); }
      x.lineWidth = 4; x.beginPath(); x.moveTo(e - 26, 300); x.quadraticCurveTo(e, eyes ? 278 : 310, e + 26, 300); x.stroke();
    }
    x.strokeStyle = '#a87358'; x.lineWidth = 5; x.beginPath(); x.moveTo(312, 310); x.lineTo(302, 372); x.quadraticCurveTo(320, 388, 338, 372); x.stroke();
    oval(320, 425 + mouth * 8, 46, 13 + mouth * 22, '#b0554f'); oval(320, 425 + mouth * 8, 36, 2 + mouth * 18, '#501818');
  };
  const draw = () => {
    x.resetTransform(); x.filter = 'none'; x.fillStyle = look.blocked ? '#000' : '#778899'; x.fillRect(0, 0, 640, 640);
    if (look.blocked) return;
    const size = look.two ? 0.5 : look.size ?? 1;
    x.filter = `blur(${look.blur ?? 0}px) brightness(${look.light ?? 1})`;
    for (const at of look.two ? [0, 320] : [320 - 320 * size + (look.side ?? 0)]) { x.setTransform(size, 0, 0, size, at, 320 - 320 * size); face(look); }
  };
  setInterval(draw, 40); // keeps frames coming, like a camera
  window.drawFace = (next) => { look = next; draw(); };
  navigator.mediaDevices.getUserMedia = async () => c.captureStream(25);
})();
