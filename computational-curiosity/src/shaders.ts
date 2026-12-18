// GLSL ES 3.00 shaders for the swarm. Generated from the live page, then kept by hand.

/** Full-screen triangle. */
export const VS_QUAD = `#version 300 es
void main(){vec2 p=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.;gl_Position=vec4(p*2.-1.,0.,1.);}`;

/** Shared header: precision and a hash for per-grain randomness. */
export const COMMON = `#version 300 es
precision highp float; precision highp sampler2D; precision highp int;
uvec3 pcg3(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 h3(ivec2 p,int s){return vec3(pcg3(uvec3(uint(p.x),uint(p.y),uint(s))))/4294967295.0;}
`;

/** One simulation step per grain: home spring, flock ribbon, pointer push, scatter-in intro, vortex implosion and explosion. */
export const FS_SIM = COMMON + `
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
  // ending: implode straight in, explode straight out to the edges, snap back into the letters
  // (the page script then runs the chroma glitch on the real text)
  if(uBoom>=0.){vec3 C=vec3(uOrigin,0.);vec3 D=P-C;float dl=max(length(D),1.);vec3 dir=D/dl;
    float b=uBoom;
    if(b<0.55){float g=smoothstep(0.,0.55,b);float k=30.+260.*g*g;
      a=(C+dir*(4.+22.*r.x)-P)*k-2.*sqrt(k)*v;}
    else if(b<1.0){
      // straight out along each grain's own direction, stopping near the screen edge
      vec2 od=normalize(dir.xy+(r2.xy-0.5)*0.2+1e-4);
      float ex=od.x>0.?(uSize.x-C.x)/od.x:C.x/max(-od.x,1e-4);
      float ey=od.y>0.?(uSize.y-C.y)/od.y:C.y/max(-od.y,1e-4);
      vec3 T=vec3(C.xy+od*min(ex,ey)*(0.72+0.24*r.y),(r2.z-0.5)*uD*0.15);
      float k=mix(900.,160.,smoothstep(0.55,0.75,b));
      a=(T-P)*k-2.*sqrt(k)*v;}
    else {float k=260.;a=-o*k-2.*sqrt(k)*v;}}
  v+=a*uDt; float sp=length(v); float cap=uBoom>=0.?4400.:2600.; if(sp>cap) v*=cap/sp;
  o+=v*uDt;
  if(f<0.002&&length(o)<1.1&&wait<=0.){o=vec3(0.);v=vec3(0.);}
  oPos=vec4(o,f+wr); oVel=vec4(v,f>0.5?0.:wait);
}`;

/** Grains under freshly edited text are flicked off and fall back into place. */
export const FS_DIFF = COMMON + `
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

/** Places and sizes each grain, motion-streaked, tinted while in flight. */
export const VS_GRAIN = COMMON + `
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

/** Draws one grain as a soft streak. */
export const FS_GRAIN = `#version 300 es
precision highp float; in vec4 vInk; in float vSoft; flat in vec2 vDir; flat in vec3 vGeo; out vec4 o;
void main(){vec2 p=(gl_PointCoord-0.5)*vGeo.z;float t=clamp(dot(p,vDir),-vGeo.y,vGeo.y);float d=length(p-vDir*t);
float w=mix(1.,smoothstep(vGeo.x+0.35,max(vGeo.x-0.9,0.),d),vSoft);o=vInk*w;}`;

/** Composites the page picture and the grains over the transparent canvas. */
export const FS_COMP = COMMON + `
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
