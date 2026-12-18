"use strict";
(() => {
  // src/shaders.ts
  var VS_QUAD = `#version 300 es
void main(){vec2 p=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.;gl_Position=vec4(p*2.-1.,0.,1.);}`;
  var COMMON = `#version 300 es
precision highp float; precision highp sampler2D; precision highp int;
uvec3 pcg3(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 h3(ivec2 p,int s){return vec3(pcg3(uvec3(uint(p.x),uint(p.y),uint(s))))/4294967295.0;}
`;
  var FS_SIM = COMMON + `
uniform sampler2D uPos,uVel;
uniform vec2 uSize,uOrigin;
uniform float uCell,uD,uTime,uDt,uFlyT,uLandT,uScat,uHomeK,uBoom;
uniform vec4 uHold; uniform float uHoldW;
uniform vec4 uPtr,uWrite; uniform vec2 uWriteTo; uniform float uScatter; uniform vec3 uChase;
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oVel;
vec3 path(float t){
  return vec3(uSize.x*(0.52+0.25*sin(t*0.61+0.3)+0.08*sin(t*1.37+1.7)),
              uSize.y*(0.40+0.20*sin(t*0.83+2.1)+0.08*sin(t*1.91+0.4)),
              uD*(-0.10+0.20*sin(t*0.47+4.0)+0.08*sin(t*1.13+1.0)));}
vec3 flock(vec3 q,float br,float time){
  float t=time*0.80;
  float L=0.96+0.22*sin(time*0.23+1.0);
  float part=br*(0.5+0.5*sin(time*0.29+0.6));
  float tt=t-q.x*L+part*0.55;
  vec3 C=path(tt);
  vec3 T=normalize(path(tt+0.06)-C);
  if(uChase.z>0.) C=mix(C,vec3(uChase.xy,0.)+(C-path(t))*0.55,uChase.z);
  vec3 N=normalize(cross(T,vec3(0.,0.,1.))+vec3(1e-4,0.,0.));
  vec3 B=cross(T,N);
  float ph=1.5*sin(tt*0.8+0.5)+q.x*1.5+time*0.17+part*1.9;
  vec3 N2=cos(ph)*N+sin(ph)*B, B2=cos(ph)*B-sin(ph)*N;
  float m=min(uSize.x,uSize.y);
  float taper=1.0-0.6*q.x*q.x;
  float wd=m*(0.60-0.25*uChase.z)*(0.78+0.22*sin(tt*1.6+1.0))*taper*(1.-0.35*part);
  float th=m*0.06*taper;
  float wave=m*0.12*sin(q.y*3.2+q.x*2.8-time*2.1)*taper;
  return C+N2*(q.y*wd+part*m*0.16)+B2*(q.z*th+wave);}
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy);
  vec3 o=texelFetch(uPos,tc,0).xyz; vec4 v4=texelFetch(uVel,tc,0); vec3 v=v4.xyz; float wait=v4.w;
  vec2 home=(vec2(tc)+0.5)*uCell;
  vec3 r=h3(tc,1), r2=h3(tc,2);
  if(uScat>0.5){vec3 s=h3(tc,7);o=vec3(s.x*uSize.x-home.x,s.y*uSize.y-home.y,(s.z-0.5)*uD*0.6);v=vec3(0.);wait=0.2+2.3*h3(tc,8).x;}
  vec3 q=vec3(r.x*2.-1., r.y+r2.y-1., r.z+r2.z-1.);
  q.x=sign(q.x)*pow(abs(q.x),1.2);
  if(r2.x<0.025) q*=1.0+0.9*(1.-r2.x/0.025);
  vec3 tgt=flock(q,step(0.66,h3(tc,4).x),uTime);
  // the text being typed: its grains line up, enlarged, in front of the flock
  vec2 dd=max(uHold.xy-home,home-(uHold.xy+uHold.zw));
  float in3=1.-smoothstep(0.,5.,max(dd.x,dd.y));
  float wr=in3*smoothstep(0.,0.25,uHoldW*1.6-0.7*clamp((home.x-uHold.x)/max(uHold.z,1.),0.,1.)-0.35*r.y);
  float hold=0.;
  if(uWrite.w<0.5){hold=wr;wr=0.;}
  float f=0.;
  if(uFlyT>=0.){float d=length(home-uOrigin)/2100.+r.x*r.x*0.9; f=smoothstep(0.,0.5,uFlyT-d);}
  if(uLandT>=0.){float d=0.85*home.y/uSize.y+r.x*0.5; f=1.-smoothstep(0.,0.3,uLandT-d);}
  if(uBoom>=0.) f=max(f,smoothstep(0.,0.2,uBoom));
  f*=1.-hold;
  vec3 P=vec3(home,0.)+o;
  float zs=uD/(uD-uWrite.z);
  vec3 tw=vec3(uSize*0.5+(home-uWrite.xy)+(uWriteTo-uSize*0.5)/zs,uWrite.z);
  tgt=mix(tgt,tw,wr);
  float k=mix(mix(9.,24.,r.y),70.,wr);
  vec3 aF=k*(tgt-P)-2.*sqrt(k)*mix(0.82,1.,wr)*v;
  aF+=vec3(sin(P.y*0.013+uTime*1.3+r.z*6.),sin(P.x*0.011-uTime*1.1+r.x*6.),sin((P.x+P.y)*0.009+uTime*0.9))*240.*(1.-0.85*wr);
  aF+=(r2-0.5)*vec3(7000.,7000.,4000.)*uScatter*in3*(1.-wr);
  float s=uD/(uD-P.z); vec2 scr=uSize*0.5+(P.xy-uSize*0.5)*s; vec2 dp=scr-uPtr.xy; float dl=length(dp);
  if(uPtr.z>0.&&dl<uPtr.w){float w=1.-dl/uPtr.w; aF.xy+=dp/max(dl,1.)*w*w*uPtr.z; aF.z+=(r.z-0.5)*w*uPtr.z;}
  float dist=length(o);
  vec3 des=dist>1e-4?-o/dist*min(1500.*uHomeK,dist*9.*uHomeK+60.):vec3(0.);
  vec3 aH=(des-v)*14.;
  float arc=min(dist,160.)*smoothstep(3.,30.,dist);
  aH+=vec3(0.,0.,arc*9.);
  if(wait>0.){aH=-v*20.; wait=max(wait-uDt,0.);}
  vec3 a=mix(aH,aF,f);
  float lift=f*(1.-f)*4.;
  a+=lift*((r2-0.5)*vec3(2400.,2000.,3200.)+vec3(0.,-1300.,900.));
  // ending: implode straight in, hold the knot (trembling), then BAM - straight out, off the
  // screen and gone (the page script then brings the title back with a chroma glitch)
  if(uBoom>=0.){vec3 C=vec3(uOrigin,0.);vec3 D=P-C;float dl=max(length(D),1.);vec3 dir=D/dl;
    float b=uBoom;
    if(b<0.55){float g=smoothstep(0.,0.55,b);float k=30.+260.*g*g;
      a=(C+dir*(4.+22.*r.x)-P)*k-2.*sqrt(k)*v;}
    else if(b<1.25){float k=320.;
      float rr=(4.+22.*r.x)*(1.+0.35*smoothstep(0.7,1.25,b)*sin(b*90.+r.x*40.));
      a=(C+dir*rr-P)*k-2.*sqrt(k)*v;}
    else {vec3 od=normalize(vec3(dir.xy+(r2.xy-0.5)*0.15+1e-4,(r2.z-0.5)*0.5));
      a=od*((1.-smoothstep(1.25,1.31,b))*(22000.+30000.*r.y)+1800.);}}
  v+=a*uDt; float sp=length(v); float cap=uBoom>=0.?4400.:2600.; if(sp>cap) v*=cap/sp;
  o+=v*uDt;
  if(f<0.002&&length(o)<1.1&&wait<=0.){o=vec3(0.);v=vec3(0.);}
  oPos=vec4(o,f+wr); oVel=vec4(v,f>0.5?0.:wait);
}`;
  var FS_DIFF = COMMON + `
uniform sampler2D uPos,uVel,uPage,uPrev; uniform vec2 uSize; uniform float uCell; uniform int uSeed;
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oVel;
float changed(vec2 uv){vec4 a=texture(uPage,uv),b=texture(uPrev,uv);return smoothstep(0.06,0.2,length(a-b));}
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy); vec4 o=texelFetch(uPos,tc,0); vec4 v=texelFetch(uVel,tc,0);
  vec2 home=(vec2(tc)+0.5)*uCell; vec2 uv=home/uSize;
  float ch=changed(uv);
  for(int i=0;i<16;i++){float fi=float(i)+0.5; float rr=sqrt(fi/16.)*26.; float an=fi*2.39996;
    ch=max(ch,changed((home+vec2(cos(an),sin(an))*rr)/uSize)*(1.-rr/30.));}
  if(ch>0.05&&texture(uPage,uv).a>0.05&&o.w<0.5&&length(o.xyz)<5.){
    vec3 r=h3(tc,uSeed); float ang=r.x*6.2832; float rad=(4.+26.*r.y*r.y)*ch;
    o.xyz=vec3(cos(ang)*rad,sin(ang)*rad*0.6-rad*0.7,(8.+40.*r.z)*ch); v=vec4(0.,0.,0.,0.10*r.y*(1.-ch));
  }
  oPos=o; oVel=v;
}`;
  var VS_GRAIN = COMMON + `
uniform sampler2D uPos,uVel,uPage; uniform vec2 uSize; uniform ivec2 uGrid;
uniform float uCell,uD,uPx,uTint; uniform vec3 uHaze,uTintA,uTintB;
out vec4 vInk; out float vSoft; flat out vec2 vDir; flat out vec3 vGeo;
void main(){
  ivec2 tc=ivec2(gl_VertexID%uGrid.x,gl_VertexID/uGrid.x);
  vec4 o=texelFetch(uPos,tc,0);
  float d=length(o.xyz);
  float away=smoothstep(1.0,4.0,d);
  vec2 home=(vec2(tc)+0.5)*uCell;
  vec4 ink=texture(uPage,home/uSize);
  float air=smoothstep(1.0,6.0,d);
  if(away<=0.||ink.a<0.03){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vInk=vec4(0.);vSoft=0.;vDir=vec2(1.,0.);vGeo=vec3(0.);return;}
  vec3 P=vec3(home,0.)+o.xyz;
  float s=uD/(uD-P.z);
  vec2 scr=uSize*0.5+(P.xy-uSize*0.5)*s;
  gl_Position=vec4(scr.x/uSize.x*2.-1.,1.-scr.y/uSize.y*2.,0.,1.);
  vec3 r=h3(tc,3);
  float wr=clamp(o.w-1.,0.,1.); float fl=smoothstep(0.02,0.5,o.w);
  float size=uCell*uPx*mix(1.0,mix(1.0,mix(0.42+0.75*r.x*r.x,1.38+0.3*r.x,wr)*pow(s,1.6),fl),air);
  float al=away*mix(1.0,mix(1.0,0.82,fl),air);float tb=uTint*air*fl;al*=1.+1.8*tb;
  size*=1.+(0.5*r.y-0.25)*air*(1.-wr);
  if(size<1.5){al*=size*size/2.25;size=1.5;}
  vec3 v=texelFetch(uVel,tc,0).xyz;
  vec2 sv=v.xy*s+(P.xy-uSize*0.5)*s*s*v.z/uD; float sp=length(sv);
  float hl=min(sp*0.0045,2.0)*air*uPx*s*(1.-0.6*wr)*step(0.5,o.w);
  float rad=size*0.5;
  al*=1./(1.+1.27*hl/rad);
  gl_PointSize=size+2.*hl;
  vDir=sp>1.?sv/sp:vec2(1.,0.); vGeo=vec3(rad,hl,size+2.*hl);
  ink.rgb=mix(ink.rgb,mix(uTintA,uTintB,step(0.66,h3(tc,4).x))*ink.a,uTint*air*fl);
  float far=clamp(-P.z/uD,0.,1.)*air;
  ink.rgb=mix(ink.rgb,uHaze*ink.a,far*0.22*(1.-tb));
  vInk=ink*al*(1.-0.2*far); vSoft=air*fl;
}`;
  var FS_GRAIN = `#version 300 es
precision highp float; in vec4 vInk; in float vSoft; flat in vec2 vDir; flat in vec3 vGeo; out vec4 o;
void main(){vec2 p=(gl_PointCoord-0.5)*vGeo.z;float t=clamp(dot(p,vDir),-vGeo.y,vGeo.y);float d=length(p-vDir*t);
float w=mix(1.,smoothstep(vGeo.x+0.35,max(vGeo.x-0.9,0.),d),vSoft);o=vInk*w;}`;
  var FS_COMP = COMMON + `
uniform sampler2D uPage,uAcc,uPos; uniform vec2 uRes,uSize; uniform float uCell,uIdle,uShow; uniform ivec2 uGrid;
out vec4 o;
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; vec2 tv=vec2(uv.x,1.-uv.y);
  vec4 c=vec4(0.); float m=1.;
  if(uIdle<0.5){
    vec4 ac=texture(uAcc,uv); float cov=1.-exp(-3.6*ac.a); vec3 fc=ac.rgb/max(ac.a,1e-4);
    c=vec4(fc*cov,cov);
    vec3 off=texelFetch(uPos,min(ivec2(tv*uSize/uCell),uGrid-1),0).xyz; m=1.-smoothstep(1.0,4.0,length(off));
  }
  vec4 pg=texture(uPage,tv)*m*uShow;
  o=pg+c*(1.-pg.a);
}`;

  // src/swarm.ts
  var HAZE = [0.72, 0.74, 0.82];
  var MAX_ACC_PIXELS = 44e5;
  var HIDE_CLASS = "swarm-hidden";
  function createSwarm(opts) {
    const targets = typeof opts.targets === "string" ? Array.from(document.querySelectorAll(opts.targets)) : Array.isArray(opts.targets) ? opts.targets : [opts.targets];
    if (!targets.length) return null;
    const trigger = opts.trigger ?? "click";
    const maxGrains = opts.maxGrains ?? 9e5;
    const rgb = (c) => {
      const x = document.createElement("canvas").getContext("2d");
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      return [d[0] / 255, d[1] / 255, d[2] / 255];
    };
    const tintA = opts.tint ? rgb(opts.tint[0]) : [0, 0, 0];
    const tintB = opts.tint ? rgb(opts.tint[1]) : tintA;
    let tintK = opts.tint ? opts.tintStrength ?? 1 : 0;
    let boom = false;
    const chase = opts.chase ?? true;
    const canvas = document.createElement("canvas");
    Object.assign(canvas.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: String(opts.zIndex ?? 2147483e3)
    });
    const maybeGl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!maybeGl || !maybeGl.getExtension("EXT_color_buffer_float")) return null;
    const gl = maybeGl;
    document.body.appendChild(canvas);
    const style = document.createElement("style");
    style.textContent = `.${HIDE_CLASS}, .${HIDE_CLASS} * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; }`;
    document.head.appendChild(style);
    const savedCaret = targets.map((el) => el.style.caretColor);
    let hidden = false;
    let active = [];
    const inView = (el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    };
    const setHidden = (h) => {
      if (h === hidden) return;
      hidden = h;
      if (h) {
        active = targets.filter(inView);
        active.forEach((el) => {
          el.style.caretColor = getComputedStyle(el).color;
          el.classList.add(HIDE_CLASS);
        });
      } else {
        targets.forEach((el, i) => {
          el.classList.remove(HIDE_CLASS);
          el.style.caretColor = savedCaret[i];
        });
        active = [];
      }
    };
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const program = (vs, fs) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, "");
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    const setParams = (filter) => {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    const tex = (w, h, internal, filter) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      setParams(filter);
      return t;
    };
    const fbo = (ts) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      ts.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return f;
    };
    const bind = (unit, t) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    };
    const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pSim = program(VS_QUAD, FS_SIM), pDiff = program(VS_QUAD, FS_DIFF);
    const pGrain = program(VS_GRAIN, FS_GRAIN), pComp = program(VS_QUAD, FS_COMP);
    gl.bindVertexArray(gl.createVertexArray());
    let W = 0, H = 0, PW = 0, PH = 0, dpr = 1;
    let cell = 1, GW = 0, GH = 0, D = 1e3;
    let state = [], cur = 0;
    let acc = null, accW = 0, accH = 0;
    const pageTex = [gl.createTexture(), gl.createTexture()];
    let pageCur = 0, pageReady = false;
    const pageCanvas = document.createElement("canvas");
    const pctx = pageCanvas.getContext("2d");
    function allocate() {
      state.forEach((s) => {
        gl.deleteTexture(s.pos);
        gl.deleteTexture(s.vel);
        gl.deleteFramebuffer(s.fb);
      });
      if (acc) {
        gl.deleteTexture(acc.t);
        gl.deleteFramebuffer(acc.fb);
      }
      cell = Math.max(1, Math.sqrt(W * H / maxGrains));
      GW = Math.ceil(W / cell);
      GH = Math.ceil(H / cell);
      D = H * 1.35;
      state = [0, 1].map(() => {
        const pos = tex(GW, GH, gl.RGBA16F, gl.NEAREST), vel = tex(GW, GH, gl.RGBA16F, gl.NEAREST);
        const fb = fbo([pos, vel]);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return { pos, vel, fb };
      });
      const k = Math.min(1, Math.sqrt(MAX_ACC_PIXELS / (PW * PH)));
      accW = Math.max(2, Math.round(PW * k));
      accH = Math.max(2, Math.round(PH * k));
      const t = tex(accW, accH, gl.RGBA16F, gl.LINEAR);
      acc = { t, fb: fbo([t]) };
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function readColors() {
      const map = /* @__PURE__ */ new Map();
      active.forEach((el) => el.classList.remove(HIDE_CLASS));
      for (const el of active) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const p = n.parentElement;
          if (!map.has(p)) map.set(p, getComputedStyle(p).color);
        }
      }
      if (hidden) active.forEach((el) => el.classList.add(HIDE_CLASS));
      return map;
    }
    function rasterize() {
      pageCanvas.width = PW;
      pageCanvas.height = PH;
      pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pctx.clearRect(0, 0, W, H);
      pctx.textBaseline = "alphabetic";
      const colors = readColors();
      const range = document.createRange();
      for (const el of active) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const p = node.parentElement;
          const cs = getComputedStyle(p);
          if (cs.visibility === "hidden" || cs.display === "none") continue;
          pctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          pctx.fillStyle = colors.get(p) ?? "#000";
          const ascent = pctx.measureText("Hg").fontBoundingBoxAscent;
          const text = node.data;
          for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (/\s/.test(ch)) continue;
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const r = range.getClientRects()[0];
            if (!r || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
            pctx.fillText(ch, r.left, r.top + ascent);
          }
        }
      }
    }
    function upload() {
      if (!W || !H) return;
      rasterize();
      pageCur = 1 - pageCur;
      const put = (t) => {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pageCanvas);
        setParams(gl.LINEAR);
      };
      put(pageTex[pageCur]);
      if (!pageReady) {
        put(pageTex[1 - pageCur]);
        pageReady = true;
      }
    }
    let mode = "rest", clock = 0, modeT = 0, simNow = 0, activeUntil = 0;
    let idle = true, intro = false, touched = false, nextSpell = 6.2, seed = 1;
    let origin = [0, 0];
    let lastNow = 0, scheduled = false, pendingDiff = false, dead = false;
    let scatterNow = false, homeK = 1;
    const ptr = { x: -1e4, y: -1e4, t: 0, strike: 0 };
    const chaser = { x: 0, y: 0, w: 0 };
    const typing = { el: null, until: 0, w: 0 };
    const hold = new Float32Array(4);
    const write = { x: 0, y: 0, z: 0, tx: 0, ty: 0 };
    const rectOf = (el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    };
    const request = () => {
      if (scheduled || dead) return;
      scheduled = true;
      requestAnimationFrame(frame);
    };
    const wake = (ms) => {
      activeUntil = Math.max(activeUntil, performance.now() + ms);
      idle = false;
      request();
    };
    function fly(from = targets[0]) {
      if (mode === "fly") return;
      homeK = 1;
      setHidden(true);
      upload();
      mode = "fly";
      modeT = 0;
      idle = false;
      clock = 2.5;
      nextSpell = 6.2;
      const r = rectOf(from);
      origin = [r[0] + r[2] / 2, r[1] + r[3] / 2];
      request();
    }
    function land() {
      if (mode !== "fly") return;
      mode = "land";
      modeT = 0;
      intro = false;
      request();
    }
    const simTarget = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, state[1 - cur].fb);
      gl.viewport(0, 0, GW, GH);
      gl.disable(gl.BLEND);
    };
    const bindState = (p) => {
      bind(0, state[cur].pos);
      bind(1, state[cur].vel);
      gl.uniform1i(p.u.uPos, 0);
      gl.uniform1i(p.u.uVel, 1);
    };
    function updateHold(dt) {
      const want = typing.el && simNow < typing.until;
      typing.w = want ? Math.min(1, typing.w + dt * 1.5) : typing.w * (1 - Math.min(1, dt * 2.2));
      if (typing.el) {
        const t = rectOf(typing.el);
        hold.set([t[0] - 8, t[1] - 4, t[2] + 16, t[3] + 8]);
        const sc = Math.max(1, Math.min(1.5, 0.84 * W / t[2], 0.46 * H / t[3]));
        write.x = t[0] + t[2] / 2;
        write.y = t[1] + t[3] / 2;
        write.z = D * (1 - 1 / sc);
        write.tx = W / 2;
        write.ty = H * 0.4;
      }
    }
    function step(dt) {
      clock += dt;
      modeT += dt;
      simNow += dt;
      updateHold(dt);
      simTarget();
      gl.useProgram(pSim.p);
      bindState(pSim);
      const u = pSim.u;
      gl.uniform2f(u.uSize, W, H);
      gl.uniform2f(u.uOrigin, origin[0], origin[1]);
      gl.uniform1f(u.uCell, cell);
      gl.uniform1f(u.uD, D);
      gl.uniform1f(u.uTime, clock);
      gl.uniform1f(u.uDt, dt);
      gl.uniform1f(u.uFlyT, mode === "fly" ? modeT : -1);
      gl.uniform1f(u.uLandT, mode === "land" ? modeT : -1);
      gl.uniform4fv(u.uHold, hold);
      gl.uniform1f(u.uHoldW, typing.w < 3e-3 ? 0 : typing.w);
      const age = (performance.now() - ptr.t) / 1e3;
      const strength = Math.max(0, 1 - age / 1.6) * 9e3 + ptr.strike * 6e4;
      ptr.strike *= Math.pow(0.02, dt);
      gl.uniform4f(u.uPtr, ptr.x, ptr.y, strength, 120 + 160 * Math.min(1, ptr.strike * 3 + 0.25));
      gl.uniform4f(u.uWrite, write.x, write.y, write.z, mode === "fly" ? 1 : 0);
      gl.uniform2f(u.uWriteTo, write.tx, write.ty);
      gl.uniform1f(u.uScatter, typing.el && mode === "fly" && simNow > typing.until ? Math.max(0, 1 - (simNow - typing.until) / 0.9) : 0);
      gl.uniform1f(u.uScat, scatterNow ? 1 : 0);
      scatterNow = false;
      gl.uniform1f(u.uHomeK, homeK);
      gl.uniform1f(u.uBoom, boom && mode === "fly" && modeT < 3 ? modeT : -1);
      const on = chase && ptr.x > -5e3 && mode === "fly" ? 1 : 0;
      if (ptr.x > -5e3) {
        if (chaser.w < 0.01) {
          chaser.x = ptr.x;
          chaser.y = ptr.y;
        }
        const k = Math.min(1, dt * 2.5);
        chaser.x += (ptr.x - chaser.x) * k;
        chaser.y += (ptr.y - chaser.y) * k;
      }
      chaser.w += (on - chaser.w) * Math.min(1, dt * 1.5);
      gl.uniform3f(u.uChase, chaser.x, chaser.y, chaser.w);
      quad();
      cur = 1 - cur;
      if (mode === "land" && modeT > 4.2) {
        mode = "rest";
        activeUntil = performance.now() + 600;
      }
      if (mode === "fly" && !intro && simNow > typing.until + 3 && modeT > nextSpell) {
        typing.el = targets[0];
        typing.until = simNow + 2.6;
        nextSpell = modeT + 13;
      }
    }
    function clearState() {
      for (const s of state) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      idle = true;
    }
    function diffKick() {
      simTarget();
      gl.useProgram(pDiff.p);
      bindState(pDiff);
      bind(2, pageTex[pageCur]);
      bind(3, pageTex[1 - pageCur]);
      gl.uniform1i(pDiff.u.uPage, 2);
      gl.uniform1i(pDiff.u.uPrev, 3);
      gl.uniform2f(pDiff.u.uSize, W, H);
      gl.uniform1f(pDiff.u.uCell, cell);
      gl.uniform1i(pDiff.u.uSeed, 20 + seed++ % 1e3);
      quad();
      cur = 1 - cur;
    }
    function draw() {
      if (!idle) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
        gl.viewport(0, 0, accW, accH);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(pGrain.p);
        bind(0, state[cur].pos);
        bind(1, state[cur].vel);
        bind(2, pageTex[pageCur]);
        const g = pGrain.u;
        gl.uniform1i(g.uPos, 0);
        gl.uniform1i(g.uVel, 1);
        gl.uniform1i(g.uPage, 2);
        gl.uniform2f(g.uSize, W, H);
        gl.uniform2i(g.uGrid, GW, GH);
        gl.uniform1f(g.uCell, cell);
        gl.uniform1f(g.uD, D);
        gl.uniform1f(g.uPx, accW / W);
        gl.uniform3f(g.uHaze, ...HAZE);
        gl.uniform3f(g.uTintA, ...tintA);
        gl.uniform3f(g.uTintB, ...tintB);
        gl.uniform1f(g.uTint, tintK);
        gl.drawArrays(gl.POINTS, 0, GW * GH);
        gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, PW, PH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(pComp.p);
      bind(0, state[cur].pos);
      bind(2, pageTex[pageCur]);
      bind(5, acc.t);
      const c = pComp.u;
      gl.uniform1i(c.uPos, 0);
      gl.uniform1i(c.uPage, 2);
      gl.uniform1i(c.uAcc, 5);
      gl.uniform2f(c.uRes, PW, PH);
      gl.uniform2f(c.uSize, W, H);
      gl.uniform1f(c.uCell, cell);
      gl.uniform2i(c.uGrid, GW, GH);
      gl.uniform1f(c.uIdle, idle ? 1 : 0);
      gl.uniform1f(c.uShow, hidden ? 1 : 0);
      quad();
    }
    function frame(now) {
      scheduled = false;
      if (!W || dead) return;
      if (pendingDiff) {
        pendingDiff = false;
        if (mode !== "fly") {
          diffKick();
          wake(1900);
        }
      }
      const animating = mode !== "rest" || now < activeUntil;
      if (animating) step(Math.min(1 / 30, Math.max(1 / 240, (now - lastNow) / 1e3)));
      else if (!idle) {
        clearState();
        setHidden(false);
      }
      lastNow = now;
      draw();
      if (animating) request();
    }
    const isTarget = (n) => n instanceof Node && targets.some((t) => t.contains(n));
    const onKey = (e) => {
      touched = true;
      if (mode === "fly") intro = false;
      if (e.key === "Escape") land();
    };
    const onMove = (e) => {
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.t = performance.now();
    };
    const onDown = (e) => {
      touched = true;
      onMove(e);
      const el = e.target;
      if (isTarget(el) || mode === "fly") ptr.strike = mode === "fly" ? 1 : 0;
      if (trigger === "none" || isTarget(el) || el.closest("a,button,input,textarea,select,label,[contenteditable]")) return;
      if (mode === "fly") {
        if (e.pointerType === "mouse" || opts.touchLands !== false) land();
      } else if (mode === "rest" && trigger === "click") fly();
    };
    const onInput = (e) => {
      if (!isTarget(e.target)) return;
      upload();
      if (mode === "fly") {
        typing.el = targets.find((t) => t.contains(e.target)) ?? null;
        typing.until = simNow + 2.6;
      } else if (hidden) pendingDiff = true;
      request();
    };
    let reTimer = 0;
    const refreshSoon = () => {
      clearTimeout(reTimer);
      reTimer = window.setTimeout(() => {
        if (hidden) {
          upload();
          request();
        }
      }, 60);
    };
    addEventListener("keydown", onKey, true);
    addEventListener("pointermove", onMove);
    addEventListener("pointerdown", onDown);
    document.addEventListener("input", onInput);
    addEventListener("scroll", refreshSoon, true);
    let first = true;
    function resize(pw, ph) {
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      PW = pw;
      PH = ph;
      dpr = pw / W;
      if (!W || !H) return;
      canvas.width = PW;
      canvas.height = PH;
      allocate();
      upload();
      mode = "rest";
      idle = true;
      activeUntil = 0;
      setHidden(false);
      request();
      if (first) {
        first = false;
        start();
      }
    }
    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      const b = e.devicePixelContentBoxSize?.[0];
      if (b) resize(b.inlineSize, b.blockSize);
      else resize(Math.round(e.contentRect.width * devicePixelRatio), Math.round(e.contentRect.height * devicePixelRatio));
    });
    ro.observe(canvas);
    const ro2 = new ResizeObserver(refreshSoon);
    targets.forEach((t) => ro2.observe(t));
    function start() {
      const showText = () => targets.forEach((t) => {
        if (!hidden) t.classList.remove(HIDE_CLASS);
      });
      if (opts.intro === false || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        showText();
        return;
      }
      const introMs = opts.introMs ?? 5600;
      const go = () => {
        if (mode !== "rest") {
          showText();
          return;
        }
        setHidden(true);
        upload();
        scatterNow = true;
        homeK = 0.5;
        setTimeout(() => {
          homeK = 1;
        }, introMs);
        wake(introMs);
      };
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(go, 120));
    }
    document.fonts?.ready.then(refreshSoon);
    return {
      fly,
      land,
      tint(strength) {
        tintK = strength;
        boom = strength > 0;
      },
      stop() {
        mode = "rest";
        activeUntil = 0;
        intro = false;
        clearState();
        setHidden(false);
        request();
      },
      flightTime: () => mode === "fly" ? modeT : -1,
      refresh: () => {
        upload();
        request();
      },
      destroy() {
        dead = true;
        removeEventListener("keydown", onKey, true);
        removeEventListener("pointermove", onMove);
        removeEventListener("pointerdown", onDown);
        document.removeEventListener("input", onInput);
        removeEventListener("scroll", refreshSoon, true);
        ro.disconnect();
        ro2.disconnect();
        setHidden(false);
        style.remove();
        canvas.remove();
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    };
  }

  // src/game.ts
  var HOVER_WAIT = [1e4, 5e3, 5e3, 2e3];
  var TAPS = [2, 4, 7];
  var SHY_TAPS = 8;
  var TAP_GAP = 1500;
  var FIRST_FLIGHT = 1e4;
  var laterFlight = () => 5e3 + Math.random() * 15e3;
  var SKIPS = 4;
  var SKIPS_TOUCH = 8;
  var QUESTION = "do you miss to play with me?";
  var BEFORE_GLITCH = 5e3;
  var GLITCHES_OUT = 3;
  var GLITCHES_IN = 4;
  var BLANK_MS = 3e3;
  var title = document.getElementById("t");
  var ORIGINAL = title.textContent ?? "";
  var swarm = null;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    try {
      swarm = createSwarm({
        targets: title,
        trigger: "land",
        touchLands: false,
        // on phones a touch is for dragging the flock, not landing it
        maxGrains: innerWidth < 700 ? 35e4 : 9e5
      });
    } catch (err) {
      console.warn(err);
    }
  }
  if (!swarm) title.classList.remove("swarm-hidden");
  var flights = 0;
  var flying = false;
  var terminalMode = false;
  var skips = 0;
  var hoverTimer = 0;
  var flightTimer = 0;
  var landedAt = 0;
  var lastSkip = 0;
  var busyUntil = 0;
  var hoverNeeded = HOVER_WAIT[0];
  var taps = 0;
  var lastTap = 0;
  var cancelHover = () => {
    clearTimeout(hoverTimer);
    hoverTimer = 0;
  };
  var overTitle = (x, y) => {
    const r = title.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  var moveTitle = (dx, dy) => {
    title.style.transition = "none";
    title.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : "";
  };
  function landed() {
    flying = false;
    clearTimeout(flightTimer);
    hoverNeeded = HOVER_WAIT[flights] ?? laterFlight();
    landedAt = Date.now();
    taps = 0;
  }
  function startFlight() {
    hoverTimer = 0;
    if (!swarm || flying) return;
    swarm.fly();
    flying = true;
    flights++;
    const s = swarm;
    flightTimer = window.setTimeout(() => {
      landed();
      s.land();
    }, flights === 1 ? FIRST_FLIGHT : laterFlight());
  }
  function skipAway(px, py) {
    const baseX = title.offsetLeft, baseY = title.offsetTop;
    const w = title.offsetWidth, h = title.offsetHeight, margin = 12;
    let pick = null, farthest = [baseX, baseY], best = -1;
    for (let i = 0; i < 60; i++) {
      const x2 = margin + Math.random() * Math.max(0, innerWidth - w - 2 * margin);
      const y2 = margin + Math.random() * Math.max(0, innerHeight - h - 2 * margin);
      const cx = Math.max(x2, Math.min(px, x2 + w)), cy = Math.max(y2, Math.min(py, y2 + h));
      const d = Math.hypot(px - cx, py - cy);
      if (d > best) {
        best = d;
        farthest = [x2, y2];
      }
      if (d > 70) {
        pick = [x2, y2];
        break;
      }
    }
    const [x, y] = pick ?? farthest;
    moveTitle(x - baseX, y - baseY);
  }
  function resetRound(fadeIn = true) {
    title.classList.remove("term");
    title.textContent = ORIGINAL;
    moveTitle(0, 0);
    if (fadeIn) {
      title.style.opacity = "0";
      title.style.transition = "opacity .8s";
      requestAnimationFrame(() => requestAnimationFrame(() => {
        title.style.opacity = "1";
      }));
    }
    flying = false;
    flights = 0;
    skips = 0;
    terminalMode = false;
    taps = 0;
    hoverNeeded = HOVER_WAIT[0];
    busyUntil = Date.now() + 900;
    landedAt = 0;
  }
  var rand = (a, b) => a + Math.random() * (b - a);
  function glitchFrame() {
    const st = title.style;
    const top = rand(0, 60), slice = Math.random() < 0.3 ? 100 - top : rand(8, 100 - top);
    st.setProperty("--cx", `${-rand(0.03, 0.13).toFixed(3)}em`);
    st.setProperty("--cy", `${rand(-0.025, 0.025).toFixed(3)}em`);
    st.setProperty("--c1", `${top.toFixed(0)}%`);
    st.setProperty("--c2", `${(100 - top - slice).toFixed(0)}%`);
    const ptop = rand(0, 60), pslice = Math.random() < 0.3 ? 100 - ptop : rand(8, 100 - ptop);
    st.setProperty("--px", `${rand(0.03, 0.13).toFixed(3)}em`);
    st.setProperty("--py", `${rand(-0.025, 0.025).toFixed(3)}em`);
    st.setProperty("--p1", `${ptop.toFixed(0)}%`);
    st.setProperty("--p2", `${(100 - ptop - pslice).toFixed(0)}%`);
    st.setProperty("--mx", `${rand(-0.045, 0.045).toFixed(3)}em`);
    st.setProperty("--sk", `${rand(-9, 9).toFixed(1)}deg`);
    st.setProperty("--mo", Math.random() < 0.25 ? rand(0.2, 0.6).toFixed(2) : "1");
    const y = rand(15, 80), h = rand(3, 12);
    st.setProperty("--mclip", Math.random() < 0.55 ? `polygon(0 0,100% 0,100% ${y}%,0 ${y}%,0 ${y + h}%,100% ${y + h}%,100% 100%,0 100%)` : "none");
  }
  function chromaGlitch(bursts, done) {
    title.dataset.text = title.firstChild?.textContent ?? title.textContent ?? "";
    let n = 0;
    const burst = () => {
      title.classList.add("zz");
      const frames = 3 + Math.floor(Math.random() * 4);
      let f = 0;
      const frame = () => {
        glitchFrame();
        if (++f < frames) {
          setTimeout(frame, rand(30, 75));
          return;
        }
        setTimeout(() => {
          title.classList.remove("zz");
          if (++n < bursts) setTimeout(burst, rand(140, 520));
          else done?.();
        }, rand(30, 70));
      };
      frame();
    };
    burst();
  }
  function ending() {
    busyUntil = Infinity;
    chromaGlitch(GLITCHES_OUT, () => {
      title.style.visibility = "hidden";
      setTimeout(() => {
        resetRound(false);
        title.style.visibility = "";
        busyUntil = Infinity;
        chromaGlitch(GLITCHES_IN, () => {
          busyUntil = Date.now() + 600;
        });
      }, BLANK_MS);
    });
  }
  function terminal() {
    terminalMode = true;
    cancelHover();
    moveTitle(0, 0);
    title.classList.add("term");
    title.textContent = "";
    const text = document.createTextNode("");
    const caret = document.createElement("span");
    caret.className = "cur";
    title.append(text, caret);
    let i = 0;
    const type = () => {
      if (i < QUESTION.length) {
        text.data += QUESTION[i++];
        setTimeout(type, 55 + Math.random() * 95);
      } else {
        setTimeout(ending, BEFORE_GLITCH);
      }
    };
    setTimeout(type, 1100);
  }
  function onPointer(e) {
    if (flying || terminalMode || Date.now() < busyUntil) return;
    if (!overTitle(e.clientX, e.clientY)) {
      cancelHover();
      return;
    }
    const touch = e.pointerType !== "mouse";
    if (touch && e.type !== "pointerdown") return;
    const now = Date.now();
    if (flights >= (touch ? TAPS.length : HOVER_WAIT.length)) {
      cancelHover();
      if (now - landedAt <= 4500 || now - lastSkip <= 150) return;
      if (touch && skips === 0) {
        if (now - lastTap > TAP_GAP) taps = 0;
        lastTap = now;
        if (++taps < SHY_TAPS) return;
        taps = 0;
      }
      lastSkip = now;
      skipAway(e.clientX, e.clientY);
      if (++skips >= (touch ? SKIPS_TOUCH : SKIPS)) {
        terminalMode = true;
        setTimeout(terminal, 700);
      }
      return;
    }
    if (touch) {
      if (now - lastTap > TAP_GAP) taps = 0;
      lastTap = now;
      if (++taps >= TAPS[flights]) {
        taps = 0;
        startFlight();
      }
      return;
    }
    if (!hoverTimer) hoverTimer = window.setTimeout(startFlight, hoverNeeded);
  }
  addEventListener("pointermove", onPointer);
  addEventListener("pointerdown", onPointer);
  addEventListener("pointerdown", (e) => {
    if (flying && !terminalMode && e.pointerType === "mouse" && !title.contains(e.target)) landed();
  });
  addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse") cancelHover();
  });
  addEventListener("pointercancel", cancelHover);
  document.documentElement.addEventListener("mouseleave", cancelHover);
  addEventListener("blur", cancelHover);
  addEventListener("resize", () => {
    if (!terminalMode) moveTitle(0, 0);
  });
})();
