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
      vec3 starTint(float h){
        if(h<.34) return vec3(.75,.88,1.);
        if(h<.64) return vec3(.95,.97,1.);
        if(h<.88) return vec3(1.,.87,.68);
        return vec3(.96,.83,1.);
      }
      vec3 starField(vec2 uv,float cells,float threshold,float sharp){
        vec2 p=uv*vec2(uAspect,1.)*cells;
        vec2 g=floor(p);
        float id=a_hash(g);
        vec2 f=fract(p)-vec2(.15+.7*a_hash(g+5.2),.15+.7*a_hash(g+19.3));
        float r=dot(f,f);
        float tw=.62+.38*sin(uTime*(1.1+2.2*a_hash(g+7.))+id*71.);
        float b=step(threshold,id)*exp(-r*sharp*(1.+id))*(.35+.65*pow(a_hash(g-2.4),2.))*tw;
        vec3 tint=mix(vec3(.78,.86,1.),vec3(1.,.93,.82),a_hash(g+13.7)*.55);
        return tint*b;
      }
      vec3 glintLayer(vec2 uv,float cells,float threshold,float sizeScale,float periodBase,float flareDur,float chance,float seed){
        float dens=mix(1.28,1.,smoothstep(.6,1.25,uAspect));
        vec2 p=uv*vec2(uAspect,1.)*cells*dens+seed*17.3;
        float px=max(fwidth(p.y),.004);
        vec2 g=floor(p);
        float id=a_hash(g+seed);
        if(id<threshold) return vec3(0.);

        vec2 center=vec2(.30+.40*a_hash(g+5.2+seed),.30+.40*a_hash(g+19.3+seed));
        vec2 f=fract(p)-center;
        float dist=length(f);
        if(dist>.295) return vec3(0.);

        float edgeMask=1.-smoothstep(.18,.295,dist);

        float period=periodBase*(.72+.65*a_hash(g+11.7+seed));
        float phase=a_hash(g+23.1+seed)*period;
        float tShifted=uTime+phase;
        float cycleId=floor(tShifted/period);
        float localT=mod(tShifted,period);

        float cycleRoll=a_hash(g+vec2(cycleId*13.7,cycleId*7.3)+seed);
        float isLit=step(1.-chance,cycleRoll);
        float peakAmp=.62+.38*a_hash(g+vec2(cycleId*5.1,29.4)+seed);

        float dur=flareDur*(.82+.36*a_hash(g+vec2(cycleId*3.7,41.2)+seed));
        float u=clamp(localT/dur,0.,1.);
        float inWindow=step(localT,dur)*isLit;

        float rise=smoothstep(0.,.34,u);
        float fall=1.-smoothstep(.28,1.,u);
        float env=pow(rise*fall,1.55)*inWindow*peakAmp;

        float shimmer=.88+.12*sin(uTime*(9.5+7.5*a_hash(g+37.9+seed))+id*91.);
        float flare=env*shimmer;

        float restBreath=.66+.34*sin(uTime*(.85+1.35*a_hash(g+43.2+seed))+id*53.);
        float restAmp=(.14+.22*a_hash(g+51.8+seed))*restBreath;

        float starScale=sizeScale*(.72+.38*a_hash(g+83.1+seed));
        float ang=(a_hash(g+61.4+seed)-.5)*.55;
        float ca=cos(ang),sa=sin(ang);
        vec2 fr=vec2(ca*f.x-sa*f.y,sa*f.x+ca*f.y);
        vec2 d=abs(fr);
        float r2=dot(f,f);

        float coreW=max(px*1.12,.0082*starScale);
        float core=exp(-r2/(coreW*coreW));
        float haloR=mix(.026,.060,flare)*starScale;
        float halo=exp(-r2/(haloR*haloR));

        float rayW=max(px*.92,.0070*starScale);
        float rayLen=mix(.008,.084,flare)*starScale;
        float sx=exp(-(d.y*d.y)/(rayW*rayW))*exp(-d.x/max(rayLen,.001));
        float sy=exp(-(d.x*d.x)/(rayW*rayW))*exp(-d.y/max(rayLen,.001));
        float cross4=min(1.15,sx+sy)*flare;

        vec2 dDiag=abs(vec2(fr.x+fr.y,fr.x-fr.y)*.70710678);
        float diagLen=rayLen*.42;
        float diagW=rayW*1.08;
        float diagSum=exp(-(dDiag.y*dDiag.y)/(diagW*diagW))*exp(-dDiag.x/max(diagLen,.001))
                     +exp(-(dDiag.x*dDiag.x)/(diagW*diagW))*exp(-dDiag.y/max(diagLen,.001));
        float diag=min(1.,diagSum)*flare*flare*.36;

        float body=(core*(restAmp+flare*1.38)+halo*(restAmp*.12+flare*.22)+cross4*.78+diag)*edgeMask;

        vec3 tint=starTint(a_hash(g+73.6+seed));
        vec3 col=mix(tint,vec3(1.),clamp(core*flare*.75,0.,.85));
        return col*body;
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
        vec3 s1=starField(uv,150.,.965-.42*band,150.)*(.35+1.3*band)
               +starField(uv+9.,240.,.985-.55*band,240.)*band*1.4
               +starField(uv+3.,95.,.975-.20*band,120.)*(.5+.9*band);
        c+=s1*1.3;
        c+=glintLayer(uv,10.,.52,1.,13.5,2.5,.68,1.);
        c+=glintLayer(uv,18.,.72,.82,12.,1.9,.56,7.3);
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
