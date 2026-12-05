// @ts-nocheck
import spectral from "./spectral";
// HAIZ POST · 媒介渲染器（WebGL2，实时）
// 一张“版”（subject 图层）+ 一种媒介 = 一枚邮票。媒介：雕版 intaglio / 孔版 riso / 压印 emboss / 蓝晒 cyanotype。
// 版的通道约定（RGB，A 恒为 1）：
//   R = 主墨（暗部 / 不透光） G = 起伏（高度） B = 套色（专色 / 第二墨 / 烫金）
// 孔版额外用 G 作为第三墨。
// 复刻依据：雕版线条 = 阈值矩阵抖动 + 起伏位移（Deussen 等 2020 “Image-based Portrait Engraving” arXiv:2008.05336 的思路，自行重写为着色器）；
// 孔版叠色 = Kubelka-Munk 混色查找表（spectral.js，MIT，vendor/spectral.js）。

export const MEDIA = { intaglio: 0, riso: 1, emboss: 2, cyanotype: 3 };
export const W = 300, H = 372;

const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0., 1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D uPlate;   // 版
uniform sampler2D uLUT;     // 孔版 KM 查找表 (16x16x16 → 256x16)
uniform int uMedium;
uniform vec2 uSize;         // 逻辑像素 (300,372)
uniform float uScale;       // 输出像素 / 逻辑像素
uniform vec3 uPaper, uInk1, uInk2, uInk3;
uniform float uSeed, uProgress, uSpacing, uAngle, uRelief, uCross, uSpot;
uniform vec2 uMis1, uMis2, uMis3;
uniform vec3 uLight;
uniform float uPerf;        // 1 = 画齿孔
uniform float uExposure;    // 蓝晒曝光
uniform float uInset;       // 画心内缩（逻辑像素）
uniform float uDark;        // 暗纸（墨比纸亮）
uniform vec3 uLayers;       // 孔版：三块版是否已印
uniform float uWash;        // 蓝晒：0 未水洗（黄绿），1 水洗后（普鲁士蓝）

float h1(vec2 p){ p = fract(p * vec2(443.897, 441.423) + uSeed * 0.0137); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return .5*vn(p) + .3*vn(p*2.07) + .2*vn(p*4.3); }

vec3 plate(vec2 q){ return texture(uPlate, q / uSize).rgb; } // q：逻辑像素坐标，y 向下
vec3 plateS(vec2 q){ return texture(uPlate, clamp(q / uSize, 0., 1.)).rgb; }
float solidA(vec2 q){ return texture(uPlate, clamp(q / uSize, 0., 1.)).a; } // 线稿层：框、字、扭索纹（直接是墨线）

// 纸：底色 + 纤维 + 颗粒
vec3 paper(vec2 q){
  float fib = 0.;
  vec2 r = vec2(q.x * .9 + q.y * .3, q.y * 1.7 - q.x * .2);
  fib += smoothstep(.62, .9, vn(r * vec2(.08, 1.4))) * .5 + smoothstep(.7, .95, vn(r.yx * vec2(.05, 1.1))) * .4;
  float g = h1(floor(q * uScale)) - .5;
  vec3 c = uPaper * (1. - .035 * fib * (1. - 2. * uDark)) + g * .018;
  c *= 1. - .03 * (fbm(q * .02) - .5);
  return c;
}
// 齿孔：每条边上等距半圆孔（与 stamp.js 的 perforated 一致：tooth 7.5，间距约 18）
float perfMask(vec2 q){
  if (uPerf < .5) return 1.;
  float m = 1.;
  float nx = floor(uSize.x / 18. + .5), ny = floor(uSize.y / 18. + .5);
  float sx = uSize.x / nx, sy = uSize.y / ny;
  float cx = (floor(q.x / sx) + .5) * sx, cy = (floor(q.y / sy) + .5) * sy;
  float aa = 1. / uScale;
  m = min(m, smoothstep(7.5 - aa, 7.5 + aa, length(q - vec2(cx, 0.))));
  m = min(m, smoothstep(7.5 - aa, 7.5 + aa, length(q - vec2(cx, uSize.y))));
  m = min(m, smoothstep(7.5 - aa, 7.5 + aa, length(q - vec2(0., cy))));
  m = min(m, smoothstep(7.5 - aa, 7.5 + aa, length(q - vec2(uSize.x, cy))));
  return m;
}
// 雕版：一组平行线，线宽随明暗，线被起伏推开
float lines(vec2 q, float ang, float sp, float tone, float rel, out float idx, out float along){
  float c = cos(ang), s = sin(ang);
  vec2 r = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  float ph = (r.y + rel) / sp;
  idx = floor(ph); along = r.x;
  float d = abs(fract(ph) - .5) * 2.;           // 0 = 线心，1 = 两线之间
  float w = tone < .03 ? 0. : .08 + .88 * pow(tone, 1.1);
  float aa = fwidth(ph) * 2.2;
  return 1. - smoothstep(w - aa, w + aa, d);
}
vec3 lutKM(float a, float b, float c){ // 16³ 查找表，a/b/c ∈ [0,1]
  vec3 k = clamp(vec3(a, b, c), 0., 1.) * 15.;
  vec3 f = floor(k); vec3 t = k - f;
  // 三线性：手工 8 次采样
  vec3 r = vec3(0.);
  for (int i = 0; i < 8; i++) {
    vec3 o3 = vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1));
    vec3 g = min(f + o3, 15.);
    float w = mix(1. - t.x, t.x, o3.x) * mix(1. - t.y, t.y, o3.y) * mix(1. - t.z, t.z, o3.z);
    r += w * texelFetch(uLUT, ivec2(int(g.z) * 16 + int(g.x), int(g.y)), 0).rgb;
  }
  return r;
}
float screen(vec2 q, float ang, float freq, float v){ // 调幅网点
  float c = cos(ang), s = sin(ang); vec2 r = vec2(c * q.x + s * q.y, -s * q.x + c * q.y) * freq;
  vec2 f = fract(r) - .5; float d = length(f) * 1.41;
  float aa = fwidth(d) * 1.5;
  return 1. - smoothstep(sqrt(v) - aa, sqrt(v) + aa, d);
}
void main(){
  vec2 q = vec2(uv.x, 1. - uv.y) * uSize;
  float pm = perfMask(q);
  if (pm <= 0.001) { o = vec4(0.); return; }
  vec3 P = paper(q);
  vec3 col = P;
  vec2 inner = q - vec2(uInset);
  bool inside = q.x > uInset && q.y > uInset && q.x < uSize.x - uInset && q.y < uSize.y - uInset;
  if (uMedium == 0) { // ── 雕版 ──
    vec3 pl = plate(q);
    float tone = uDark > .5 ? 1. - pl.r * .92 - .04 : pl.r;
    // 套色：颗粒专色，错位
    vec3 sp = plate(q - uMis2);
    float spot = sp.b * uSpot;
    float gr = h1(floor(q * 1.4) + 7.);
    float sc = step(gr, spot * .92);
    vec3 ink2 = uDark > .5 ? mix(col, uInk2, sc * .85) : col * mix(vec3(1.), uInk2, sc * .9);
    col = ink2;
    // 起伏位移：沿法线方向推线
    float hgt = pl.g;
    float rel = hgt * uRelief;
    float idx, along;
    float L = lines(q - uMis1, uAngle, uSpacing, tone, rel, idx, along);
    // 雕刻进度：线按顺序出现，正在刻的一条只刻了一部分
    float nL = (uSize.x + uSize.y) / uSpacing;
    float lim = uProgress * nL * 1.05;
    float k = idx + nL * .5;
    if (k > lim) L = 0.; else if (k > lim - 1.) { float part = lim - k; if (along > mix(-uSize.x, uSize.x, part)) L = 0.; }
    // 交叉线：只在最暗处
    float idx2, al2;
    float L2 = uCross > 0. ? lines(q - uMis1, uAngle + 1.05, uSpacing * 1.15, clamp((tone - (1. - uCross)) / uCross, 0., 1.) * .8, rel * .6, idx2, al2) : 0.;
    if (uProgress < .999) L2 *= step(1., uProgress * 1.2);
    // 亮部的点刻：极亮处把线断成短划
    float dash = step(fract(along / (uSpacing * 1.7) + h1(vec2(idx, 3.)) ), clamp(tone * 6., 0., 1.));
    L *= tone < .16 ? dash : 1.;
    float inkA = max(max(L, L2), solidA(q - uMis1) * (uProgress >= .999 ? 1. : step(q.y / uSize.y, uProgress)));
    col = mix(col, uInk1, inkA * (inside ? 1. : 0.) * .96);
  } else if (uMedium == 1) { // ── 孔版 ──
    float a = plateS(q - uMis1).r, b = plateS(q - uMis2).b, c = plateS(q - uMis3).g;
    // 油墨不匀：低频斑驳 + 颗粒
    float blot = .82 + .18 * fbm(q * .045 + 3.);
    float g1 = h1(floor(q * 2.2) + 1.), g2 = h1(floor(q * 2.2) + 2.), g3 = h1(floor(q * 2.2) + 3.);
    float s1 = screen(q, .26, 1. / 3.4, a * blot), s2 = screen(q, 1.31, 1. / 3.4, b * blot), s3 = screen(q, .785, 1. / 3.4, c * blot);
    // 实地区域直接满墨，颗粒决定边缘
    s1 = max(s1, step(.9, a)) * step(g1 * .25, a * blot);
    s2 = max(s2, step(.9, b)) * step(g2 * .25, b * blot);
    s3 = max(s3, step(.9, c)) * step(g3 * .25, c * blot);
    s1 = max(s1, solidA(q - uMis1));
    vec3 km = lutKM(s1 * .95 * uLayers.x, s2 * .95 * uLayers.y, s3 * .95 * uLayers.z);
    col = km * (P / uPaper);
  } else if (uMedium == 2) { // ── 压印（无色或烫金）──
    float e = 1.6;
    #define HH(v) (plateS(v).g + solidA(v) * .5)
    float hx = HH(q + vec2(e, 0)) - HH(q - vec2(e, 0));
    float hy = HH(q + vec2(0, e)) - HH(q - vec2(0, e));
    vec3 n = normalize(vec3(-hx * uRelief, -hy * uRelief, 1.));
    vec3 L = normalize(uLight);
    float dif = dot(n, L);
    float base = dot(vec3(0, 0, 1), L);
    float sh = clamp((dif - base) * 1.3, -.55, .45);
    vec3 pl = plate(q);
    col = P * (1. + sh * .9);
    // 压痕底部略暗（纸被压实）
    col *= 1. - .05 * pl.g;
    // 烫金：B 通道
    float foil = pl.b;
    vec3 Hh = normalize(L + vec3(0, 0, 1));
    float spec = pow(max(dot(n, Hh), 0.), 28.);
    vec3 gold = uInk2 * (.55 + .7 * dif) + spec * .8;
    col = mix(col, gold, foil * smoothstep(.2, .5, foil));
    // 少量色墨（R 通道，盲压时为 0）
    col = mix(col, uInk1 * (.8 + .3 * dif), pl.r * .9);
  } else { // ── 蓝晒 ──
    vec3 pl = plate(q);
    // 涂布边缘：刷子笔触
    float brush = fbm(vec2(q.x * .05, q.y * .6)) * 14. + fbm(q * .3) * 4.;
    float coat = smoothstep(0., 6., min(min(q.x, uSize.x - q.x), min(q.y, uSize.y - q.y)) - 8. - brush);
    float block = clamp(max(pl.r, solidA(q)), 0., 1.);                // 物件挡光
    float soft = plateS(q + vec2(1.5, 1.)).r;           // 物件离纸的半影
    block = mix(block, soft, .35);
    float E = uExposure * (1. - block * .97);
    float dens = 1. - exp(-E * 2.6);
    vec3 prus = mix(vec3(.34, .40, .22), vec3(.05, .17, .42), uWash), mid = mix(vec3(.62, .66, .38), vec3(.18, .38, .66), uWash);
    vec3 cy = mix(P, mix(mid, prus, dens), clamp(dens * 1.15, 0., 1.)) ;
    cy *= .94 + .1 * fbm(q * .08);
    col = mix(P, cy, coat);
  }
  o = vec4(col * pm, pm);
}`;

function sh(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }

// KM 查找表：纸 + 三种墨按覆盖率混合
export function buildLUT(paper, ink1, ink2, ink3) {
  const S = spectral; const N = 16; const data = new Uint8Array(256 * 16 * 4);
  const P = new S.Color(paper), A = new S.Color(ink1), B = new S.Color(ink2), C = new S.Color(ink3);
  for (let c = 0; c < N; c++) for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    const fa = a / (N - 1), fb = b / (N - 1), fc = c / (N - 1);
    let rgb;
    if (fa + fb + fc < 1e-6) rgb = P.sRGB;
    else { const m = S.mix([P, Math.max(0.0001, 1 - Math.max(fa, fb, fc) * 0.92)], [A, fa * 1.4 + 1e-6], [B, fb * 1.4 + 1e-6], [C, fc * 1.4 + 1e-6]); rgb = m.sRGB; }
    const i = (b * 256 + c * 16 + a) * 4; data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
  }
  return data;
}

const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

// 创建一个渲染器。canvas 可以是可见画布，也可以是离屏的。
export function createMedia(canvas, { scale = 2 } = {}) {
  canvas.width = W * scale; canvas.height = H * scale;
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw new Error("需要 WebGL2");
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl, gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const tPlate = tex(0), tLUT = tex(1);
  gl.activeTexture(gl.TEXTURE1); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const U = {}; const n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(pr, i); U[a.name] = gl.getUniformLocation(pr, a.name); }
  let lutKey = "";
  function setPlate(src) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tPlate); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }
  function render(o) {
    const medium = typeof o.medium === "string" ? MEDIA[o.medium] : o.medium;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pr); gl.bindVertexArray(vao);
    if (medium === 1) { const key = [o.paper, o.ink1, o.ink2, o.ink3].join(); if (key !== lutKey) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tLUT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildLUT(o.paper, o.ink1, o.ink2, o.ink3 || o.ink2)); lutKey = key; } }
    gl.uniform1i(U.uPlate, 0); gl.uniform1i(U.uLUT, 1);
    gl.uniform1i(U.uMedium, medium); gl.uniform2f(U.uSize, W, H); gl.uniform1f(U.uScale, canvas.width / W);
    gl.uniform3fv(U.uPaper, hex3(o.paper)); gl.uniform3fv(U.uInk1, hex3(o.ink1)); gl.uniform3fv(U.uInk2, hex3(o.ink2 || o.ink1)); gl.uniform3fv(U.uInk3, hex3(o.ink3 || o.ink2 || o.ink1));
    gl.uniform1f(U.uSeed, o.seed % 997); gl.uniform1f(U.uProgress, o.progress ?? 1); gl.uniform1f(U.uSpacing, o.spacing ?? 2.6); gl.uniform1f(U.uAngle, o.angle ?? 0);
    gl.uniform1f(U.uRelief, o.relief ?? 8); gl.uniform1f(U.uCross, o.cross ?? 0.25); gl.uniform1f(U.uSpot, o.spot ?? 1);
    const m = o.misreg || [0, 0]; gl.uniform2f(U.uMis1, 0, 0); gl.uniform2f(U.uMis2, m[0], m[1]); gl.uniform2f(U.uMis3, -m[1] * 0.7, m[0] * 0.6);
    gl.uniform3fv(U.uLight, o.light || [-0.5, -0.6, 0.65]); gl.uniform1f(U.uPerf, o.perf === false ? 0 : 1); gl.uniform1f(U.uExposure, o.exposure ?? 1);
    gl.uniform1f(U.uInset, o.inset ?? 0); gl.uniform1f(U.uDark, o.dark ? 1 : 0);
    gl.uniform3fv(U.uLayers, o.layers || [1, 1, 1]); gl.uniform1f(U.uWash, o.wash ?? 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  return { gl, canvas, setPlate, render };
}
