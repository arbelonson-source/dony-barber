/**
 * WebGL presenter for the hero scroll-video.
 * Each frame is uploaded to the GPU once (when it enters the decode window) and the CPU copy is freed;
 * every redraw is a single full-screen quad that blends two frames, adds the vignette and an optional
 * RGB split — no per-redraw texture uploads, which is what made large frames expensive on a 2D canvas.
 */
const VS = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `
precision mediump float;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uT;
uniform vec4 uRect;   // image rect in device px, bottom-left origin: x, y, w, h
uniform vec2 uRes;    // canvas size in device px
uniform float uAb;    // RGB split amount (uv units)
vec4 sampleMix(vec2 uv) {
  return mix(texture2D(uA, uv), texture2D(uB, uv), uT);
}
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 uv = (p - uRect.xy) / uRect.zw;
  uv.y = 1.0 - uv.y;
  vec4 c = vec4(0.0);
  if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) {
    c = sampleMix(uv);
    if (uAb > 0.0001) {
      vec2 o = vec2(uAb, uAb * 0.35);
      c.r = sampleMix(clamp(uv + o, 0.0, 1.0)).r;
      c.b = sampleMix(clamp(uv - o, 0.0, 1.0)).b;
    }
  }
  // vignette over everything (premultiplied black)
  vec2 q = (p / uRes - 0.5) / vec2(0.62, 0.6);
  float v = smoothstep(0.55, 1.05, length(q)) * 0.55;
  gl_FragColor = vec4(c.rgb * (1.0 - v), c.a + v * (1.0 - c.a));
}`;

export class HeroGL {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
    this.canvas = canvas;
    this.tex = new Map();
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uA', 'uB', 'uT', 'uRect', 'uRes', 'uAb']) this.u[n] = gl.getUniformLocation(prog, n);
    gl.uniform1i(this.u.uA, 0);
    gl.uniform1i(this.u.uB, 1);
    gl.disable(gl.BLEND);
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onLost?.(); });
  }

  upload(i, bitmap) {
    const gl = this.gl;
    if (this.lost) return;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex.set(i, t);
  }

  drop(i) {
    const t = this.tex.get(i);
    if (t) this.gl.deleteTexture(t);
    this.tex.delete(i);
  }

  draw(ia, ib, t, rect, ab) {
    const gl = this.gl;
    if (this.lost) return;
    const A = this.tex.get(ia);
    const B = this.tex.get(ib) || A;
    if (!A) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, A);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, B);
    gl.uniform1f(this.u.uT, B === A ? 0 : t);
    gl.uniform4f(this.u.uRect, rect.x, H - rect.y - rect.s, rect.s, rect.s);
    gl.uniform2f(this.u.uRes, W, H);
    gl.uniform1f(this.u.uAb, ab);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
