import { InvalidInput } from "./errors.ts";
import { choiceOf, type Params } from "./params.ts";
import { FRAG, VERT } from "./shader-source.ts";
import { designUniforms, stepPhase } from "./shader-uniforms.ts";

export const PLACEMENTS = [
  { id: "page", label: "Page background", hint: "Fixed behind everything on the page" },
  {
    id: "fill",
    label: "Fill container",
    hint: "Covers its parent; give the parent position: relative",
  },
  { id: "inline", label: "Inline", hint: "A block at the export aspect ratio" },
] as const;

export const PlacementSchema = choiceOf(PLACEMENTS);

export type Placement = typeof PlacementSchema.Type;

export type EmbedOptions = {
  placement: Placement;
  width: number;
  height: number;
  image: string | null;
  logo?: string | null;
};

export type RenderPageOptions = {
  width: number;
  height: number;
  image?: string | null;
  logo?: string | null;
  phase?: number;
};

const GL_SETUP = `var pr,at,slots=[["uImg","uHasImg","uImgSize"],["uMark","uHasMark","uMarkSize"]];
function L(n){return at[n]||(at[n]=gl.getUniformLocation(pr,n))}
function sh(t,s){var x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x)||"shader compile failed");return x}
function setup(){
at={};pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,D.vs));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,D.fs));gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr)||"program link failed");gl.useProgram(pr);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
var a=gl.getAttribLocation(pr,"aPos");gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
var k;for(k in D.u.f)gl.uniform1f(L(k),D.u.f[k]);for(k in D.u.i)gl.uniform1i(L(k),D.u.i[k]);
for(k in D.u.v){if(D.u.v[k].length===2)gl.uniform2fv(L(k),D.u.v[k]);else gl.uniform3fv(L(k),D.u.v[k])}
slots.forEach(function(n,unit){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
gl.uniform1i(L(n[0]),unit);gl.uniform1i(L(n[1]),0);gl.uniform2f(L(n[2]),1,1)})}
function put(im,unit){
var s=im,w=im.naturalWidth,h=im.naturalHeight,k=gl.getParameter(gl.MAX_TEXTURE_SIZE)/Math.max(w,h);
if(k<1){s=document.createElement("canvas");w=s.width=Math.max(1,Math.floor(w*k));h=s.height=Math.max(1,Math.floor(h*k));s.getContext("2d").drawImage(im,0,0,w,h)}
gl.activeTexture(gl.TEXTURE0+unit);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,s);gl.generateMipmap(gl.TEXTURE_2D);
gl.uniform1i(L(slots[unit][1]),1);gl.uniform2f(L(slots[unit][2]),w,h)}`;

const RUNTIME = `(function(){
var D=__DATA__,c=document.currentScript&&document.currentScript.previousElementSibling;
if(!c||!c.matches("canvas[data-dithered]"))c=document.querySelector('canvas[data-dithered]:not([data-dithered="on"])');
if(!c)return;
c.dataset.dithered="on";
var gl=c.getContext("webgl2",{antialias:false,premultipliedAlpha:false});
if(!gl){c.style.background=D.fallback;return}
${GL_SETUP}
var motion=matchMedia("(prefers-reduced-motion: reduce)"),still=motion.matches,w=0,h=0,mx=0,my=0,on=0,tx=0,ty=0,ton=0,seen=true,active=true,printing=false,ready=false,disposed=false,dirty=true;
var raf=0,timer=0,last=0,seconds=0,interactionTime=0,shown,turn=6.283185307,loaded=[],background=c.style.background,listeners=new AbortController(),opts={signal:listeners.signal},passive={passive:true,signal:listeners.signal};
function eligible(){return ready&&seen&&active&&!printing&&!document.hidden}
function suspend(){cancelAnimationFrame(raf);clearTimeout(timer);raf=timer=last=0}
function dispose(){disposed=true;ready=false;suspend();listeners.abort();resize.disconnect();intersection.disconnect();var lose=gl.getExtension("WEBGL_lose_context");if(lose)lose.loseContext()}
function request(){clearTimeout(timer);timer=0;raf=requestAnimationFrame(frame)}
function wake(){if(disposed)return;if(!c.isConnected){dispose();return}dirty=true;if(!raf&&eligible())request()}
function show(color,offset){c.style.background=color;c.style.objectPosition=offset}
function start(){try{setup();loaded.forEach(put);ready=true;show(background,"")}catch(err){show(D.fallback,"-9999px");console.warn("Dithered cannot draw this canvas.",err)}wake()}
[D.image,D.logo].forEach(function(src,unit){if(!src)return;var im=new Image();im.onload=function(){loaded[unit]=im;if(ready){put(im,unit);wake()}};im.src=src});
c.addEventListener("webglcontextlost",function(e){e.preventDefault();ready=false;suspend();show(D.fallback,"-9999px")},opts);
c.addEventListener("webglcontextrestored",start,opts);
function leave(){ton=on=0;wake()}
function size(){var r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2),W=Math.max(1,Math.round(r.width*d)),H=Math.max(1,Math.round(r.height*d));if(W!==w||H!==h){w=c.width=W;h=c.height=H;wake()}}
var resize=new ResizeObserver(size);resize.observe(c);size();
var intersection=new IntersectionObserver(function(e){seen=e[0].isIntersecting;if(seen)wake();else{leave();suspend()}});intersection.observe(c);
if(D.interact){
addEventListener("pointermove",function(e){
if(!e.isTrusted||!seen||printing||document.hidden||disposed)return;
var r=c.getBoundingClientRect(),s=Math.min(r.width,r.height)/2;
if(!(s>0&&isFinite(s))||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(ton||on)leave();return}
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
addEventListener("beforeprint",function(){printing=true;ton=on=0;suspend();size();if(ready)paint(held(D.phase),0,0)},opts);
addEventListener("afterprint",function(){printing=false;wake()},opts);
function held(ph){return D.steps>0?Math.floor(ph/turn*D.steps)/D.steps*turn:ph}
function paint(ph,clock,presence){dirty=false;shown=ph;
var W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;gl.viewport(0,0,W,H);gl.uniform2f(L("uRes"),W,H);gl.uniform1f(L("uTime"),ph);gl.uniform1f(L("uInteractionTime"),clock);gl.uniform2f(L("uMouse"),mx,my);gl.uniform1f(L("uMouseOn"),presence);gl.drawArrays(gl.TRIANGLES,0,3)}
function frame(now){raf=0;if(!c.isConnected){dispose();return}if(!eligible()){last=0;return}
var gap=last?(now-last)/1000:1/60,dt=Math.min(0.1,gap),f=1-Math.pow(D.ease,dt*60);last=now;
var settling=ton>0&&Math.abs(tx-mx)+Math.abs(ty-my)+Math.abs(ton-on)>1e-4;
if(settling){mx+=(tx-mx)*f;my+=(ty-my)*f;on+=(ton-on)*f;dirty=true}else{mx=tx;my=ty;on=ton}
var moving=D.animate&&!still&&D.drive!=="scroll"&&D.speed>0,ripple=D.ripple&&ton>0&&!still;
if(moving)seconds+=D.steps>0?gap:dt;if(ripple){interactionTime+=dt;dirty=true}
var ph=D.phase;if(D.animate&&!still){if(D.drive==="scroll")ph+=scrollY/Math.max(1,innerHeight)*D.speed*Math.PI;else ph+=seconds*D.speed}
var next=held(ph);if(dirty||next!==shown)paint(next,interactionTime,on);
if(ripple||settling||(moving&&!D.steps))request();
else if(moving)timer=setTimeout(request,Math.min(1e9,Math.ceil((next+turn/D.steps-ph)/D.speed*1000)));
else last=0}
start()})();`;

const STATIC_RENDER_RUNTIME = `(function(){
var D=__DATA__,c=document.getElementById("dither-canvas");
c.width=D.width;c.height=D.height;
var gl=c.getContext("webgl2",{antialias:false,premultipliedAlpha:false,preserveDrawingBuffer:true,alpha:true});
if(!gl){c.style.background=D.fallback;return}
${GL_SETUP}
setup();
function paint(){var W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform2f(L("uRes"),W,H);gl.uniform1f(L("uTime"),D.phase);gl.uniform1f(L("uInteractionTime"),0);gl.uniform2f(L("uMouse"),0,0);gl.uniform1f(L("uMouseOn"),0);gl.drawArrays(gl.TRIANGLES,0,3)}
function bindImage(id,unit){var el=document.getElementById(id);if(!el)return;function upload(){if(!el.naturalWidth||!el.naturalHeight)return;put(el,unit);paint()}if(el.complete&&el.naturalWidth>0)upload();else el.addEventListener("load",upload,{once:true})}
bindImage("dither-img",0);
bindImage("dither-logo",1);
paint()})();`;

const STYLES: Record<Placement, (width: number, height: number) => string> = {
  page: () =>
    "position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;display:block;pointer-events:none",
  fill: () => "position:absolute;inset:0;width:100%;height:100%;display:block",
  inline: (width, height) =>
    `display:block;width:100%;max-width:${width}px;aspect-ratio:${width}/${height};height:auto`,
};

function escapeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/-->/g, "--\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function pixelSize(name: "width" | "height", size: number): number {
  if (!Number.isFinite(size)) {
    throw new InvalidInput({ message: `${name} must be a finite number.` });
  }

  return Math.max(1, Math.round(size));
}

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function buildEmbed(params: Params, options: EmbedOptions): string {
  const width = pixelSize("width", options.width);
  const height = pixelSize("height", options.height);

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

  const json = escapeInlineJson(data);
  const style = STYLES[options.placement](width, height);

  return `<canvas data-dithered aria-hidden="true" style="${style}"></canvas>
<script>${RUNTIME.replace("__DATA__", () => json)}</script>
`;
}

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

export function buildRenderPage(params: Params, options: RenderPageOptions): string {
  const width = pixelSize("width", options.width);
  const height = pixelSize("height", options.height);
  const phase = stepPhase(options.phase ?? params.phase, params.steps);
  const imageSrc = params.pattern === "image" ? (options.image ?? null) : null;
  const logoSrc = params.logo ? (options.logo ?? null) : null;

  const data = {
    vs: VERT,
    fs: FRAG,
    u: designUniforms(params),
    width,
    height,
    phase,
    fallback: params.transparent
      ? "transparent"
      : (params.palette[Math.floor(params.palette.length / 2)] ?? "#000000"),
  };

  const json = escapeInlineJson(data);
  const imageTag = imageSrc
    ? `<img id="dither-img" src="${escapeAttribute(imageSrc)}" alt="" style="display:none">`
    : "";
  const logoTag = logoSrc
    ? `<img id="dither-logo" src="${escapeAttribute(logoSrc)}" alt="" style="display:none">`
    : "";
  const pageBg = params.transparent ? "transparent" : params.background;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width},height=${height},initial-scale=1">
<title>Dither render</title>
<style>html,body{margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden;background:${pageBg}}#dither-canvas{display:block;width:${width}px;height:${height}px}</style>
</head>
<body>
${imageTag}${logoTag}<canvas id="dither-canvas" width="${width}" height="${height}"></canvas>
<script>${STATIC_RENDER_RUNTIME.replace("__DATA__", () => json)}</script>
</body>
</html>
`;
}
