import type { Params } from "./params.ts";
import { FRAG, VERT, designUniforms } from "./shader.ts";

/* "Copy HTML": a design as a self-contained live snippet, a <canvas> plus an
   inline <script>, with no dependencies. The recipe's uniforms are baked in
   as numbers; at runtime the script only feeds size, time, scroll and
   pointer. It caps the device pixel ratio at 2, pauses offscreen and in
   hidden tabs, and holds still under prefers-reduced-motion. A host page can
   nudge the phase by setting the canvas's data-shift (radians): decks drift
   the art from slide to slide that way. */

export const PLACEMENTS = [
  { id: "page", label: "Page background", hint: "Fixed behind everything on the page" },
  { id: "fill", label: "Fill container", hint: "Covers its parent; give the parent position: relative" },
  { id: "inline", label: "Inline", hint: "A block at the export aspect ratio" },
] as const;

export type Placement = (typeof PLACEMENTS)[number]["id"];

// Written as plain ES5-ish JS: it runs as-is on whatever page it is pasted into.
const RUNTIME = `(function(){
var D=__DATA__,c=document.currentScript.previousElementSibling;
var gl=c.getContext("webgl2",{antialias:false,premultipliedAlpha:false});
if(!gl){c.style.background=D.fallback;return}
function sh(t,s){var x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x}
var pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,D.vs));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,D.fs));gl.linkProgram(pr);gl.useProgram(pr);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
var a=gl.getAttribLocation(pr,"aPos");gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
function L(n){return gl.getUniformLocation(pr,n)}
var k;for(k in D.u.f)gl.uniform1f(L(k),D.u.f[k]);for(k in D.u.i)gl.uniform1i(L(k),D.u.i[k]);
for(k in D.u.v){if(D.u.v[k].length===2)gl.uniform2fv(L(k),D.u.v[k]);else gl.uniform3fv(L(k),D.u.v[k])}
var uR=L("uRes"),uT=L("uTime"),uM=L("uMouse"),uO=L("uMouseOn"),dirty=true;
var tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
gl.uniform1i(L("uImg"),0);gl.uniform1i(L("uHasImg"),0);gl.uniform2f(L("uImgSize"),1,1);
if(D.image){var im=new Image();im.onload=function(){gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(L("uHasImg"),1);gl.uniform2f(L("uImgSize"),im.naturalWidth,im.naturalHeight);dirty=true};im.src=D.image}
gl.uniform1i(L("uMark"),1);gl.uniform1i(L("uHasMark"),0);
if(D.logo){var lg=new Image();lg.onload=function(){var t=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,t);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,lg);gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0);
gl.uniform1i(L("uHasMark"),1);gl.uniform2f(L("uMarkSize"),lg.naturalWidth,lg.naturalHeight);dirty=true};lg.src=D.logo}
var still=matchMedia("(prefers-reduced-motion: reduce)").matches,w=0,h=0,mx=0,my=0,on=0,tx=0,ty=0,ton=0,seen=true;
function size(){var r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2),W=Math.max(1,Math.round(r.width*d)),H=Math.max(1,Math.round(r.height*d));if(W!==w||H!==h){w=c.width=W;h=c.height=H;dirty=true}}
new ResizeObserver(size).observe(c);size();
new IntersectionObserver(function(e){seen=e[0].isIntersecting}).observe(c);
if(D.interact){
addEventListener("pointermove",function(e){var r=c.getBoundingClientRect(),s=Math.min(r.width,r.height)/2;tx=(e.clientX-r.left-r.width/2)/s;ty=-(e.clientY-r.top-r.height/2)/s;ton=e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom?1:0},{passive:true});
document.documentElement.addEventListener("pointerleave",function(){ton=0});addEventListener("blur",function(){ton=0})}
if(D.drive==="scroll")addEventListener("scroll",function(){dirty=true},{passive:true});
var t0=performance.now(),last=t0,lsh=0;
function frame(now){requestAnimationFrame(frame);if(!seen||document.hidden)return;
var dt=Math.min(0.1,(now-last)/1000),f=1-Math.pow(D.ease,dt*60);last=now;
if(Math.abs(tx-mx)+Math.abs(ty-my)+Math.abs(ton-on)>1e-4){mx+=(tx-mx)*f;my+=(ty-my)*f;on+=(ton-on)*f;dirty=true}
var sh=+(c.dataset.shift||0);if(sh!==lsh){lsh=sh;dirty=true}
var ph=D.phase+sh;if(D.animate&&!still){if(D.drive==="scroll")ph+=scrollY/Math.max(1,innerHeight)*D.speed*Math.PI;else{ph+=(now-t0)/1000*D.speed;dirty=true}}
if(!dirty)return;dirty=false;
if(D.steps>0)ph=Math.floor(ph/6.283185307*D.steps)/D.steps*6.283185307;
gl.viewport(0,0,w,h);gl.uniform2f(uR,w,h);gl.uniform1f(uT,ph);gl.uniform2f(uM,mx,my);gl.uniform1f(uO,on);gl.drawArrays(gl.TRIANGLES,0,3)}
requestAnimationFrame(frame)})();`;

const STYLES: Record<Placement, (w: number, h: number) => string> = {
  page: () => "position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;display:block;pointer-events:none",
  fill: () => "position:absolute;inset:0;width:100%;height:100%;display:block",
  inline: (w, h) => `display:block;width:100%;max-width:${w}px;aspect-ratio:${w}/${h};height:auto`,
};

export type EmbedOptions = {
  placement: Placement;
  /** The export size: sets the inline aspect ratio and max width. */
  width: number;
  height: number;
  /** A data: URL of the dropped image, for the image pattern. */
  image: string | null;
  /** A data: URL of the dropped logo, when the design shows it. */
  logo?: string | null;
};

/** The design as a pasteable `<canvas>` + `<script>` pair. */
export function buildEmbed(params: Params, options: EmbedOptions): string {
  const data = {
    vs: VERT,
    fs: FRAG,
    u: designUniforms(params),
    phase: params.phase,
    speed: params.speed,
    steps: params.steps,
    animate: params.animate,
    drive: params.drive,
    interact: params.interact !== "none",
    ease: params.interactEase,
    image: params.pattern === "image" ? options.image : null,
    logo: params.logo ? (options.logo ?? null) : null,
    fallback: params.palette[Math.floor(params.palette.length / 2)] ?? "#000",
  };
  // Escaping "<" keeps "</script>" and "<!--" inside the shader from ending the tag early.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const label = `Dither Studio · ${params.pattern} · seed ${params.seed}`;
  const style = STYLES[options.placement](options.width, options.height);
  return `<!-- ${label}${options.placement === "fill" ? " · the parent needs position: relative" : ""} -->
<canvas aria-hidden="true" style="${style}"></canvas>
<script>${RUNTIME.replace("__DATA__", () => json)}</script>
`;
}

/** The snippet inside a minimal page, to open or host as-is. */
export function buildPage(snippet: string, placement: Placement): string {
  const body =
    placement === "page"
      ? `<main style="min-height:200vh;padding:12vh 8vw;font:600 clamp(32px,6vw,72px)/1.05 system-ui,sans-serif;color:#fff;mix-blend-mode:difference">Your content<br>goes here.</main>\n${snippet}`
      : placement === "fill"
        ? `<section style="position:relative;height:70vh;margin:10vh 8vw;border-radius:16px;overflow:hidden">\n${snippet}</section>`
        : `<div style="max-width:960px;margin:10vh auto;padding:0 24px">\n${snippet}</div>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dither background</title>
<style>html{background:#0b0b0d}body{margin:0}</style>
</head>
<body>
${body}
</body>
</html>
`;
}
