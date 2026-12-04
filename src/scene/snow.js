import * as THREE from "three";
import { smooth } from "../engine/util.js";
import { GLSL_NOISE, geometry } from "../engine/gl.js";

export const SNOW_DEPTH = 0.56;

const rippleAt = (x, z) =>
  0.56 +
  0.2 * Math.sin(x * 1.92 + z * 1.31) +
  0.13 * Math.sin(z * 2.97 - x * 1.36 + 1.9) +
  0.09 * Math.sin(x * 4.13 + z * 3.23 + 0.5);

// heat：水潭变成温泉后的烘化强度，潭沿四周的雪跟着化开
export function snowHeight(x, z, weight, radius, hub, heat = 0) {
  const r = Math.hypot(x, z);
  const inner = 0.17 + 0.83 * smooth((r - hub) / 0.75);
  const round = 1 - 0.33 * smooth((r - (radius - 0.36)) / 0.36);
  const melt = heat * (1 - smooth((r - hub) / 0.7));
  return weight * SNOW_DEPTH * (0.7 + 0.46 * rippleAt(x, z)) * inner * round * (1 - melt * 0.93);
}

export function makeSnow(scene, uniforms, seasonGLSL, radius, hub) {
  const segments = 384;
  const bands = 92;
  const position = [];
  const turns = [];
  const sides = [];
  const indices = [];
  const outside = radius + 9e-3;

  for (let row = 0; row <= bands + 1; row++) {
    const edge = row === bands + 1;
    const r = hub + ((outside - hub) * Math.min(row, bands)) / bands;
    for (let j = 0; j <= segments; j++) {
      const turn = j / segments;
      const theta = turn * 2 * Math.PI;
      position.push(r * Math.cos(theta), 0, r * Math.sin(theta));
      turns.push(turn);
      sides.push(edge ? 1 : 0);
      if (row && j) {
        const k = row * (segments + 1) + j;
        indices.push(k - 1, k - segments - 2, k, k, k - segments - 2, k - segments - 1);
      }
    }
  }

  const mesh = geometry({ position: [position, 3], aTurn: [turns, 1], aSide: [sides, 1] });
  mesh.setIndex(indices);

  const shader = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec4 uStart,uPeriods;
      attribute float aTurn,aSide;
      uniform vec2 uTrail[64];
      uniform float uPondHeat;
      varying vec2 vXZ;
      varying float vWeight,vSide,vHeight,vFrost,vMelt;
      ${seasonGLSL}
      void main(){
        vec3 p=position;
        float r=length(p.xz);
        vec4 arr=uStart+aTurn*uPeriods;
        float snowJitter=(driftRipple(p.xz)-.56)*1.8;
        vec2 wi=winter(arr.w,aTurn,snowJitter);
        float thaw=thawMask(aTurn);
        vWeight=wi.y*(1.-thaw); vFrost=wi.x*(1.-thaw);
        float inner=mix(.17,1.,smoothstep(${hub.toFixed(3)},${(hub + 0.75).toFixed(3)},r));
        float round=1.-.33*smoothstep(${(radius - 0.36).toFixed(3)},${radius.toFixed(3)},r);
        // 温泉四周的雪被烘化，与 snowHeight() 里的 melt 是同一条曲线
        float melt=uPondHeat*(1.-smoothstep(${hub.toFixed(3)},${(hub + 0.7).toFixed(3)},r));
        vMelt=melt;
        p.y=vWeight*${SNOW_DEPTH.toFixed(2)}*(.70+.46*driftRipple(p.xz))*inner*round*(1.-aSide)*(1.-melt*.93);
        float dent=0.;
        if(vWeight>.001){
          for(int i=0;i<64;i++){ vec2 d=p.xz-uTrail[i]; dent+=exp(-dot(d,d)/.0085); }
          p.y-=.075*min(dent,1.25)*vWeight*(1.-aSide)*(1.-melt);
        }
        p.y+=.004*(1.-aSide);
        vXZ=p.xz; vSide=aSide; vHeight=p.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vXZ;
      varying float vWeight,vSide,vHeight,vFrost,vMelt;
      uniform sampler2D uTextMask; uniform vec4 uTextBox; uniform float uPenX;
      ${GLSL_NOISE}
      void main(){
        if(vFrost*(1.-vMelt)<.02) discard;
        vec3 normal=normalize(cross(dFdy(vec3(vXZ.x,vHeight,vXZ.y)),dFdx(vec3(vXZ.x,vHeight,vXZ.y))));
        normal*=normal.y<0. ? -1. : 1.;
        float skylight=.40+.60*max(0.,dot(normal,normalize(vec3(-.56,.59,.58))));
        float bank=a_fbm(vXZ*vec2(2.2,2.7)+vec2(.9,1.6));
        float crisp=a_noise(vXZ*36.)-.5;
        vec3 snow=mix(vec3(.25,.35,.53),vec3(.75,.84,.96),skylight*.64+bank*.37);
        float patchy=smoothstep(.35,.75,a_noise(vXZ*9.)+vFrost*.6+vWeight);
        // 前缘只落一层薄霜，不再混出脏褐色土边
        snow=mix(vec3(.60,.63,.62),snow,max(patchy*vFrost,smoothstep(0.,.38,vWeight)));
        snow+=crisp*.026;
        snow*=1.-vSide*(.37+.19*bank);
        // 温泉边的雪化开：贴着潭沿露出湿漉漉的深色地面，往外渐变回雪
        snow=mix(snow,vec3(.055,.052,.040)+snow*.10,smoothstep(.12,.72,vMelt));
        vec2 tuv=(vXZ-uTextBox.xy)/max(uTextBox.zw,vec2(1e-3));
        float inBox=step(0.,tuv.x)*step(tuv.x,1.)*step(0.,tuv.y)*step(tuv.y,1.);
        float im=inBox*texture2D(uTextMask,clamp(tuv,0.,1.)).r*smoothstep(-.02,.08,vXZ.x-uPenX)*vWeight*(1.-vSide);
        snow=mix(snow,snow*vec3(.70,.72,.86),im*.75);
        gl_FragColor=vec4(snow,1.);
      }
    `
  });

  const cap = new THREE.Mesh(mesh, shader);
  cap.frustumCulled = false;
  scene.add(cap);
  return {
    setVisible(vis) {
      cap.visible = vis;
    }
  };
}
