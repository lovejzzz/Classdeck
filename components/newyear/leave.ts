// The night comes away from the page under it: the nine cards' lights go up and burst over it, and it burns away from where each did.
// zoom-safe: a canvas over the New Year window, in the window's own pixels.
/** How long it takes (seconds). */
export const LASTS = 3.15;
/** Where the nine go up to (parts of the window), and when each bursts. */
export const SPOTS = [[0.11, 0.3], [0.24, 0.62], [0.33, 0.2], [0.42, 0.5], [0.52, 0.26], [0.63, 0.6], [0.7, 0.22], [0.82, 0.5], [0.91, 0.24]] as const;
const TURN = [4, 1, 7, 2, 6, 3, 8, 0, 5];
export const FLIES = 0.85, burst = (i: number) => 0.15 + FLIES + TURN.indexOf(i) * 0.09;

const FRAG = `#version 300 es
precision highp float;uniform sampler2D uN;uniform vec2 uRes;uniform float uT;uniform vec3 uAt[9];uniform vec3 uTint[9];out vec4 o;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
void main(){vec2 uv=gl_FragCoord.xy/uRes,k=vec2(uRes.x/uRes.y,1.);vec3 c=texture(uN,uv).rgb;float a=1.;
  float f=9.,near=9.;vec3 tint=vec3(1.),add=vec3(0.);
    for(int i=0;i<9;i++){vec2 d=(uv-vec2(uAt[i].x,1.-uAt[i].y))*k;float x=uT-uAt[i].z,l=length(d);if(x<0.)continue;
      float r=x<.28?-.02:.42*pow(x-.28,1.25)+.05*(1.-exp(-(x-.28)*9.)),q=l-r;if(q<near){near=q;tint=uTint[i];}f=min(f,q);
      // Its sparks, thrown out ahead of the burning.
      float n=72.,an=atan(d.y,d.x)/6.28318*n,id=floor(an),z=h(vec2(id,float(i)*7.+1.)),z2=h(vec2(id+40.,float(i)*3.)),R=.33*(.45+.62*z)*(1.-exp(-x*3.4)),side=(fract(an)-.5-(z2-.5)*.5)*6.28318/n*l;
      float w=.0011+.0016*z2,s=exp(-side*side/(w*w))*smoothstep(R*.45,R,l)*smoothstep(R+.004,R,l);float tw=mix(1.,step(.35,fract(x*9.+z*7.))*1.4,smoothstep(.5,.9,x));
      add+=mix(vec3(1.,.93,.78),uTint[i]*1.25+.08,smoothstep(0.,.35,x))*s*exp(-x*1.5)*1.5*tw;
      add+=(uTint[i]*.5+.5)*exp(-l*l*900.)*exp(-x*9.)*2.4+uTint[i]*exp(-l*7.)*exp(-x*3.)*.55;}
    f+=(fbm(uv*k*7.+3.)-.5)*.13+(vn(uv*k*70.)-.5)*.010;
    a=smoothstep(-.0012,.0012,f);c=c*smoothstep(-.004,.075,f)+add*a;
    float e=max(f,0.);c+=vec3(1.,.80,.42)*exp(-e*190.)*1.25+mix(vec3(1.,.42,.10),tint,.45)*exp(-e*34.)*.55*(.55+.9*vn(uv*k*30.+uT*2.));c=min(c,vec3(1.));
  o=vec4(c*a,a);}`;


export class Leave {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext; private u: Record<string, WebGLUniformLocation | null> = {};
  constructor(private night: HTMLCanvasElement, tints: string[]) {
    const gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false }); if (!gl) throw new Error("no webgl2"); this.gl = gl;
    this.canvas.width = night.width; this.canvas.height = night.height; Object.assign(this.canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
    const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}"], [gl.FRAGMENT_SHADER, FRAG]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)!.map((x) => gl.getShaderInfoLog(x)).join());
    gl.useProgram(p); for (const n of ["uN", "uRes", "uT", "uAt", "uTint"]) this.u[n] = gl.getUniformLocation(p, n);
    gl.bindVertexArray(gl.createVertexArray()); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.uniform3fv(this.u.uAt, SPOTS.flatMap(([x, y], i) => [x, y, burst(i)])); gl.uniform3fv(this.u.uTint, tints.flatMap((t) => { const n = parseInt(t.slice(1), 16), q = [n >> 16, (n >> 8) & 255, n & 255], m = Math.max(...q, 1); return q.map((v) => v / m); }));
  }
  /** `t`: seconds since it began. In the same frame as the night was drawn. */
  draw(t: number) {
    const gl = this.gl, c = this.canvas; if (c.width !== this.night.width || c.height !== this.night.height) { c.width = this.night.width; c.height = this.night.height; }
    gl.viewport(0, 0, c.width, c.height); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.night);
    gl.uniform2f(this.u.uRes, c.width, c.height); gl.uniform1f(this.u.uT, t); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.canvas.remove(); this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
