/* 3D на видеокарте: геометрия грузится один раз, при вращении меняются только параметры камеры */
window.GL3D = (canvas => {
  const gl = canvas.getContext('webgl', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const VS = `attribute vec3 p,n,c; uniform vec3 center; uniform vec4 r; uniform vec2 pan,res; uniform float k,range,flat_; varying vec3 col;
  vec3 turn(vec3 v){ float x=v.x*r.x-v.y*r.y, y=v.x*r.y+v.y*r.x; return vec3(x, y*r.z+v.z*r.w, -y*r.w+v.z*r.z); }
  void main(){ vec3 q=turn(p-center); vec3 m=turn(n);
    float l=0.45+0.65*abs(dot(m, normalize(vec3(0.3,0.4,0.86))));
    col = flat_>0.5 ? c : c*l;
    gl_Position=vec4((q.x*k+pan.x)*2.0/res.x, (q.y*k-pan.y)*2.0/res.y, -q.z/range, 1.0); }`;
  const FS = 'precision mediump float; varying vec3 col; void main(){ gl_FragColor=vec4(col,1.0); }';
  let prog, U, A, tri, lines;
  function init() {
    prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    U = Object.fromEntries(['center', 'r', 'pan', 'res', 'k', 'range', 'flat_'].map(n => [n, gl.getUniformLocation(prog, n)]));
    A = ['p', 'n', 'c'].map(n => gl.getAttribLocation(prog, n));
    tri = { buf: gl.createBuffer(), n: 0 }; lines = { buf: gl.createBuffer(), n: 0 };
  }
  init();
  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
  }
  function fill(o, data) { gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); o.n = data.length / 9; }
  function setScene(faces, wire) {
    let count = 0; for (const f of faces) count += (f.p.length - 2) * 3;
    const d = new Float32Array(count * 9); let o = 0;
    for (const f of faces) {
      const a = f.p[0], b = f.p[1], c = f.p[2];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
      const col = hsl(f.h, f.sat / 100, .55);
      for (let i = 1; i + 1 < f.p.length; i++) for (const p of [f.p[0], f.p[i], f.p[i + 1]]) { d.set(p, o); d.set(n, o + 3); d.set(col, o + 6); o += 9; }
    }
    fill(tri, d);
    const w = new Float32Array(wire.length * 18); o = 0;
    for (const seg of wire) for (const p of seg) { w.set(p, o); w.set([0, 0, 1], o + 3); w.set([.95, .64, .23], o + 6); o += 9; }
    fill(lines, w);
  }
  function draw(w, h, cam, rot, center, size) {
    const dpr = window.devicePixelRatio || 1, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    gl.uniform3fv(U.center, center); gl.uniform4f(U.r, Math.cos(rot.a), Math.sin(rot.a), Math.cos(rot.b), Math.sin(rot.b));
    gl.uniform2f(U.pan, cam.px, cam.py); gl.uniform2f(U.res, w, h);
    gl.uniform1f(U.k, Math.min(w, h) / size * cam.z); gl.uniform1f(U.range, size * 2);
    for (const [o, mode, flat] of [[tri, gl.TRIANGLES, 0], [lines, gl.LINES, 1]]) {
      if (!o.n) continue;
      gl.uniform1f(U.flat_, flat); gl.bindBuffer(gl.ARRAY_BUFFER, o.buf);
      A.forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 36, i * 12); });
      gl.drawArrays(mode, 0, o.n);
    }
  }
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { init(); window.dispatchEvent(new Event('gl-restored')); });
  return { setScene, draw };
});
