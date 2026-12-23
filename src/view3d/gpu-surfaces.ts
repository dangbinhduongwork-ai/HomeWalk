import {
  GLSL3,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { swatches, type Pattern } from './surface-patterns';
import type { PbrTextures } from './textures';

// Same physical repeats, signed lattice hash, board counts and joints as
// surface-patterns.ts. Keep all three maps on the GPU, including their mip chains.
const kinds = ['wood', 'oak', 'stone', 'tile', 'grip'] as const;
const fragmentShader = `
uniform int surface;
uniform vec2 metres;
uniform float pixels;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 normalLayer;
layout(location=2) out vec4 roughness;

float lattice(vec2 cell) {
  uvec2 p=uvec2(cell);
  uint h=(p.x*0x1f123bb5u)^(p.y*0x5f356495u)^0x7843abu;
  h=(h^(h>>16u))*0x7feb352du;
  h=(h^(h>>15u))*0x846ca68bu;
  return float(int(h^(h>>16u)))/2147483648.;
}
float field(vec2 uv,vec2 n){
  vec2 p=uv*n, a=mod(floor(p),n), b=mod(a+1.,n);
  vec2 t=smoothstep(vec2(0.),vec2(1.),fract(p));
  return mix(mix(lattice(a),lattice(vec2(b.x,a.y)),t.x),
             mix(lattice(vec2(a.x,b.y)),lattice(b),t.x),t.y);
}
float cloud(vec2 p){
  return .54*field(p,vec2(4.))+.26*field(p,vec2(9.))+
         .13*field(p,vec2(21.))+.07*field(p,vec2(55.));
}
float edge(float v){return .5-abs(fract(v)-.5);}
vec4 timber(vec2 uv,float grain){
  bool boards=surface==1;
  float row=boards?floor(uv.y*8.):0.;
  float shifted=2.*uv.x+lattice(vec2(37.,row))*.45;
  float tone=lattice(vec2(boards?mod(floor(shifted),2.):0.,row+67.));
  vec2 p=uv+vec2(tone,boards?tone*.23:0.);
  vec2 d=fract(p+vec2(.18,.56))-.5;
  float knot=exp(-3.*dot(d*d,vec2(32.,490.)));
  p.y+=field(p,vec2(3.,6.))*.014+field(p,vec2(7.,18.))*.003+d.y*knot*1.9;
  float wave=p.y*(boards?65.:36.)+field(p,vec2(4.,12.))*.7;
  float rings=pow(.5+.5*cos(6.2831853*wave),4.);
  float fibre=field(p,vec2(16.,235.))*14.+field(p,vec2(4.,79.))*12.+grain*6.+field(p,vec2(3.,11.))*12.;
  float figure=field(p,vec2(5.,20.))*13.+fibre-rings*20.-knot*52.;
  float seam=boards?1.-smoothstep(0.,.003,min(edge(shifted)*1.2,edge(uv.y*8.)*.18)):0.;
  return vec4(225.+tone*12.+figure-seam*74.,6.+tone*5.,
              figure*.0000035-seam*.0013,.49+seam*.41-figure*.002);
}
vec4 mineral(vec2 uv,float grain){
  bool stone=surface==2,grip=surface==4;
  vec2 cell=uv*(grip?4.:stone?1.:3.);
  float tile=lattice(floor(cell)+vec2(0.,17.));
  vec2 p=uv+vec2(tile*.29,0.);
  float flow=cloud(p),warped=cloud(p+flow*vec2(.115,-.074));
  float vein=abs(warped+.16*field(p,vec2(13.,7.))-.095);
  float dark=.58*exp(-vein*32.)+.42*exp(-vein*140.);
  float border=min(edge(cell.x),edge(cell.y))*(grip?.3:.6);
  float joint=stone?0.:1.-smoothstep(.001,grip?.0035:.004,border);
  float base=238.+tile*6.+flow*14.+warped*12.+grain*(grip?15.:2.)
             -dark*(stone?88.+38.*field(p,vec2(11.)):grip?6.:23.);
  float relief=grain*(grip?.00047:.000026)+flow*.00028-joint*.0016;
  float matte=(grip?.82:stone?.23:.32)+flow*.09+grain*(grip?.1:.026);
  return vec4(mix(base,159.+grain*9.,joint),2.+flow*7.-dark*6.,relief,mix(matte,.93,joint));
}
void main(){
  vec2 uv=gl_FragCoord.xy/pixels;
  float grain=lattice(floor(gl_FragCoord.xy)+vec2(11.,29.));
  vec4 s=surface<2?timber(uv,grain):mineral(uv,grain);
  vec3 c=clamp((s.x+vec3(s.y,0.,-s.y))/255.,0.,1.);
  // Render targets are linear, the worker's data textures are sRGB.
  albedo=vec4(mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),1.);
  vec2 slope=vec2(dFdx(s.z),dFdy(s.z))*pixels/metres;
  normalLayer=vec4(.5+.5*normalize(vec3(-slope,1.)),1.);
  roughness=vec4(0.,s.w,0.,1.);
}`;

export function bakeGpuSurfaces(
  renderer: WebGLRenderer,
  size: (kind: Pattern) => number,
) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (
    gl.isContextLost() ||
    gl.getParameter(gl.MAX_DRAW_BUFFERS) < 3 ||
    gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) < 3
  )
    return;
  const targets: WebGLRenderTarget[] = [];
  const dispose = () => targets.forEach((target) => target.dispose());
  const maps = new Map<Pattern, PbrTextures>();
  const previous = renderer.getRenderTarget();
  const onError = renderer.debug.onShaderError;
  const uniforms = {
    surface: { value: 0 },
    metres: { value: new Vector2() },
    pixels: { value: 0 },
  };
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const camera = new OrthographicCamera();
  let valid = true;
  try {
    renderer.debug.onShaderError = () => {
      valid = false;
    };
    for (const [index, kind] of kinds.entries()) {
      const { width, height } = swatches[kind],
        n = size(kind);
      uniforms.surface.value = index;
      uniforms.metres.value.set(width, height);
      uniforms.pixels.value = n;
      const target = new WebGLRenderTarget(n, n, {
        count: 3,
        depthBuffer: false,
        wrapS: RepeatWrapping,
        wrapT: RepeatWrapping,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
      });
      targets.push(target);
      for (const layer of target.textures) {
        layer.repeat.set(1 / width, 1 / height);
        layer.anisotropy = n === 256 ? 2 : 4;
      }
      renderer.setRenderTarget(target);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Incomplete PBR framebuffer');
      renderer.render(quad, camera);
      if (!valid || gl.isContextLost()) throw new Error('GPU bake unavailable');
      maps.set(kind, {
        map: target.textures[0]!,
        normalMap: target.textures[1]!,
        roughnessMap: target.textures[2]!,
      });
    }
    return { maps, dispose };
  } catch {
    dispose();
    return;
  } finally {
    renderer.debug.onShaderError = onError;
    renderer.setRenderTarget(previous);
    material.dispose();
    quad.geometry.dispose();
  }
}
