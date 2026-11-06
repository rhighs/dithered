import type { Params } from "./params.ts";
import { FRAG, VERT, designUniforms } from "./shader.ts";

/* "Copy HTML": a design as a self-contained live snippet, a <canvas> plus an
   inline <script>, with no dependencies. The recipe's uniforms are baked in
   as numbers; at runtime the script only feeds size, time, scroll and
   pointer. It caps the device pixel ratio at 2 and pauses offscreen, on blur
   and in hidden tabs; visible hover can resume without keyboard focus. Both
   clocks freeze under prefers-reduced-motion. A host page can nudge the phase
   with canvas data-shift (radians): decks drift the art that way. */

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
var uR=L("uRes"),uT=L("uTime"),uI=L("uInteractionTime"),uM=L("uMouse"),uO=L("uMouseOn"),dirty=true;
var tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
gl.uniform1i(L("uImg"),0);gl.uniform1i(L("uHasImg"),0);gl.uniform2f(L("uImgSize"),1,1);
if(D.image){var im=new Image();im.onload=function(){if(disposed)return;gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(L("uHasImg"),1);gl.uniform2f(L("uImgSize"),im.naturalWidth,im.naturalHeight);wake()};im.src=D.image}
gl.uniform1i(L("uMark"),1);gl.uniform1i(L("uHasMark"),0);
if(D.logo){var lg=new Image();lg.onload=function(){if(disposed)return;var t=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,t);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,lg);gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0);
gl.uniform1i(L("uHasMark"),1);gl.uniform2f(L("uMarkSize"),lg.naturalWidth,lg.naturalHeight);wake()};lg.src=D.logo}
var motion=matchMedia("(prefers-reduced-motion: reduce)"),still=motion.matches,w=0,h=0,mx=0,my=0,on=0,tx=0,ty=0,ton=0,seen=true,active=true,printing=false,disposed=false;
var raf=0,last=0,seconds=0,interactionTime=0,listeners=new AbortController(),opts={signal:listeners.signal},passive={passive:true,signal:listeners.signal};
function eligible(){return seen&&active&&!printing&&!document.hidden&&!disposed}
function suspend(){if(raf)cancelAnimationFrame(raf);raf=0;last=0}
function dispose(){disposed=true;suspend();listeners.abort();resize.disconnect();intersection.disconnect();shift.disconnect();if(im)im.onload=null;if(lg)lg.onload=null;var lose=gl.getExtension("WEBGL_lose_context");if(lose)lose.loseContext()}
function wake(){if(disposed)return;if(!c.isConnected){dispose();return}dirty=true;if(!raf&&eligible())raf=requestAnimationFrame(frame)}
function leave(){ton=on=0;wake()}
function size(){var r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2),W=Math.max(1,Math.round(r.width*d)),H=Math.max(1,Math.round(r.height*d));if(W!==w||H!==h){w=c.width=W;h=c.height=H;wake()}}
var resize=new ResizeObserver(size);resize.observe(c);size();
var intersection=new IntersectionObserver(function(e){seen=e[0].isIntersecting;if(seen)wake();else{leave();suspend()}});intersection.observe(c);
var shift=new MutationObserver(wake);shift.observe(c,{attributes:true,attributeFilter:["data-shift"]});
if(D.interact){
addEventListener("pointermove",function(e){
if(!e.isTrusted||!seen||printing||document.hidden||disposed)return;
var r=c.getBoundingClientRect(),s=Math.min(r.width,r.height)/2;if(s<=0)return;
if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(ton||on)leave();return}
// Visible pointer activity can resume an unfocused preview without stealing focus.
if(!active){active=true;last=0}
tx=(e.clientX-r.left-r.width/2)/s;ty=-(e.clientY-r.top-r.height/2)/s;ton=1;wake()},passive);
document.documentElement.addEventListener("pointerleave",leave,opts);
addEventListener("pointercancel",leave,opts)}
addEventListener("blur",function(){active=false;leave();suspend()},opts);
addEventListener("focus",function(){active=true;wake()},opts);
document.addEventListener("visibilitychange",function(){if(document.hidden){leave();suspend()}else wake()},opts);
motion.addEventListener("change",function(e){still=e.matches;last=0;wake()},opts);
if(D.drive==="scroll")addEventListener("scroll",wake,passive);
addEventListener("pagehide",function(e){active=false;leave();suspend();if(!e.persisted)dispose()},opts);
addEventListener("pageshow",function(){active=true;wake()},opts);
addEventListener("beforeprint",function(){printing=true;ton=on=0;suspend();size();paint(D.phase+ +(c.dataset.shift||0),0,0)},opts);
addEventListener("afterprint",function(){printing=false;wake()},opts);
function paint(ph,clock,presence){if(D.steps>0)ph=Math.floor(ph/6.283185307*D.steps)/D.steps*6.283185307;
gl.viewport(0,0,w,h);gl.uniform2f(uR,w,h);gl.uniform1f(uT,ph);gl.uniform1f(uI,clock);gl.uniform2f(uM,mx,my);gl.uniform1f(uO,presence);gl.drawArrays(gl.TRIANGLES,0,3)}
function frame(now){raf=0;if(!c.isConnected){dispose();return}if(!eligible()){last=0;return}
var dt=last?Math.min(0.1,(now-last)/1000):1/60,f=1-Math.pow(D.ease,dt*60);last=now;
var settling=Math.abs(tx-mx)+Math.abs(ty-my)+Math.abs(ton-on)>1e-4;
if(settling){mx+=(tx-mx)*f;my+=(ty-my)*f;on+=(ton-on)*f;dirty=true}else{mx=tx;my=ty;on=ton}
var moving=D.animate&&!still&&D.drive!=="scroll",ripple=D.ripple&&ton>0&&!still;
if(moving){seconds+=dt;dirty=true}if(ripple){interactionTime+=dt;dirty=true}
var ph=D.phase+ +(c.dataset.shift||0);if(D.animate&&!still){if(D.drive==="scroll")ph+=scrollY/Math.max(1,innerHeight)*D.speed*Math.PI;else ph+=seconds*D.speed}
if(dirty){dirty=false;paint(ph,interactionTime,on)}
if(moving||ripple||(ton>0&&settling))raf=requestAnimationFrame(frame);else last=0}
wake()})();`;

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
    ripple: params.interact === "ripple" && params.interactStrength > 0,
    ease: params.interactEase,
    image: params.pattern === "image" ? options.image : null,
    logo: params.logo ? (options.logo ?? null) : null,
    fallback: params.palette[Math.floor(params.palette.length / 2)] ?? "#000",
  };
  // Escaping "<" keeps "</script>" and "<!--" inside the shader from ending the tag early.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const label = `Dithered · ${params.pattern} · seed ${params.seed}`;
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
