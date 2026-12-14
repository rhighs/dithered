import { defined } from "../safety.ts";
import { scopeCss } from "./css-scope.ts";
import { EDITOR_CSS, editorScript } from "./editor-runtime.ts";
import { normalizeMarkup } from "./markup.ts";
import { buildLandingStyles } from "./render-styles.ts";
import { esc, generatedMarkup, generatedSource, getEditableRoot, ownedMarkup } from "./roots.ts";
import { type ComponentId, type EditableRoot, type Landing, REGION_IDS } from "./schema.ts";
import { fontLink, luminance } from "./typography.ts";
import { HEX } from "./validators.ts";

const FX_RUNTIME = `(function(){
var C=__CFG__,cv=document.querySelector(".fx"),g=cv.getContext("2d"),P=3,W=0,H=0;
var col={f:C.fg,a:C.accent,m:C.muted};
var still=matchMedia("(prefers-reduced-motion: reduce)").matches;
var M=null,parts=[],pm={x:-1e4,y:-1e4};
function rgb(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]}
var RAMP=C.ramp.map(rgb);
function mark(){var wm=document.querySelector('[data-section-id="page:wordmark"]'),sp=wm&&wm.firstElementChild;if(!wm||!sp||wm.children.length!==1||sp.localName!=="span"||getComputedStyle(wm).display==="none"){M=null;return}
var fs=parseFloat(getComputedStyle(sp).fontSize);if(wm.hasAttribute("data-wordmark-fit")){sp.style.fontSize="";fs=parseFloat(getComputedStyle(sp).fontSize);var k=wm.clientWidth/Math.max(1,sp.scrollWidth);fs=Math.min(fs*k*.995,innerHeight*.2);sp.style.fontSize=fs+"px";wm.style.height=fs*.8+"px"}
if(C.mark!=="dither"&&C.mark!=="pixel"){M=null;return}
var r=sp.getBoundingClientRect(),box=wm.getBoundingClientRect(),cs=getComputedStyle(sp),ox=Math.floor(r.left/P),mw=Math.ceil(r.width/P)+2,mh=Math.ceil(fs/P);
var oc=document.createElement("canvas");oc.width=mw;oc.height=mh;var o=oc.getContext("2d");o.font=cs.fontWeight+" "+(fs/P)+"px "+cs.fontFamily;
if("letterSpacing" in o){o.letterSpacing=(parseFloat(cs.letterSpacing)||0)/P+"px"}
o.fillStyle="#fff";o.textBaseline="alphabetic";o.fillText(sp.textContent,0,fs*.76/P);
var a=o.getImageData(0,0,mw,mh).data,m=new Uint8Array(mw*mh);for(var i=0;i<mw*mh;i++)m[i]=a[i*4+3]>110?1:0;
M={x:ox,y:Math.round((box.top+(C.scrolls?scrollY:0))/P),w:mw,h:mh,m:m,img:g.createImageData(mw,mh)};
if(C.mark==="pixel"){var S=Math.max(2,Math.round(mw/150)),old=parts;parts=[];for(var y=0;y<mh;y+=S)for(var x=0;x<mw;x+=S){if(!m[y*mw+x])continue;var pr=old[parts.length];
parts.push({hx:M.x+x,hy:M.y+y,x:pr?pr.x:M.x+Math.random()*mw,y:pr?pr.y:H+Math.random()*mh*2,vx:0,vy:0,seed:Math.random(),s:S-1})}
if(still)parts.forEach(function(p){p.x=p.hx;p.y=p.hy})}}
function size(){W=Math.ceil(innerWidth/P);H=Math.ceil(innerHeight/P);cv.width=W;cv.height=H;mark()}
size();addEventListener("resize",size);if(document.fonts)document.fonts.ready.then(size);
addEventListener("pointermove",function(e){pm.x=e.clientX/P;pm.y=(e.clientY+(C.scrolls?scrollY:0))/P},{passive:true});
document.documentElement.addEventListener("pointerleave",function(){pm.x=pm.y=-1e4});
var B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
var marks=[
["..a..","..a..","aaaaa","..a..","..a.."],
["..m..",".m.m.","m...m",".m.m.","..m.."],
[".fff.","f...f","f...f",".fff."],
["aaaaa"],
["mm","mm"]
];
var last=performance.now(),t=0;
function frame(now){requestAnimationFrame(frame);if(document.hidden)return;
var dt=Math.min(.05,(now-last)/1000);last=now;t+=dt;
g.clearRect(0,0,W,H);
if(M&&C.mark==="dither"){var d=M.img.data,n=RAMP.length;for(var yy=0;yy<M.h;yy++)for(var xx=0;xx<M.w;xx++){var q=(yy*M.w+xx)*4;if(!M.m[yy*M.w+xx]){d[q+3]=0;continue}
var gx=M.x+xx,gy=M.y+yy,v=.5+.25*Math.sin(gx*.07+t*1.1+Math.sin(gy*.13-t*.7)*2)+.25*Math.sin((gx+gy)*.045-t*.9);
var lv=Math.max(0,Math.min(n-1,Math.floor(v*(n-1)+B[(gx&3)+(gy&3)*4]/16))),c=RAMP[lv];d[q]=c[0];d[q+1]=c[1];d[q+2]=c[2];d[q+3]=255}
g.putImageData(M.img,M.x,M.y)}
if(M&&C.mark==="pixel"){var reach=14*(parts[0]?parts[0].s+1:3),nr=RAMP.length;
for(var pi=0;pi<parts.length;pi++){var p=parts[pi];if(!still){if(t>(p.hx/W)*.9+p.seed*.25){p.vx+=(p.hx-p.x)*.06;p.vy+=(p.hy-p.y)*.06}
var ddx=p.x-pm.x,ddy=p.y-pm.y,dd=ddx*ddx+ddy*ddy;if(dd<reach*reach){var dl=Math.sqrt(dd)||1,push=(1-dl/reach)*3.2;p.vx+=ddx/dl*push;p.vy+=ddy/dl*push}
p.vx*=.8;p.vy*=.8;p.x+=p.vx;p.y+=p.vy}
var wv=Math.sin(p.hx*.036-t*2.2+p.hy*.06)*.5+.5,ci=RAMP[Math.min(nr-1,Math.floor(wv*nr))];g.fillStyle="rgb("+ci[0]+","+ci[1]+","+ci[2]+")";g.fillRect(Math.round(p.x),Math.round(p.y),p.s,p.s)}}
if(C.ambient){for(var i=0;i<8;i++){var sp=marks[i%marks.length],x=((i*.137+.08)*W+(still?0:t*(i%2?1:-1)*1.5)+W)%W,y=(.12+(i*.113)% .7)*H;
g.globalAlpha=.45;for(var r=0;r<sp.length;r++)for(var c=0;c<sp[r].length;c++){var ch=sp[r].charAt(c);if(ch!=="."){g.fillStyle=col[ch];g.fillRect(Math.round(x)+c,Math.round(y)+r,1,1)}}}g.globalAlpha=1}
}
requestAnimationFrame(frame)})();`;

function fxOn(landing: Landing): boolean {
  return landing.tokens.ambient || landing.tokens.wordmark !== "none";
}

function fxScript(landing: Landing, palette: string[]): string {
  const lit = palette.filter((color) => HEX.test(color) && luminance(color) > 0.02);
  const cfg = {
    ambient: landing.tokens.ambient,
    mark: landing.tokens.wordmark,
    scrolls: landing.sections.length > 0,
    ramp: lit.length >= 2 ? lit : [landing.tokens.muted, landing.tokens.accent, landing.tokens.fg],
    accent: landing.tokens.accent,
    fg: landing.tokens.fg,
    muted: landing.tokens.muted,
  };

  return FX_RUNTIME.replace("__CFG__", () => JSON.stringify(cfg).replace(/</g, "\\u003c"));
}

function contentHtml(landing: Landing, roots: Record<string, EditableRoot>): string {
  const shown = (component: ComponentId): boolean => !landing.hidden.includes(component);
  const rootOf = (id: string): EditableRoot => defined(roots[id], `editable root ${id}`);
  const render = (id: string): string => {
    const root = rootOf(id);
    return root.generated
      ? generatedMarkup(generatedSource(landing, id), id, root.html)
      : ownedMarkup(root.html, id);
  };
  const isEmpty = (id: string): boolean => !rootOf(id).generated && !rootOf(id).html.trim();
  const emptyAttributes = (id: string): string =>
    isEmpty(id) ? ' data-composition-empty style="display:none!important"' : "";

  const emptyHero = isEmpty("page:hero");
  const decorative = (region: "wordmark" | "corner1" | "corner2"): boolean => {
    const root = rootOf(`page:${region}`);
    return (
      shown(region) &&
      !isEmpty(root.id) &&
      (!root.generated ||
        (region === "wordmark"
          ? landing.tokens.wordmark !== "none" && Boolean(landing.brand)
          : Boolean(landing.corners[region === "corner1" ? 0 : 1])))
    );
  };

  const wordmark = decorative("wordmark");
  const footer = `<footer class="bottom${landing.sections.length > 0 ? " document-bottom" : ""}" data-section-id="page:footer"${emptyAttributes("page:footer")}>${render("page:footer")}</footer>`;
  const sections = landing.sections
    .map(
      (section) =>
        `<section id="${esc(section.id)}" class="page-section section-${section.layout}${!section.image && (section.layout === "split" || section.layout === "split-reverse" || section.layout === "visual") ? " no-media" : ""}" data-section-id="${esc(section.id)}"${emptyAttributes(section.id)}>${render(section.id)}</section>`,
    )
    .join("");

  const collapsedChrome =
    emptyHero || isEmpty("page:header") || isEmpty("page:footer") || isEmpty("page:wordmark");
  const frameRows = [
    !isEmpty("page:header") ? "auto" : "",
    !emptyHero ? "1fr" : "",
    wordmark ? "auto" : "",
    !isEmpty("page:footer") && (landing.sections.length === 0 || !emptyHero) ? "auto" : "",
  ].filter(Boolean);
  const frameStyle = collapsedChrome
    ? `grid-template-rows:${frameRows.join(" ") || "none"}!important;${emptyHero ? "height:auto!important;min-height:0!important;" : ""}${frameRows.length === 0 ? "padding:0!important;gap:0!important;" : ""}`
    : "";

  const spacerHeight =
    landing.socials.length > 0 && shown("socials")
      ? 38
      : landing.footer && shown("footer")
        ? 19.2
        : 0;
  const bottomSlot =
    landing.sections.length > 0
      ? emptyHero || isEmpty("page:footer")
        ? ""
        : `<div aria-hidden="true" style="min-height:${spacerHeight}px"></div>`
      : footer;

  return `<div class="page" data-hero data-layout="${landing.layout}"${frameStyle ? ` style="${frameStyle}"` : ""}>
<header class="top" data-section-id="page:header"${emptyAttributes("page:header")}>${render("page:header")}</header>
<div class="mid"${emptyHero ? ' style="display:none!important"' : ""}><section class="hero" data-section-id="page:hero"${emptyAttributes("page:hero")}>${render("page:hero")}</section></div>
${wordmark ? `<div class="wm" data-section-id="page:wordmark" data-c="wordmark" data-fill="${landing.tokens.wordmark}"${rootOf("page:wordmark").generated ? " data-wordmark-fit" : ""}>${render("page:wordmark")}</div>` : ""}
${bottomSlot}
${decorative("corner1") ? `<div class="corner c1" data-section-id="page:corner1" data-c="corner1">${render("page:corner1")}</div>` : ""}${decorative("corner2") ? `<div class="corner c2" data-section-id="page:corner2" data-c="corner2">${render("page:corner2")}</div>` : ""}
</div>${landing.sections.length > 0 ? `<main class="page-sections">${sections}</main>${footer}` : ""}`;
}

export function buildLanding(
  landing: Landing,
  background: string,
  palette: string[] = [],
  options: { editor?: boolean } = {},
): string {
  const roots: Record<string, EditableRoot> = landing.html.trim()
    ? {}
    : Object.fromEntries(
        [
          ...REGION_IDS.map((region) => `page:${region}`),
          ...landing.sections.map((section) => section.id),
        ].map((id) => [id, getEditableRoot(landing, id)]),
      );

  const content = landing.html.trim()
    ? `<div class="page">${normalizeMarkup(landing.html, "page:custom")}</div>`
    : contentHtml(landing, roots);
  const baseCss = buildLandingStyles(landing, palette).replace(/</g, "\\3c ");
  const pageCss = landing.css.replace(/</g, "\\3c ");
  const localCss = Object.values(roots)
    .filter((root) => !root.generated)
    .map((root) => scopeCss(root.css, root.id))
    .join("\n")
    .replace(/</g, "\\3c ");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(landing.title || landing.brand)}</title>
${landing.description ? `<meta name="description" content="${esc(landing.description)}">\n` : ""}<meta name="theme-color" content="${landing.tokens.ink}">
${fontLink(landing.fonts)}
<style>
${baseCss}
${pageCss}
${localCss}
</style>
</head>
<body>
${background}
<div class="shade" aria-hidden="true"></div>
${fxOn(landing) ? '<canvas class="fx" aria-hidden="true"></canvas>' : ""}
${content}
${fxOn(landing) ? `<script>${fxScript(landing, palette)}</script>` : ""}
${options.editor && !landing.html.trim() ? `<style>${EDITOR_CSS}</style><script>${editorScript(roots)}</script>` : ""}
</body>
</html>
`;
}
