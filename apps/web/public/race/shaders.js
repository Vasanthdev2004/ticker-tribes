const horizon = `float hash(vec2 p){return fract(sin(dot(p,vec2(77.1,331.7)))*31771.435);}
float noise(vec2 q){
 vec2 p=floor(q),f=fract(q);f=f*f*(3.-2.*f);
 return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),mix(hash(p+vec2(0,1)),hash(p+vec2(1,1)),f.x),f.y);
}
vec3 skyColor(vec3 r){
 float u=atan(r.x,r.z),h=r.y;
 vec3 horizon=mix(mist,vec3(1.,.61,.35),.58*(1.-night)*float(mapId!=1));
 vec3 c=mix(horizon,upSky,smoothstep(.005,.47,h));
 c+=vec3(.05,.01,.04)*exp(-abs(h-.23)*16.);
 float rad=distance(r,sun);
 vec3 sunlight=mix(vec3(1.,.54,.18),vec3(.4,.72,1.),night);
 c+=sunlight*(.42*exp(-rad*5.)+.27*exp(-rad*14.));
 vec2 p=vec2(u*3.+clockT*.003,h*36.);
 float wisps=noise(p)+.48*noise(p*2.8)+.16*noise(p*6.2);
 c+=mix(vec3(1.,.82,.65),vec3(.53,.42,.96),night)*.26*smoothstep(1.,1.46,wisps);
 float s=mix(.078,.043,night);
 c=mix(c,mix(vec3(1.,.99,.75),vec3(.88,.98,1.),night),1.-smoothstep(s-.002,s,rad));
 if(night>.1)c+=vec3(.65)*step(.9985,hash(floor(vec2(u,h)*430.)))*smoothstep(.1,.5,h);
 for(int i=0;i<3;i++){
   float k=float(i);
   float shape=noise(vec2(u*3.,k*23.))+.24*noise(vec2(u*21.,k*5.))+.08*noise(vec2(u*85.,k));
   float m=(.02+.092*shape-.025*k)*(mapId==1 ? 1.38 : .83);
   vec3 ridge=mix(mist,upSky,.30+k*.19)*(.91-.09*k);
   if(h<m)c=mix(ridge,mist,.45*exp(-abs(h)*51.));
 }
 c+=.014*(hash(gl_FragCoord.xy)-.5);
 return c;
}`;

export const meshVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 pt;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 albedo;
layout(location=3) in vec3 style;
layout(location=4) in vec4 placement;
layout(location=5) in vec4 stretch;
uniform int arrangement, mapId;
uniform highp sampler2D route;
uniform vec3 accent;
uniform mat3 view,model;
uniform vec3 eye,offset;
uniform vec4 lens;
uniform float spin, steer, packedScale, clockT;
out vec3 world, n, col;
out vec2 uv;
flat out int tag;
out vec3 local;
void main(){
  vec3 p = packedScale > 0. ? pt * packedScale : pt;
  vec3 m = normal;
  tag=int(style.x+0.5); uv=style.yz; local=p;
  // Atlas row 3 is the ticker plate. Source UVs cover the full GLB material.
  if(packedScale>0. && tag==6) uv=vec2(.26,.37695)+uv/255.*vec2(.48,.1211);
  if(tag==21){
    uv=vec2(0.,34.);
    float turn=.6*clockT;
    mat2 rotor=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
    p.xy=rotor*(p.xy-uv)+uv; m.xy=rotor*m.xy;
  }
  if(tag==18){
    vec2 hub=vec2(sign(p.x)*10.8,11.2);
    float angle=clockT*2.6*sign(p.x);
    mat2 fan=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
    p.xy=fan*(p.xy-hub)+hub;m.xy=fan*m.xy;
  }
  if(tag==7||tag==9){
    float z=p.z<0.?-1.42:1.40;
    mat2 rot=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
    p.yz=rot*(p.yz-vec2(.349,z))+vec2(.349,z);m.yz=rot*m.yz;
    if(z>0. && packedScale>0.){
      vec2 pivot=vec2(sign(p.x)*.95,z);
      mat2 turn=mat2(cos(steer),-sin(steer),sin(steer),cos(steer));
      p.xz=turn*(p.xz-pivot)+pivot;m.xz=turn*m.xz;
    }
  }
  col=albedo;
  if(arrangement==0){
    world=model*p+offset;
    n=model*m;
  }else{
    // The same per-vertex offset at tile boundaries keeps kerbs, shoulders
    // and painted lines joined, even where the hill changes gradient.
    bool tile=arrangement==2;
    vec3 scale=stretch.xyz;
    // A quayside tile carries the next width in its last instance slot.
    if(tile && p.y<0. && stretch.w>0.) {
      scale.x=abs(p.x)<7.2 ? 1. : mix(scale.x,stretch.w,p.z/8.);
    }
    p*=scale;
    m/=scale;
    float z=placement.z+(tile?p.z:0.);
    float k=max(0.,z*.25);
    int idx=int(k);
    vec4 base=mix(texelFetch(route,ivec2(idx,0),0),texelFetch(route,ivec2(idx+1,0),0),fract(k));
    base.z+=min(z,0.);
    mat2 yaw=mat2(cos(placement.w),-sin(placement.w),sin(placement.w),cos(placement.w));
    mat2 align=mat2(cos(base.w),-sin(base.w),sin(base.w),cos(base.w));
    if(tile) p.z=0.;
    p.xz=align*(yaw*p.xz + vec2(placement.x,0.));
    world=base.xyz+p+vec3(0.,placement.y,0.);
    if(tag==13) world.y=-2.75; // Sea level is independent of the road profile.
    m.xz=align*yaw*m.xz;
    n=m;
    if(tag==5||tag==27||tag==28||tag==29||tag==31||tag==32||tag==33) uv=vec2(local.x,z);
    if(tag==22) uv=uv/255.;
    if(tag==26) {
      uv=uv/255.;
      if(scale.x<0.) uv.x=1.-uv.x;
      uv=vec2(.003+.994*uv.x,(stretch.w+.016+.968*uv.y)/8.);
      tag=6;
    }
    if(tag==24) {col=accent; tag=3;}
    if(tag==23) {
      vec3 shade=stretch.w<.5?vec3(.86,.25,.08):stretch.w<1.5?vec3(.18,.32,.61):stretch.w<2.5?vec3(.055,.42,.45):vec3(.64,.49,.18);
      col=shade*(.68+.29*albedo.b);
    }
    if(tag==30){
      col=stretch.w>0.?vec3(.13,1.,.67):vec3(1.,.09,.24);
      if(tile) col*=.15+.84*clamp(local.z/36.,0.,1.);
      tag=10;
    }
  }
  vec3 d=view*(world-eye);
  gl_Position=vec4(d.x*lens.x+d.z*lens.z,d.y*lens.y+d.z*lens.w,d.z*1.00064-.3201,d.z);
}`;

export const meshFS = `#version 300 es
precision highp float;
in vec3 world,n,col,local;
in vec2 uv;
flat in int tag;
uniform sampler2D sheet, roadShade;
uniform vec3 eye,paint,sun,mist,upSky;
uniform float night,clockT,gas,brake,ghost,garage;
uniform vec3 driver;
uniform float cover;
uniform int mapId;
out vec4 color;
${horizon}
float shadeAt(vec2 position){
  float t=clamp(position.y/1024.,0.,4.999);
  vec2 st=vec2((floor(t)+clamp(position.x/16.+.5,.02,.98))*.2,fract(t));
  return texture(roadShade,st).r*(1.-.55*night);
}
float spec(float v,float p){return pow(max(v,0.),p);}
void main(){
  vec3 N=normalize(n),V=normalize(eye-world);
  if(dot(N,V)<0.)N=-N;
  vec3 R=reflect(-V,N);
  float D=length(world-eye),nd=clamp(dot(N,V),0.,1.);
  float fres=pow(1.-nd,3.);
  float occl=.56+.26*max(N.y,0.)+.22*max(dot(N,sun),0.)+.08*N.x;
  vec3 light=mix(vec3(1.,.967,.95),vec3(.77,.82,1.),night);
  vec3 c=col*occl*light;
  float a=1.;
  if(tag==1||tag==2||tag==7||tag==16||tag==19){
    vec3 env=mix(mist,upSky,smoothstep(-.02,.65,R.y));
    float band=1.-smoothstep(.0,.12,abs(R.y-.07));
    vec3 base=tag==1?paint*col:col;
    float sheen=spec(dot(R,sun),42.);
    vec3 refl=mix(vec3(.065,.078,.12),env,smoothstep(-.14,.1,R.y));
    refl+=vec3(1.,.86,.58)*sheen*(1.-night*.6);
    refl+=vec3(.7,.93,1.)*band*.45;
    float rim=spec(dot(R,normalize(vec3(-.65,.35,-.5))),55.);
    // Reflected strips from the overhead light racks and the pit fascia.
    // The bands travel across the panels as the user orbits the car.
    float strip=abs(R.y+.13*R.x+.06*local.y-.12);
    float ceiling=abs(R.y-.62+.10*local.x-.08*local.z);
    vec3 softbox=vec3(.78,.89,1.)*(.55*exp(-strip*42.)+.64*exp(-ceiling*30.));
    softbox+=vec3(.44,.63,1.)*spec(dot(R,normalize(vec3(-.78,.36,-.44))),15.)*.55;
    softbox+=vec3(1.,.62,.36)*spec(dot(R,normalize(vec3(.65,.07,.52))),17.)*.83;
    refl+=softbox*mix(.45,1.,garage);
    if(tag==2){
      c=mix(vec3(.019,.047,.09),refl,.24+.72*fres)+rim*.42;
      c*=.82+.18*smoothstep(.55,1.21,local.y);
    }else{
      c=base*(.67+.29*max(N.y,0.)+.39*max(dot(N,sun),0.)+.045*N.x);
      c+=refl*(.07+.42*fres+.17*band)+vec3(.85,.97,1.)*rim*.85;
      c+=vec3(1.,.83,.57)*spec(dot(R,sun),150.)*1.5;
      c+=vec3(.13,.19,.28)*pow(abs(dot(R,normalize(vec3(.3,1.,.45)))),6.);
      c*=.76+.24*smoothstep(.1,.63,local.y);
      if(tag==1){
       c+=vec3(.2,.25,.35)*smoothstep(.63,.92,local.y)*(.25+.75*fres);
       c+=vec3(.21,.24,.31)*spec(dot(R,normalize(vec3(-.61,.34,.68))),26.);
      }
    }
    if(tag==1 || tag==19){
      c=mix(c,c*vec3(.77,.82,1.),.6);
      c+=softbox*(.28+.42*fres)*mix(.5,1.,garage);
    }
    if(tag==7||tag==16)c=c*.63+refl*(.31+.37*fres)+softbox*.38;
    if(tag!=16 && cover>0.){
      float pulse=pow(.5+.5*cos(driver.y*.5236+local.z+R.y*3.),5.);
      vec3 strip=mapId==0?vec3(.18,1.,.84):mapId==1?vec3(1.,.55,.24):mix(vec3(.96,.12,.35),vec3(.04,.72,1.),smoothstep(-.1,.2,N.x));
      c=mix(c,c*.42+strip*(.056+.46*fres+.16*max(N.y,0.))*(.4+pulse),cover);
    }
  }else if(tag==3)c=col;
  else if(tag==4){
    float u=abs(N.x)>.5?world.z:world.x;
    vec2 grid=vec2(u*.64,world.y*.55);
    vec2 f=fract(grid);
    float r=hash(floor(grid));
    float mask=step(.19,f.x)*step(.17,f.y)*step(f.y,.81);
    vec3 window=mix(vec3(1.,.6,.23),vec3(.35,.85,1.),step(.45,hash(vec2(floor(world.x/15.),25.))));
    c=mix(col*occl,mix(mist,upSky,clamp(world.y*.013,0.,1.)),.09+.14*fres);
    c+=mask*(step(.66-night*.19,r)*(.21+.54*night)*window+.045);
  }else if(tag==5){
    float road=abs(uv.x);
    float speckle=hash(floor(uv*43.))-.5;
    float rubber=(1.-smoothstep(.22,.42,abs(mod(road+2.2,4.4)-1.26)));
    float close=1.-smoothstep(6.,72.,D);
    float grain=hash(floor(uv*127.))-.5;
    float wear=noise(uv*vec2(3.,.19))*.6+noise(uv*.58)*.4;
    float joint=1.-smoothstep(.0,.036+fwidth(uv.y),abs(mod(uv.y+.05,16.)-.05));
    float seams=1.-smoothstep(.0,.015+fwidth(uv.x),abs(road-3.25));
    vec3 asphalt=mix(vec3(.131,.148,.19),vec3(.073,.088,.139),night);
    if(mapId==1)asphalt=vec3(.205,.185,.188);
    c=asphalt*(1.05-rubber*(.08+wear*.23)+.14*wear);
    c+=close*(speckle*.046+grain*.048-joint*.028-seams*.012);
    c*=1.-.36*smoothstep(5.4,7.2,road);
    float sky=spec(dot(R,sun),20.);
    c+=mist*(.12*fres+.16*sky);
    c+=vec3(.95,.69,.33)*.08*sky;
    c+=vec3(.02,.44,.42)*(.18+.23*night)*exp(-abs(road-6.6)*1.7);
    // Broken specular streaks from runway lamps, brake lamps and overhead rings.
    vec3 rim=mapId==0 ? vec3(.04,.68,.58) : mapId==1 ? vec3(.96,.39,.12) :
             (uv.x>0.?vec3(.04,.73,1.):vec3(1.,.09,.32));
    float stripe=.5+.5*cos(uv.y*.5236);
    float wet=.12+.64*night+.36*cover;
    float splash=hash(floor(uv*vec2(13.,87.)));
    c+=rim*wet*(.04+.17*stripe)*exp(-abs(road-4.85+splash*.28)*.81);
    c+=vec3(.1,.14,.22)*wet*pow(stripe,18.)*smoothstep(0.,.5,fres);
    vec2 rel=uv-driver.xy;
    vec2 lights=(vec2(abs(rel.x),rel.y)-vec2(.68,-2.58))*vec2(2.85,.88);
    c+=vec3(1.,.022,.016)*(.11+.2*driver.z+.11*night)*exp(-dot(lights,lights))*(.72+splash*.5);
    c*=.91+.09*smoothstep(.0,.8,abs(6.5-road));
    c*=1.-.25*cover;
    c+=.007*sin(uv.y*1.4+speckle*2.);
  }else if(tag==6){
    vec4 v=texture(sheet,uv,-.6);
    if(v.a<.4)discard;
    c=v.rgb;
  }else if(tag==8)c=col*(1.+brake*.9);
  else if(tag==9){
    float side=abs(N.x);
    float edge=1.-smoothstep(.003,.009,abs(length(local.yz-vec2(.349,local.z<0.?-1.42:1.40))-.312));
    c=col*occl+.052*side*edge+(.018+.045*fres)*max(N.y,.0);
  }
  else if(tag==10)c=col*(1.+.16*sin(clockT*4.+world.y*2.));
  else if(tag==11){
    float shade=length(max(abs(local.xz)-vec2(.8,1.85),0.)*vec2(1.34,.94));
    c=vec3(.003,.006,.015);a=.91*(1.-smoothstep(.15,1.,shade));
  }else if(tag==12){
    float r=length(uv);
    a=pow(max(0.,1.-r),2.)*.95;
    c=col;
  }else if(tag==13){
    vec2 p=world.xz;
    float chop=sin(p.x*2.5+clockT)*sin(p.y*2.8-.68*clockT)+sin(p.x*.42+p.y*1.1+clockT);
    float ripple=hash(floor(p*vec2(3.,12.)+chop));
    float gleam=spec(dot(sun,R),24.)*smoothstep(.16,.97,ripple+.21*chop);
    c=mix(col,mist,.18*fres)+vec3(1.,.6,.32)*gleam;
    c+=vec3(.10,.41,.62)*(.1*ripple+.045*chop);
    if(night>.5)c+=vec3(.07,.4,.75)*ripple*.23;
  }else if(tag==14){
    c=col*(.89+.11*cos(uv.y*120.));
  }else if(tag==15){
    c=col*(.12+gas*1.55);
  }else if(tag==17 || tag==18){
    float weave=sin((local.x+local.z)*300.)*sin((local.y+local.z)*270.);
    c=col*occl+vec3(.23,.29,.4)*(.18*fres+.05*weave+.23*spec(dot(R,sun),14.));
  }
  if(tag==20){
    // Enamel deck with engraved indexes. The alpha exposes the reflected GT.
    vec2 deck=local.xz;
    float r=length(deck);
    float px=max(fwidth(r),.002);
    float line=abs(r-3.51);
    float band=1.-smoothstep(.024,.024+px,line);
    float seam=1.-smoothstep(.014,.014+px,abs(r-3.39));
    float groove=1.-smoothstep(.005,.005+px,abs(r-3.12));
    float angle=atan(deck.y,deck.x);
    float marks=step(.94,cos(angle*112.))*step(3.20,r)*step(r,3.32);
    float grain=hash(floor(deck*205.))-.5;
    vec3 tint=mix(vec3(.24,.56,.96),vec3(.63,.92,1.),step(.91,cos(angle*6.)));
    c=vec3(.086,.103,.148)+.022*grain;
    c+=.11*mist*spec(dot(R,sun),21.);
    c+=vec3(.05,.083,.138)*exp(-.29*abs(deck.x+1.3*deck.y+2.));
    c+=vec3(.23,.009,.012)*exp(-length(vec2(deck.x*.72,(deck.y+2.57)*2.8))*2.);
    c+=tint*(.9*band+.28*marks+.16*groove+.19*exp(-line*5.));
    c*=1.-.78*seam;
    a=.79+.2*smoothstep(2.5,4.,r)+.05*grain;
  }else if(tag==22){
    vec2 rack=fract(uv*vec2(7.,24.));
    float led=step(.38,hash(floor(uv*vec2(7.,24.))))*step(.48,rack.x)*step(.63,rack.y);
    c=mix(vec3(.05,.07,.12),col,led)+.09*step(.92,rack.y);
  }else if(tag==25){
    c=mix(col*.66+vec3(.22,.23,.25),col,night);
  }else if(tag==27 || tag==28 || tag==29) {
    vec3 stripe=tag==28?(mapId==2?vec3(.08,.47,.9):mapId==1?vec3(.86,.18,.083):vec3(.08,.24,.79)):vec3(.895,.915,.953);
    float abrasion=hash(floor(uv*87.))*(1.-smoothstep(4.,33.,D));
    c=stripe*(.95-abrasion*.23-.13*noise(uv*6.))*(1.-.32*night-.35*cover);
    if(tag!=29)c*=.35+.65*abs(N.y);
  }else if(tag==31){
    c=col*(.86+.18*noise(uv*.41)+.06*hash(floor(uv*15.)));
  }else if(tag==32||tag==33){
    c*=.93+.12*noise(uv*2.);
  }
  if(tag==5 || tag==27 || tag==28 || tag==29)c*=1.-shadeAt(uv);
  if((tag==1 || tag==19) && garage<.5)c*=1.-.62*shadeAt(driver.xy+local.xz);
  // Dissolve distant scenery into the horizon without the bright silhouettes
  // that solid fog-coloured polygons leave on the mountaintops.
  float fade=smoothstep(210.,350.,D);
  if(D>350.) discard;
  float fog=1.-exp(-.0032*max(0.,D-9.));
  fog=mix(fog,.74,fade);
  if(tag==12||tag==11)a*=1.-fog;
  else c=mix(c,mix(mist,vec3(.045,.068,.13),.83*cover),fog);
  if(fade>0.) c=mix(c,skyColor(-V),fade);
  if(ghost>.5){if(mod(gl_FragCoord.x+gl_FragCoord.y,3.)<1.)discard;c=mix(c,vec3(.36,.96,1.),.52);a=.58;}
  color=vec4(c,a);
}`;

export const skyFS = `#version 300 es
precision highp float;
in vec2 xy;
out vec4 color;
uniform mat3 view;
uniform vec4 lens;
uniform vec3 sun,mist,upSky;
uniform float night,clockT;
uniform int mapId;
${horizon}
void main(){
 vec3 r=normalize(transpose(view)*vec3((xy-lens.zw)/lens.xy,1.));
 color=vec4(skyColor(r),1.);
}`;
