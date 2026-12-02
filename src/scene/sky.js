import * as THREE from "three";
import { GLSL_NOISE, addObj } from "../engine/gl.js";

export function makeGalaxy(scene, time) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uAspect: { value: 16 / 9 }, uSkyReveal: { value: 1 } },
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUV;
      void main() {
        vUV = uv;
        gl_Position = vec4(position.xy, .999, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUV;
      uniform float uTime, uAspect, uSkyReveal;
      ${GLSL_NOISE}
      float starField(vec2 uv,float cells,float threshold,float sharp){
        vec2 p=uv*vec2(uAspect,1.)*cells;
        vec2 g=floor(p);
        float id=a_hash(g);
        vec2 f=fract(p)-vec2(.15+.7*a_hash(g+5.2),.15+.7*a_hash(g+19.3));
        float r=dot(f,f);
        float tw=.75+.25*sin(uTime*(1.3+2.*a_hash(g+7.))+id*71.);
        return step(threshold,id)*exp(-r*sharp*(1.+id))*(.35+.65*pow(a_hash(g-2.4),2.))*tw;
      }
      void main(){
        vec2 uv=vUV;
        float y=uv.y-(.50+.36*uv.x+.03*sin(uv.x*4.4));
        float density=a_fbm(uv*vec2(9.,14.)+2.0);
        float dust=a_fbm(uv*vec2(32.,44.)+vec2(1.4,6.9));
        float ribbon=exp(-pow((y+.04*(density-.46))*7.5,2.));
        float lane=smoothstep(.45,.75,a_fbm(uv*vec2(14.,26.)+7.3))*exp(-pow((y-.012)*22.,2.));
        float cloud=ribbon*(.35+.9*max(0.,density-.25))*(.45+.8*dust)*(1.-.75*lane);
        float band=ribbon*(1.-.85*lane)*(.55+.9*max(0.,density-.3));
        vec3 c=vec3(.003,.004,.008)+cloud*vec3(.010,.013,.024)+band*vec3(.012,.014,.022);
        float s1=starField(uv,150.,.965-.42*band,150.)*(.35+1.3*band)
                +starField(uv+9.,240.,.985-.55*band,240.)*band*1.4
                +starField(uv+3.,95.,.975-.20*band,120.)*(.5+.9*band);
        c+=s1*vec3(.80,.86,1.)*1.3;
        vec3 voidCol=vec3(.003,.004,.007);
        c=mix(voidCol,c,uSkyReveal);
        gl_FragColor=vec4(c,1.);
      }
    `
  });

  addObj(scene, new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), -20);
  return { aspect: mat.uniforms.uAspect, reveal: mat.uniforms.uSkyReveal };
}

export function makeVignette(scene) {
  addObj(
    scene,
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: `varying vec2 vUV; void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
        fragmentShader: `varying vec2 vUV; void main(){ vec2 q=(vUV-.5)*vec2(1.25,1.); float v=smoothstep(.42,.95,length(q)); gl_FragColor=vec4(0.,0.,0.,v*.55); }`
      })
    ),
    100
  );
}
