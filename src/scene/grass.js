import * as THREE from "three";
import { GLSL_NOISE, POINT_FRAG, addObj, geometry, material } from "../engine/gl.js";
import { HEIGHT, HUB, RADIUS, SEASON_GLSL, fronts, sampleDisc } from "./constants.js";
import { WIND_GLSL } from "./wind.js";

export function makeGrass(scene, uniforms, rand, count = 48e4) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-0.5, 0, 0, 0.5, 0, 0, -0.4, 0.34, 0, 0.4, 0.34, 0, -0.22, 0.72, 0, 0.22, 0.72, 0, 0, 1, 0],
      3
    )
  );
  geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);

  const roots = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const arrival = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const [x, z] = sampleDisc(rand, HUB + 0.028, RADIUS - 0.035);
    roots.set([x, HEIGHT, z], i * 3);
    seeds.set([rand(), rand(), rand(), rand()], i * 4);
    arrival.set(
      fronts.map((front) => front(x, z)),
      i * 4
    );
  }

  geo.setAttribute("aRoot", new THREE.InstancedBufferAttribute(roots, 3));
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  geo.setAttribute("aArrival", new THREE.InstancedBufferAttribute(arrival, 4));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
      uniform vec4 uCats;
      uniform vec3 uCursor;
      uniform vec4 uBurst;
      uniform vec4 uWindWave;
      uniform vec2 uWindDir;
      uniform float uDialReveal;
      attribute vec3 aRoot;
      attribute vec4 aSeed,aArrival;
      varying vec3 vColor;
      ${GLSL_NOISE}
      ${SEASON_GLSL}
      ${WIND_GLSL}
      void main(){
        float phase=mod(atan(aRoot.z,aRoot.x)+6.2831853,6.2831853)/6.2831853;
        float seasonJitter=((a_noise(aRoot.xz*.72)*.68+a_noise(aRoot.xz*2.0)*.32)-.5)*2.;
        float winterJitter=(driftRipple(aRoot.xz)-.56)*1.8;
        vec4 s=seasons(aArrival,phase,seasonJitter);
        vec2 wi=winter(aArrival.w,phase,winterJitter);
        float thaw=thawMask(phase);
        s=mix(s,vec4(1.,0.,0.,0.),thaw);
        wi*=1.-thaw;
        float winterW=s.w;
        s.z+=s.w; s.w=0.;
        float radNorm=(length(aRoot.xz)-${HUB.toFixed(2)})/${(RADIUS - HUB).toFixed(2)};
        float dialRev=smoothstep(0.0,0.24,uDialReveal*1.24-radNorm);
        float grow=(s.x+s.y+s.z)*dialRev;
        // 积雪把自己埋掉：雪越厚，草越矮，避免雪线前缘冒出白色草刺
        float snowSink=smoothstep(.10,.92,wi.y);
        float live=(s.x*.87+s.y+.92*s.z)*(1.-.18*wi.x)*(1.-.86*snowSink)*dialRev;
        float wav=seam(aRoot.xz);
        float tuftNoise=a_noise(aRoot.xz*1.64);
        vec2 wind=windAt(aRoot.xz,uAnimTime);
        wind/=1.+.45*length(wind);
        float flow=length(wind)*1.15;
        vec2 face=vec2(cos(aSeed.z*6.283),sin(aSeed.z*6.283));
        vec3 p=aRoot;
        float tip=position.y;
        float height=(.13+aSeed.x*.20)*live*(.70+.45*tuftNoise)
          *(1.+.46*smoothstep(.84,1.,aSeed.x));
        float nearCat=min(distance(aRoot.xz,uCats.xy),distance(aRoot.xz,uCats.zw));
        float crushed=mix(.45,1.,smoothstep(.10,.42,nearCat));
        vec2 cDiff=aRoot.xz-uCursor.xz;
        float cDist=length(cDiff);
        float cPush=uCursor.y*exp(-cDist*cDist*1.35);
        vec2 bDiff=aRoot.xz-uBurst.xy;
        float bDist=length(bDiff);
        float bRing=uBurst.w*exp(-pow((bDist-uBurst.z)*3.2,2.))*smoothstep(3.4,0.,bDist);
        // 摇柳唤风的阵风前沿：一圈顺风的草浪从树根部扫过草坪
        float wDist=length(aRoot.xz-uWindWave.xy);
        float wFront=uWindWave.w*exp(-pow((wDist-uWindWave.z)*1.5,2.))
          *smoothstep(0.,.5,uWindWave.z)*(1.-smoothstep(8.,9.8,wDist));
        height*=crushed*(1.-.28*cPush);
        float taper=tip*tip*(.74+.26*tip);
        float bow=(.22+.48*aSeed.w)*(.55+.60*tuftNoise)*(.82+.28*sin(uAnimTime*(3.6+3.4*aSeed.y)+aSeed.w*40.));
        float edgeFlex=smoothstep(0.0,0.08,radNorm)*(1.-.68*smoothstep(.82,1.0,radNorm));
        p.y+=height*(tip-taper*flow*.31);
        p.xz+=face*position.x*(.009+aSeed.w*.008)*grow;
        vec2 tang=normalize(vec2(-aRoot.z,aRoot.x)+1e-4);
        vec2 pushDir=cDiff/max(cDist,.05);
        vec2 ringDir=bDiff/max(bDist,.05);
        p.xz+=taper*grow*(wind*bow*crushed*height*2.4*edgeFlex+vec2(.030,.022)*(aSeed.y-.5)+tang*wav*.05+pushDir*cPush*.22+ringDir*bRing*.26+uWindDir*wFront*height*1.6);
        float tipR=length(p.xz);
        if(tipR>${(RADIUS - 0.018).toFixed(3)}){
          p.xz*=${(RADIUS - 0.018).toFixed(3)}/tipR;
        }
        vec3 spring=mix(vec3(.040,.120,.018),vec3(.190,.420,.075),aSeed.y);
        vec3 summer=mix(vec3(.018,.068,.008),vec3(.115,.300,.035),aSeed.y);
        vec3 fall=mix(vec3(.142,.065,.016),vec3(.565,.322,.088),aSeed.y);
        vec3 saBridge=mix(vec3(.145,.155,.024),vec3(.495,.415,.105),aSeed.y);
        float saBand=clamp(4.*s.y*s.z,0.,1.);
        vec3 baseCol=spring*s.x+summer*s.y+fall*s.z;
        baseCol=mix(baseCol,saBridge,saBand*.58);
        // 入冬时秋色先褪成枯草色，再交给霜雪覆盖；盘末残留的夏绿也一并褪掉
        vec3 strawTone=mix(vec3(.34,.29,.16),vec3(.60,.53,.36),aSeed.y);
        baseCol=mix(baseCol,mix(baseCol,strawTone,.72),uWinterMix*.62);
        float autumnFade=smoothstep(13.2,15.5,uTime)*s.y;
        baseCol=mix(baseCol,fall,autumnFade*.95);
        vColor=baseCol*(.30+tip*.70+tuftNoise*.22+flow*(.16+.30*tip));
        vColor*=.80+.30*a_noise(aRoot.xz*.33+uAnimTime*vec2(.10,.04));
        // 入冬后指针拖尾从暖金变成冷光，避免雪面上出现一条金色光带
        vec3 glint=mix(vec3(.16,.12,.03),vec3(.32,.38,.48),winterW);
        vColor+=glint*(wav*.5+trail(aRoot.xz)*.55)*grow*tip*tip*(1.-.45*winterW);
        vColor+=vec3(.24,.20,.09)*(cPush*.55+bRing*.85)*grow*tip;
        vColor+=vec3(.26,.21,.10)*wFront*grow*(.35+.65*tip);
        // 霜先落在草尖，颜色从枯黄过渡到雪白，而不是直接刷一层灰
        float frost=wi.x*smoothstep(.75-.55*wi.x,1.,tip+.12*aSeed.y);
        vec3 frostCol=mix(vec3(.62,.55,.38),vec3(.83,.87,.94),snowSink);
        vColor=mix(vColor,frostCol*(.80+.26*tip),clamp(frost,0.,1.)*.86);
        // 薄霜只轻微压暗，避免刚入冬时草色发脏
        vColor=mix(vColor,vColor*.88+vec3(.06,.07,.08),wi.x*.16*(1.-snowSink));
        if(grow<.005) p.y=-.20;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: `varying vec3 vColor;void main(){gl_FragColor=vec4(vColor,1.);}`
  });

  const mesh = addObj(scene, new THREE.Mesh(geo, mat));
  return {
    count,
    setCount(n) {
      geo.instanceCount = Math.max(0, Math.min(count, Math.round(n)));
    },
    setVisible(vis) {
      mesh.visible = vis;
    }
  };
}

export function makeBlossoms(scene, uniforms, rand) {
  const pos = [];
  const params = [];
  const arr = [];
  const cluster = (x, z) =>
    0.5 +
    0.5 *
      Math.sin(x * 1.31 + z * 0.73) *
      Math.sin(z * 1.13 - x * 0.52 + 1.7) *
      Math.cos(x * 0.41 - z * 0.9 + 0.4);

  for (let i = 0; pos.length < 9e3 * 3 && i < 2e5; i++) {
    const [x, z] = sampleDisc(rand, HUB + 0.08, RADIUS - 0.08);
    const c = cluster(x, z);
    if (rand() > 0.03 + 0.97 * Math.pow(c, 3.5)) continue;
    pos.push(x, 0.17 + rand() * 0.12, z);
    params.push(rand(), rand(), rand());
    arr.push(...fronts.map((front) => front(x, z)));
  }

  const geo = geometry({ position: [pos, 3], aSeed: [params, 3], aArrival: [arr, 4] });
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uScale, uDialReveal;
      attribute vec3 aSeed;
      attribute vec4 aArrival;
      varying vec3 vCol; varying float vAlpha, vRot;
      ${GLSL_NOISE}
      ${SEASON_GLSL}
      ${WIND_GLSL}
      void main(){
        vec3 p=position;
        vec2 wind=windAt(p.xz,uAnimTime); wind/=1.+.45*length(wind);
        p.xz+=wind*(.14+aSeed.x*.08);
        p.y-=length(wind)*.04;
        float phase=mod(atan(position.z,position.x)+6.2831853,6.2831853)/6.2831853;
        float seasonJitter=((a_noise(position.xz*.72)*.68+a_noise(position.xz*2.0)*.32)-.5)*2.;
        vec4 s=seasons(aArrival,phase,seasonJitter);
        float thaw=thawMask(phase);
        s=mix(s,vec4(1.,0.,0.,0.),thaw);
        float radNorm=(length(position.xz)-${HUB.toFixed(2)})/${(RADIUS - HUB).toFixed(2)};
        float open=smoothstep(0.0,0.28,uDialReveal*1.46-radNorm-aSeed.y*0.18);
        float keep=s.x+s.y*step(aSeed.z,.2);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((.018+aSeed.x*.020)*open*uScale/-mv.z,0.,5.);
        vCol=aSeed.z<.75 ? vec3(1.,.98,.94) : aSeed.z<.9 ? vec3(1.,.92,.62) : vec3(1.,.80,.86);
        vAlpha=open*keep*(.75+.25*aSeed.x);
        vRot=aSeed.y*6.28;
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vAlpha, vRot;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        float r=length(q), a=atan(q.y,q.x)+vRot;
        float edge=.62+.38*abs(cos(a*2.5));
        float shape=smoothstep(edge,edge-.22,r);
        vec3 c=mix(vec3(1.,.82,.32),vCol,smoothstep(.12,.30,r));
        float al=shape*vAlpha;
        if(al<.03) discard;
        gl_FragColor=vec4(c,al);
      }
    `
  });

  const pts = addObj(scene, new THREE.Points(geo, mat), 4);
  return {
    setVisible(vis) {
      pts.visible = vis;
    }
  };
}

export function makeWeather(scene, uniforms, rand) {
  const pos = [];
  const params = [];
  const arr = [];

  for (let i = 0; i < 3e4; i++) {
    const [x, z] = sampleDisc(rand, 0.15, RADIUS + 0.36);
    pos.push(x, 0, z);
    params.push(rand(), rand(), rand(), rand());
    arr.push(...fronts.map((front) => front(x, z)));
  }

  const geo = geometry({ position: [pos, 3], aSeed: [params, 4], aArrival: [arr, 4] });
  const mat = material(
    /* glsl */ `
      uniform float uScale, uAnimTime, uSnowForce;
      attribute vec4 aSeed,aArrival;
      varying vec3 vCol; varying float vAlpha,vKind;
      ${SEASON_GLSL}
      void main(){
        float phase=mod(atan(position.z,position.x)+6.2831853,6.2831853)/6.2831853;
        vec4 s=seasons(aArrival,phase,(aSeed.x-.5)*1.4);
        float thaw=thawMask(phase);
        s=mix(s,vec4(1.,0.,0.,0.),thaw);
        float speed=.075+aSeed.y*.05;
        float period=1./speed;
        float age=fract(aSeed.x+uAnimTime*speed);
        float born=uTime-fract(aSeed.x+uTime*speed)*period;
        float start1=15.5+aSeed.w*3.0, start2=26.0+aSeed.w*3.0;
        float on1=step(start1,born)*step(born,19.4)*step(aSeed.z,.45)*(1.-smoothstep(19.2,20.0,uTime));
        float on2=step(start2,born)*step(aSeed.z,.55);
        float forced=uSnowForce*step(aSeed.z,.72)*.78;
        float strength=s.w*max(max(on1*.55,on2*.75)*(1.-smoothstep(28.9,30.,uTime)),forced);
        vec3 p=position;
        float height=3.0+aSeed.w*5.0;
        p.y=(1.-age)*height+.07;
        p.x+=age*(.20+aSeed.y*.30)+.10*sin(uAnimTime*1.3+aSeed.z*50.);
        p.z+=age*(.10-aSeed.w*.30)+.10*sin(age*6.28+aSeed.y*34.);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((.011+aSeed.w*.016)*(1.+.3*aSeed.x)*uScale/-mv.z,.8,3.);
        gl_Position=projectionMatrix*mv;
        vCol=vec3(.86,.91,1.);
        vAlpha=strength*smoothstep(0.,.08,age)*(1.-smoothstep(.9,1.,age))*(.30+aSeed.y*.45);
        vKind=.10;
      }
    `,
    POINT_FRAG,
    uniforms
  );

  const pts = addObj(scene, new THREE.Points(geo, mat), 5);
  return {
    setVisible(vis) {
      pts.visible = vis;
    }
  };
}
