/* =========================================================
   FONDO: remolino de "pintura" pixelado (WebGL)
   Inspirado en el estilo de Balatro, shader propio.
   ========================================================= */

const BG = (() => {
  const cv = document.getElementById("bg");
  const gl = cv.getContext("webgl", { antialias: false, premultipliedAlpha: false });

  const PALETTES = {
    felt:   [[0.05, 0.20, 0.15], [0.10, 0.42, 0.30], [0.30, 0.66, 0.52]],
    allin:  [[0.22, 0.05, 0.06], [0.62, 0.16, 0.14], [0.95, 0.62, 0.20]],
    win:    [[0.07, 0.18, 0.22], [0.10, 0.45, 0.48], [0.92, 0.76, 0.30]],
    menu:   [[0.06, 0.16, 0.14], [0.12, 0.38, 0.30], [0.55, 0.20, 0.22]]
  };
  let cur = PALETTES.menu.map(c => c.slice());
  let target = PALETTES.menu;
  let spin = 1, spinTarget = 1;

  if (!gl) {
    cv.style.background = "radial-gradient(#1b6b4f, #0b2a20)";
    return { set() {}, pulse() {} };
  }

  const vs = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
  const fs = `
precision mediump float;
uniform vec2 res;
uniform float t;
uniform float spin;
uniform vec3 c1, c2, c3;

void main(){
  float px = max(2.0, floor(res.y / 260.0));          // tamaño de "píxel"
  vec2 fc = floor(gl_FragCoord.xy / px) * px + px * 0.5;
  vec2 uv = (fc - 0.5 * res) / res.y;

  // remolino en coordenadas polares: más fuerte en el centro
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  a += spin * (2.2 * exp(-r * 1.6)) + t * 0.035 * spin;
  vec2 p = r * vec2(cos(a), sin(a)) * 3.2;

  // deformación iterativa del dominio (efecto pintura)
  for (int i = 1; i < 7; i++) {
    float fi = float(i);
    p += vec2(
      0.55 / fi * sin(fi * p.y * 1.3 + t * 0.21 + fi * 1.7),
      0.55 / fi * cos(fi * p.x * 1.1 - t * 0.17 + fi * 0.9)
    );
  }

  float v = 0.5 + 0.5 * sin(p.x * 1.6 + p.y * 1.2);
  float w = 0.5 + 0.5 * sin(p.x * 0.9 - p.y * 2.1 + t * 0.1);

  // bandas "posterizadas" con bordes suaves
  float b1 = smoothstep(0.42, 0.50, v);
  float b2 = smoothstep(0.80, 0.88, v * (0.55 + 0.45 * w));
  vec3 col = mix(c1, c2, b1);
  col = mix(col, c3, b2 * 0.85);

  // contorno fino entre bandas
  float edge = smoothstep(0.0, 0.03, abs(v - 0.46)) ;
  col *= 0.86 + 0.14 * edge;

  // viñeta
  float vig = smoothstep(1.25, 0.25, length(uv * vec2(0.9, 1.15)));
  col *= 0.55 + 0.45 * vig;

  gl_FragColor = vec4(col, 1.0);
}`;

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = n => gl.getUniformLocation(prog, n);
  const uRes = U("res"), uT = U("t"), uSpin = U("spin"), uC = [U("c1"), U("c2"), U("c3")];

  let last = performance.now(), time = Math.random() * 100;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    spin += (spinTarget - spin) * Math.min(1, dt * 1.5);
    spinTarget += (1 - spinTarget) * Math.min(1, dt * 0.8);
    time += dt * spin;

    const w = Math.floor(innerWidth / 2), h = Math.floor(innerHeight / 2); // media resolución: es pixel-art
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);

    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++)
      cur[i][k] += (target[i][k] - cur[i][k]) * Math.min(1, dt * 1.2);

    gl.uniform2f(uRes, w, h);
    gl.uniform1f(uT, time);
    gl.uniform1f(uSpin, spin);
    uC.forEach((u, i) => gl.uniform3fv(u, cur[i]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    set(name) { target = PALETTES[name] || PALETTES.felt; },
    pulse(v = 3) { spinTarget = v; }
  };
})();
