import{v as ue,z as ve,A as re,r as G,o as fe,j as d,S as Te,f as je,i as Fe}from"./store-DD3wx9-t.js";import{s as ce,P as Ge,d as Pe,n as _e,e as ke}from"./index-CHZ9FaCv.js";import{M as he,V as y,B as Ve,F as ge,Q as Se,a as Ie,b as pe,c as xe,S as ne,D as oe,I as se,d as ye,E as Ee,G as Oe,e as Re}from"./homologous--rzimKOS.js";import{l as Ue}from"./assets-DFInSdcY.js";const ie={bud:.035,unfold:.2,mature:.3},Ce=`
uniform float uTime;
uniform float uWind;      // 0 calm … 1 strong breeze
uniform float uGust;      // slowly varying 0..1
uniform vec3  uWindDir;
uniform vec4  uTouchO[4]; // ray origin, start time
uniform vec4  uTouchD[4]; // ray direction, strength
vec3 windSway(vec3 p, float flex){
  float ph = dot(p, vec3(0.31, 0.17, 0.23));
  float g = uWind * (0.45 + 0.55 * uGust);
  float t = uTime;
  float w = sin(t * 0.83 + ph) * 0.55 + sin(t * 1.71 + ph * 1.37) * 0.28 + sin(t * 0.29 + ph * 0.6) * 0.35;
  vec3 d = uWindDir * (g * 0.55 + w * g * 0.45);
  d.y += sin(t * 2.1 + ph * 2.0) * 0.12 * g;
  d += cross(uWindDir, vec3(0.0, 1.0, 0.0)) * sin(t * 1.13 + ph * 0.8) * 0.18 * g;
  return d * flex * flex * 0.42;
}
vec3 touchPush(vec3 p, out float energy){
  vec3 acc = vec3(0.0);
  energy = 0.0;
  for (int i = 0; i < 4; i++) {
    float dt = uTime - uTouchO[i].w;
    if (dt < 0.0 || dt > 5.0) continue;
    vec3 v = p - uTouchO[i].xyz;
    vec3 dir = uTouchD[i].xyz;
    vec3 perp = v - dir * dot(v, dir);
    float k = uTouchD[i].w * exp(-dot(perp, perp) / 0.55);
    float osc = exp(-dt * 1.9) * sin(dt * 8.5);
    acc += normalize(perp + vec3(1e-4)) * k * osc * 0.16 + vec3(0.0, -0.05, 0.0) * k * exp(-dt * 3.0);
    energy += k * exp(-dt * 1.5);
  }
  return acc;
}
`,Le=`
vec3 leafColour(float age, float sen, float young, float variant){
  vec3 green  = mix(vec3(0.034, 0.072, 0.020), vec3(0.052, 0.098, 0.026), variant);
  vec3 yellow = vec3(0.60, 0.40, 0.045);
  vec3 red    = vec3(0.42, 0.035, 0.018);
  vec3 brown  = vec3(0.17, 0.075, 0.03);
  float a = age * 1.35;
  vec3 c = mix(green, yellow, smoothstep(sen, sen + 0.16, a));
  c = mix(c, red, smoothstep(sen + 0.30, sen + 0.46, a));
  c = mix(c, brown, smoothstep(sen + 0.95, sen + 1.2, a));
  // Terminalia's new flush: bronze-red buds, then a bright yellow-green
  vec3 fresh = mix(vec3(0.075, 0.15, 0.03), vec3(0.30, 0.10, 0.04), smoothstep(0.66, 0.95, young));
  return mix(c, fresh, smoothstep(0.0, 0.45, young));
}
`,$e=`
uniform float uGrow;
// 年轮 (lanren/rings): a whole year on the same leaves. Off (uYear = 0) everywhere else,
// where the lines below reduce to V4's growth exactly.
//   uTurn   last cohort's senescence, as lanren/js/season.js: 0 green … 1.4 every leaf fallen
//   uFlushG growth of the new cohort in uGrow's own units
uniform float uYear; uniform float uTurn; uniform float uFlushG;
void leafGrow(float tE, float old, out float u, out float scl, out float young, out float fold, out float erect, out float age){
  age = 0.0;
  if (old > 0.0) {                       // last year's leaf
    u = 1.0; young = 0.0; fold = 0.0; erect = 0.0;
    scl = (uYear < 0.5 && uGrow < old) ? 1.0 : 0.0;
    age = 0.80 + fract(old * 37.0) * 0.32 + smoothstep(old - 0.12, old, uGrow) * 0.15;
    return;
  }
  float g = uGrow;
  if (uYear > 0.5) {
    // the blade this bud carried through last season: it colours, then lets go (each leaf in its own time)
    float r1 = fract(tE * 917.31 + 0.37);
    float oldAge = (uTurn - r1 * 0.85) * 2.2;
    if (uTurn > 0.0 && oldAge < 1.0) {
      u = 1.0; young = 0.0; fold = 0.0; erect = 0.0; scl = 1.0;
      age = clamp(oldAge, 0.0, 1.0) * 1.12;
      return;
    }
    g = uFlushG;
  }
  u = clamp((g - tE) / ${ie.unfold.toFixed(3)}, 0.0, 1.0);
  float m = clamp((g - tE - ${ie.unfold.toFixed(3)} * 0.6) / ${ie.mature.toFixed(3)}, 0.0, 1.0);
  scl = g < tE - ${ie.bud.toFixed(3)} ? 0.0 : mix(0.07, 1.0, smoothstep(0.0, 0.9, u));
  fold = (1.0 - smoothstep(0.1, 0.8, u)) * 1.3;
  erect = (1.0 - smoothstep(0.15, 0.9, u)) * 1.1;
  // bronze while the bud opens, then a bright, thin yellow-green that deepens as it matures
  young = (1.0 - m) * 0.62 + (1.0 - smoothstep(0.15, 0.55, u)) * 0.38;
}
`;function we(n=2,t=4,c=.62,M=null){const R=[],o=[],U=[];for(let N=0;N<=t;N++){const m=N/t;for(let D=0;D<=n;D++){const x=D/n*2-1;let p=m,u=Math.abs(x)*c*.5*.16-.1*m*m+.05*m,g=x*c*.5;if(M){u-=M.cup*x*x*c*.5,u+=M.wave*Math.sin(m*Math.PI*M.waves+Math.sign(x)*1.3)*Math.abs(x)**1.5,u+=M.lift*m*m*m;const I=M.twist*m,T=Math.cos(I),j=Math.sin(I);[u,g]=[u*T-g*j,u*j+g*T]}R.push(p,u,g),o.push((x+1)/2,m)}}for(let N=0;N<t;N++)for(let m=0;m<n;m++){const D=N*(n+1)+m,x=D+1,p=D+n+1,u=p+1;U.push(D,p,x,x,p,u)}const S=new Ve;return S.setAttribute("position",new ge(R,3)),S.setAttribute("uv",new ge(o,2)),S.setIndex(U),S.computeVertexNormals(),S}function Ne(n){let t=n>>>0;return()=>{t|=0,t=t+1831565813|0;let c=Math.imul(t^t>>>15,1|t);return c=c+Math.imul(c^c>>>7,61|c)^c,((c^c>>>14)>>>0)/4294967296}}function Ye(n,t,c=1,M=1){const R=n.length/t,o=Ne(20231030),U=[],S=[],N=[],m=[],D=new he,x=new Se,p=new y(0,1,0),u=new y,g=new y,I=new y,T=new y,j=new he,E=new y,P=new y,Y=new y,Q=new y,F=Math.pow(1/Math.max(.3,c),.22)*M;let r=0,s=0,v=0,b=1,l=0,_=0;const H=(A,f,C,k,w,q,Z,J,W,K,ee)=>{const B=Ie.lerp(.8,-.3,w)+(o()-.5)*.7+l*Math.cos(k-_);g.set(Math.cos(k),0,Math.sin(k)).addScaledVector(q,.45).normalize(),g.y=Math.sin(B),g.normalize(),I.crossVectors(p,g).normalize(),T.crossVectors(g,I).normalize();const V=(o()-.5)*1.3;E.copy(I).multiplyScalar(Math.cos(V)).addScaledVector(T,Math.sin(V)),P.crossVectors(g,E).normalize(),j.makeBasis(g,P,E.multiplyScalar(-1)),x.setFromRotationMatrix(j);const ae=(.19+o()*.15)*(.58+.5*w)*F*ee,e=.015+o()*.03,i=(1-w)*0+w*(.02+o()*.07);Y.set(A+g.x*e-O.x*i,f+g.y*e*.5-O.y*i,C+g.z*e-O.z*i),D.compose(Y,x,Q.set(ae,ae,ae));for(let L=0;L<16;L++)U.push(D.elements[L]);S.push(A,f,C,Z),m.push(r,s,v,b),N.push(J+(1-w)*.025+o()*.012,W,Math.floor(o()*4),K)},z=new y,O=new y;for(let A=0;A<R;A++){const f=A*t,C=n[f],k=n[f+1],w=n[f+2];u.set(n[f+3],n[f+4],n[f+5]).normalize();const q=n[f+6],Z=n[f+7],J=n[f+8],W=n[f+9],K=n[f+10];t>=15?(r=n[f+12],s=n[f+13],v=n[f+14]):(r=C,s=k-1,v=w),b=t>=16?n[f+15]:1,O.copy(u),z.set(u.x,0,u.z),z.lengthSq()<1e-4&&z.set(1,0,0),z.normalize();const ee=o()*Math.PI*2;if(l=(o()-.5)*.9,_=o()*Math.PI*2,W>=0){const B=Math.round((9+o()*5)*q);for(let V=0;V<B;V++)o()>c||H(C,k,w,ee+V*2.39996,1-V/B,z,Z,W,-1,J,1)}if(K>0){const B=W>=0?2+Math.floor(o()*2):Math.round((5+o()*4)*q);for(let V=0;V<B;V++)W<0&&o()>Math.max(.5,c)||H(C,k,w,ee+1.2+V*2.39996,.75+.25*o(),z,Z,0,K,J,1.12)}}return{count:S.length/4,matrices:new Float32Array(U),rosette:new Float32Array(S),leaf:new Float32Array(N),pad:new Float32Array(m)}}const Me=`
  float isoAng = atan(vIsoPos.z, vIsoPos.x);
  float isoLim = 6.2 + 0.45 * sin(isoAng * 3.0 + 0.5) + 0.28 * cos(isoAng * 5.0);
  if (length(vIsoPos.xz) > isoLim) discard;`,be=n=>`
  ${Ce}
  ${$e}
  attribute vec4 aRosette; attribute vec4 aLeaf; attribute vec4 aPad;
  ${n?"uniform float uInflate;":""}
  varying vec2 vUv; varying vec3 vPadN; varying float vAge; varying float vYoung; varying float vVar; varying float vOcc; varying float vShell;
  void main() {
    float variant = aLeaf.z; float uu, scl, young, fold, erect, age;
    leafGrow(aLeaf.x, aLeaf.y, uu, scl, young, fold, erect, age);
    if (scl == 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vUv = vec2((variant + uv.x) * 0.25, uv.y);
    vAge = age; vYoung = young; vVar = fract(variant * 0.37 + aLeaf.x * 13.0); vOcc = aLeaf.w; vShell = aPad.w;
    vec3 t = position;
    float sz = sign(t.z), az = abs(t.z);
    t.y += az * sin(fold); t.z = sz * az * cos(fold);
    float ce = cos(erect), se = sin(erect);
    t.xy = vec2(t.x * ce - t.y * se, t.x * se + t.y * ce);
    t *= scl${n?" * uInflate":""};
    float touchE;
    vec3 rp = aRosette.xyz;
    vec3 disp = windSway(rp, aRosette.w) + touchPush(rp, touchE);
    float fl = sin(uTime * (5.5 + aLeaf.y * 3.0 + aLeaf.x * 4.0) + aLeaf.x * 40.0) * (0.05 + 0.2 * uWind * uGust + 0.6 * touchE) * (1.0 + young);
    t.y += fl * t.x;
    mat3 lim = mat3(instanceMatrix);
    t += transpose(lim) * disp / dot(lim[0], lim[0]);
    vec3 padN = normalize((aRosette.xyz - aPad.xyz) * vec3(1.0, 1.45, 1.0) + vec3(0.0, 0.35, 0.0));
    vPadN = ${n?"normalize(normalMatrix * padN)":"normalize(mat3(modelMatrix) * padN)"};
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(t, 1.0);
  }
`,We=`
  ${Le}
  uniform sampler2D uAtlas; uniform vec3 uSunDir; uniform float uLight; uniform float uNight;
  varying vec2 vUv; varying vec3 vPadN; varying float vAge; varying float vYoung; varying float vVar; varying float vOcc; varying float vShell;
  void main() {
    vec4 lt = texture2D(uAtlas, vUv);
    if (lt.a < 0.5) discard;
    vec3 lc = leafColour(vAge, lt.b, vYoung, vVar);
    float lum = lt.r * 1.38 * (0.82 + 0.36 * fract(vVar * 7.31));
    vec3 base = lc * lum;
    base = mix(base, base * vec3(1.42, 1.36, 0.82), lt.g * 0.55 * (1.0 - vAge));
    float ndl = dot(normalize(vPadN), uSunDir) * 0.5 + 0.5;
    float ao = mix(1.0, 0.5, clamp(vOcc * 0.9, 0.0, 0.9));
    vec3 lit = base * (0.55 + 1.75 * ndl * ndl) * ao * uLight;
    lit += base * vec3(1.2, 1.0, 0.55) * pow(max(0.0, ndl), 3.0) * 0.35 * vShell;   // sun through the outer leaves
    lit = mix(lit, lit * vec3(0.55, 0.65, 0.95), uNight);
    gl_FragColor = vec4(lit * 2.2, 1.0);
  }
`,Be=`
  uniform sampler2D uAtlas;
  varying vec2 vUv; varying vec3 vPadN; varying float vAge; varying float vYoung; varying float vVar; varying float vOcc; varying float vShell;
  void main() {
    if (texture2D(uAtlas, vUv).a < 0.54) discard;
    gl_FragColor = vec4(normalize(vPadN) * 0.5 + 0.5, 0.89);
  }
`,ze=n=>`
  attribute vec4 aLoose;   // age, variant, seed, on
  varying vec2 vUv; varying vec3 vN; varying float vAge; varying float vVar;
  void main() {
    vUv = vec2((aLoose.y + uv.x) * 0.25, uv.y);
    vAge = aLoose.x; vVar = aLoose.z;
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    vN = ${n?"normalize(normalMatrix * n)":"normalize(mat3(modelMatrix) * n)"};
    if (aLoose.w < 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`,He=`
  ${Le}
  uniform sampler2D uAtlas; uniform vec3 uSunDir; uniform float uLight;
  varying vec2 vUv; varying vec3 vN; varying float vAge; varying float vVar;
  void main() {
    vec4 lt = texture2D(uAtlas, vUv);
    if (lt.a < 0.5) discard;
    vec3 c = leafColour(vAge, lt.b * 0.5, 0.0, vVar) * lt.r * 1.38;
    float ndl = abs(dot(normalize(vN), uSunDir)) * 0.6 + 0.4;
    gl_FragColor = vec4(c * (0.6 + 1.6 * ndl) * uLight * 2.0, 1.0);
  }
`,Xe=`
  uniform sampler2D uAtlas;
  varying vec2 vUv; varying vec3 vN; varying float vAge; varying float vVar;
  void main() { if (texture2D(uAtlas, vUv).a < 0.54) discard; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n * 0.5 + 0.5, 0.89); }
`,de=new Map;async function Qe(n,{density:t=.42,onReady:c}={}){de.has(t)||de.set(t,qe(t));const M=await de.get(t);return M.attach(n),c?.(),M.api}async function qe(n){let t=null;const c=await Ue(),R=c.meta.rosetteStride||16,o={uTime:{value:0},uWind:{value:.2},uGust:{value:.5},uWindDir:{value:new y(.8,0,-.6).normalize()},uTouchO:{value:[0,1,2,3].map(()=>new pe(0,-99,0,-99))},uTouchD:{value:[0,1,2,3].map(()=>new pe(0,1,0,0))},uGrow:{value:1},uYear:{value:1},uTurn:{value:0},uFlushG:{value:1},uAtlas:{value:c.leafAtlas},uSunDir:{value:new y(.55,.76,.35).normalize()},uLight:{value:1},uNight:{value:0}},U=new xe({name:"TerminaliaBark",map:c.barkColor,normalMap:c.barkNormal,color:12164226,roughness:.92,metalness:0}),S=new xe({name:"TaihuIsland",color:9406587,roughness:.94,metalness:0});S.onBeforeCompile=e=>{e.vertexShader=e.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vIsoPos;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vIsoPos = position;`),e.fragmentShader=e.fragmentShader.replace("#include <common>",`#include <common>
varying vec3 vIsoPos;`).replace("#include <clipping_planes_fragment>",`#include <clipping_planes_fragment>
`+Me)};const N=new ne({side:oe,uniforms:{uMatA:{value:.34}},vertexShader:"varying vec3 vVN; varying vec3 vIsoPos; void main(){ vIsoPos = position; vVN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",fragmentShader:`uniform float uMatA; varying vec3 vVN; varying vec3 vIsoPos; void main(){ ${Me} gl_FragColor = vec4(normalize(vVN)*0.5+0.5, uMatA); }`}),m=c.tree.clone(!0);m.traverse(e=>{e.isMesh&&(e.material=U,e.castShadow=!0,e.receiveShadow=!0)});const D=c.island.clone(!0),x=new Set;D.traverse(e=>{e.isMesh&&(e.material=S,e.receiveShadow=!0,x.add(e))});const p=Ye(c.rosettes,R,n),u=we(2,3,.62);u.setAttribute("aRosette",new se(p.rosette,4)),u.setAttribute("aLeaf",new se(p.leaf,4)),u.setAttribute("aPad",new se(p.pad,4));const g=new ne({name:"TerminaliaFoliage",side:oe,uniforms:o,vertexShader:be(!1),fragmentShader:We}),I=new ne({side:oe,uniforms:{...o,uMatA:{value:.89},uInflate:{value:1.75}},vertexShader:be(!0),fragmentShader:Be});I.userData.keep=!0,N.userData.keep=!0;const T=new ye(u,g,p.count);T.instanceMatrix.array.set(p.matrices),T.instanceMatrix.needsUpdate=!0,T.frustumCulled=!1,T.castShadow=!1;const j=220,E=we(2,2,.62),P=new Float32Array(j*4);E.setAttribute("aLoose",new se(P,4));const Y=new ne({name:"LooseLeaf",side:oe,uniforms:o,vertexShader:ze(!1),fragmentShader:He}),Q=new ne({side:oe,uniforms:{uAtlas:o.uAtlas,uMatA:{value:.89}},vertexShader:ze(!0),fragmentShader:Xe});Q.userData.keep=!0;const F=new ye(E,Y,j);F.frustumCulled=!1;const r=Array.from({length:j},()=>({on:0,p:new y,v:new y,r:new Ee,w:new y,t:0,s:.3,land:0})),s=new he,v=new Se,b=new y;for(let e=0;e<j;e++)s.makeScale(0,0,0),F.setMatrixAt(e,s);const l=Ne(7),_=new Oe;_.add(D,m,T,F);function H(e){t=e;for(let i=0;i<j;i++)r[i].on=0,P[i*4+3]=0,s.makeScale(0,0,0),F.setMatrixAt(i,s);F.instanceMatrix.needsUpdate=!0,E.attributes.aLoose.needsUpdate=!0;for(const i of o.uTouchO.value)i.set(0,-99,0,-99);w=0,k=0,t.scene.add(_),t.registerObject(_,{customNd:i=>i===T?I:i===F?Q:x.has(i)?N:null}),t.sun.position.set(-60,90,70),t.sun.shadow.camera.left=-22,t.sun.shadow.camera.right=22,t.sun.shadow.camera.top=22,t.sun.shadow.camera.bottom=-22,t.sun.shadow.camera.near=1,t.sun.shadow.camera.far=320,t.sun.shadow.camera.updateProjectionMatrix(),o.uSunDir.value.copy(t.sun.position).normalize(),t.renderer.shadowMap.needsUpdate=!0}const z=ue(0,{k:26,c:10.5}),O=ue(1,{k:26,c:10.5}),A=ue(.18,{k:18,c:8});let f=ce(320),C=320,k=0,w=0,q=0;function Z(e,i=!1){C=(e%365+365)%365,f=ce(C);const L=.15+.85*Math.max(0,Math.min(1,f.flush)),h=Math.abs(f.turn-z.t)>.45,a=Math.abs(L-O.t)>.45;return z.t=f.turn,O.t=L,(i||h)&&(z.x=z.t,z.v=0),(i||a)&&(O.x=O.t,O.v=0),t.wake(),f}function J(e){A.t=re(.18+e,.18,1.2),w=Math.max(w,2.5+e*3),t.setLive(!0)}function W(e){const i=c.rosettes;for(let L=0;L<e;L++){const h=r.find(a=>!a.on);if(!h)return;for(let a=0;a<30;a++){const $=Math.floor(l()*(i.length/R))*R;if(i[$+9]<0||i[$+1]<4)continue;h.on=1,h.land=0,h.t=0,h.p.set(i[$],i[$+1],i[$+2]),h.v.set((l()-.5)*.4,-.2,(l()-.5)*.4),h.r.set(l()*6.28,l()*6.28,l()*6.28),h.w.set((l()-.5)*6,(l()-.5)*6,(l()-.5)*6),h.s=.26+l()*.14;const X=r.indexOf(h),De=z.x>.05?.55+l()*.5:.08+l()*.3;P[X*4]=De,P[X*4+1]=Math.floor(l()*4),P[X*4+2]=l(),P[X*4+3]=1;break}}E.attributes.aLoose.needsUpdate=!0}function K(e,i=1){const L=q++%4;o.uTouchO.value[L].set(e.origin.x,e.origin.y,e.origin.z,o.uTime.value),o.uTouchD.value[L].set(e.direction.x,e.direction.y,e.direction.z,re(i,0,1.6)),w=Math.max(w,3.2),t.setLive(!0)}const ee=(e,i)=>Math.hypot(e+.5,i)<5.6?.12:-.82;function B(e){let i=!1;if(ve(z,e)&&(i=!0),ve(O,e)&&(i=!0),ve(A,e)&&(i=!0),o.uTurn.value=z.x,o.uFlushG.value=O.x,o.uWind.value=A.x,A.t>.2&&Math.abs(A.x-A.t)<.05&&(A.t=.18),w>0){w-=e,o.uTime.value+=e,o.uGust.value=.5+.5*Math.sin(o.uTime.value*.7);const h=z.x>0?re((1.38-z.x)/.9,0,1):1,a=f.fallRate/60*(.6+A.x*5);if(k+=e*Math.min(6,a*2.5)*(h>.05?1:0),k>1){const $=Math.floor(k);k-=$,W($)}}let L=!1;for(let h=0;h<j;h++){const a=r[h];if(!a.on)continue;if(L=!0,a.t+=e,a.land)a.t-a.land>6&&(a.on=0,P[h*4+3]=0,E.attributes.aLoose.needsUpdate=!0);else{a.v.y+=(-1.6-a.v.y*1.8)*e,a.v.x+=(o.uWindDir.value.x*A.x*1.2-a.v.x*.8+Math.sin(a.t*3+h)*.9)*e,a.v.z+=(o.uWindDir.value.z*A.x*1.2-a.v.z*.8+Math.cos(a.t*2.6+h)*.9)*e,a.p.addScaledVector(a.v,e),a.r.x+=a.w.x*e,a.r.y+=a.w.y*e,a.r.z+=a.w.z*e;const X=ee(a.p.x,a.p.z);a.p.y<=X&&(a.p.y=X+.01,a.land=a.t,a.r.x=-Math.PI/2+(l()-.5)*.3,a.r.z=0)}const $=a.land?re(1-(a.t-a.land-4)/2,0,1):1;v.setFromEuler(a.r),b.setScalar(a.s*$),s.compose(a.p,v,b),F.setMatrixAt(h,s)}return L&&(F.instanceMatrix.needsUpdate=!0,i=!0),w<=0&&!L&&t.setLive(!1),i}function V(e){o.uNight.value=e?1:0,o.uLight.value=e?.75:1,t.wake()}const ae={group:_,leafCount:p.count,setDay:Z,gust:J,touch:K,update:B,setNight:V,get season(){return f},get doy(){return C}};return{attach:H,api:ae}}const le=["1月","2月","3月","4月","5月","6月","7月","8月","9月","10月","11月","12月"],te=n=>n/12*365;function Ae(n){const t=ce(n),c=t.turn>0?Math.min(1,Math.max(0,(t.turn-.25)*.95)):0,M=t.flush<.95?(1-t.flush)*.9:0,o=ke(c,.3,M,.5).map(S=>Math.round(255*Math.pow(Math.min(1,S*2.1),1/2.2)));return t.fallen>.85&&t.flush<.12?"rgb(150, 128, 104)":`rgb(${o.join(",")})`}const me={ink:0,clay:.5,real:1,lens:1};function tt({phone:n}){const[t,c]=G.useState(()=>{const r=_e();return r.getMonth()+(r.getDate()-1)/31}),[M,R]=G.useState("real"),[o,U]=G.useState(!1),[S,N]=G.useState(!1),[m,D]=G.useState(0),x=G.useRef(null),p=G.useRef(null),u=G.useRef(null),g=G.useRef({v:t,t:performance.now()}),I=G.useMemo(()=>ce(te(t)),[t]),T=G.useMemo(()=>Array.from({length:48},(r,s)=>Ae(te((s+.5)/4))),[]),j=Ae(te(t));G.useLayoutEffect(()=>{const r=x.current;let s=!1,v;try{v=Re({host:r,reveal:0,ortho:!1,creaseLo:.36,creaseHi:.72,depthScale:.76,realInk:.03,view:n?{az:34,el:8,dist:74,tx:-1.2,ty:6.4,tz:-.2,fov:28}:{az:34,el:7,dist:58,tx:-1.8,ty:6.9,tz:-.2,fov:26},orbit:{az:!0,el:!0,zoom:!0,elMin:2,elMax:60},maxDpr:n?1.5:1.75,onFrame:l=>u.current?.update(l)??!1})}catch{N(!0);return}p.current=v,v.U.uInkR.value=0,v.hold(!0),Qe(v,{density:n?.3:.42}).then(async l=>{if(s||(l.setDay(te(t),!0),l.setNight(fe()),await v.precompile(),s))return;v.hold(!1),u.current=l,l.setDay(te(t),!0),l.setNight(fe()),D(l.leafCount),U(!0);const _=v.project(new y(0,.6,0)),H=[_.x/v.size.width,1-_.y/v.size.height];v.inkIn(H,1.25),window.setTimeout(()=>{s||v.develop(me[M],H,1.7)},950)}).catch(()=>U(!1));const b=new MutationObserver(()=>u.current?.setNight(fe()));return b.observe(document.documentElement,{attributes:!0,attributeFilter:["data-theme"]}),()=>{s=!0,b.disconnect(),v.dispose(),p.current=null,u.current=null}},[n]);const E=r=>{const s=performance.now(),v=Math.max(16,s-g.current.t),b=Math.abs(r-g.current.v)/(v/1e3);g.current={v:r,t:s},c(r),u.current?.setDay(te(r)),b>.4&&u.current?.gust(Math.min(1,b/14))},P=r=>{R(r);const s=p.current;if(s&&(s.setLoupe(r==="lens"?n?.17:.15:0,!0),Math.abs(s.reveal-me[r])>.01)){const v=s.project(new y(0,.6,0));s.develop(me[r],[v.x/s.size.width,1-v.y/s.size.height],1.2)}},Y=G.useRef({x:0,y:0,t:0}),Q=r=>{const s=p.current,v=u.current;if(!s||!v||r.buttons)return;const b=performance.now(),l=Y.current,_=Math.hypot(r.clientX-l.x,r.clientY-l.y)/Math.max(8,b-l.t);b-l.t>70&&_>.25?(v.touch(s.rayAt(r.clientX,r.clientY),Math.min(1.4,_*.9)),Y.current={x:r.clientX,y:r.clientY,t:b}):b-l.t>70&&(Y.current={x:r.clientX,y:r.clientY,t:b})};G.useEffect(()=>(window.__tree={month:E,mode:P,get stage(){return p.current},get ctrl(){return u.current}},()=>{delete window.__tree}));const F=Math.floor(t)%12;return d.jsxs("div",{className:"tree",children:[d.jsx(Ge,{kicker:"榄仁 · Terminalia catappa",title:"榄仁",sub:"北门入口与一号教学楼前，各立一株大叶榄仁。拖动月份，看它的一年。"}),d.jsxs("div",{className:"tree-body","data-rv":!0,children:[d.jsxs("figure",{className:"tree-photo",children:[d.jsx("img",{src:"img/web/lanshu-1600.jpg",alt:"海南中学校园里的大叶榄仁树，枝干横展",loading:"lazy",decoding:"async"}),d.jsx("figcaption",{children:"校园里的百年榄仁 · 图：海南中学官网"})]}),d.jsxs("div",{className:"tree-fig",children:[d.jsxs("div",{className:"tree-stage"+(o?" is-ready":""),onPointerMove:Q,children:[d.jsx("div",{ref:x,className:"tree-canvas","aria-label":`三维榄仁树 · ${le[F]} · ${I.label}。拖动可环绕。`,role:"img"}),!o&&d.jsx("div",{className:"tree-wait",children:S?"这台设备没有可用的 WebGL，三维榄仁无法显示；左侧照片与下方月份仍可使用。":"正在载入真实的榄仁树…"}),d.jsx("div",{className:"tree-modes",children:d.jsx(Te,{size:"sm",value:M,onChange:P,label:"表达",options:[{id:"ink",label:"线稿"},{id:"clay",label:"白模"},{id:"real",label:"实景"},{id:"lens",label:"透镜"}]})})]}),d.jsxs("div",{className:"tree-phase",children:[d.jsx("b",{children:le[F]}),d.jsx("span",{children:I.label}),d.jsx("span",{className:"demo-tag",children:"推演"})]}),d.jsx(je,{value:t,min:0,max:11.99,step:.01,onChange:E,format:r=>le[Math.floor(r)%12],label:"月份",tint:j,onGrab:r=>{r||u.current?.gust(.05)},backdrop:d.jsx("div",{className:"tree-ribbon",children:T.map((r,s)=>d.jsx("i",{style:{background:r}},s))})}),d.jsx("div",{className:"tree-months","aria-hidden":"true",children:le.map((r,s)=>d.jsx("span",{className:s===F?"is-on":"",children:s+1},s))})]})]}),d.jsx(Pe,{kicker:"Notes",title:"关于这株树",children:d.jsxs("p",{className:"prose",children:["右边是 HAIZ 已有的真实榄仁资产：",d.jsx("code",{children:"tree.glb"})," 的树干与板根（约 25 万顶点）、10,947 个叶簇展开的 ",m?m.toLocaleString():"约三万"," 片叶，和它站立的太湖石岛；同一个模型、同一台相机，画成线稿、白模或实景，像素对齐（Experiment 003 的同源显影）。 每片叶有自己的萌发时间；月份滑块驱动的是主站「年轮」使用的物候模型：旧叶先转红、各自落下，新梢在早春抽出古铜色的嫩叶再转绿。它是对海口一带大叶榄仁常见物候的推演，不是这株树的逐年观测，模型也是树种的概念模型而非实测。",d.jsx(Fe,{children:"物候为推演"})]})})]})}export{tt as default};
