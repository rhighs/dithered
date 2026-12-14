import {
  type AccentId,
  COMPONENT_REGION,
  type ComponentId,
  type Landing,
  type LayoutId,
  type Place,
  type Tokens,
} from "./schema.ts";
import { fontStack, luminance } from "./typography.ts";
import { HEX } from "./validators.ts";

function shadeCss(tokens: Tokens, layout: LayoutId): string {
  const strength = tokens.shadeStrength;
  const alpha = (factor: number): string =>
    `color-mix(in srgb, var(--ink) ${Math.round(factor * strength * 100)}%, transparent)`;

  switch (tokens.shade) {
    case "none":
      return "none";
    case "side":
      return layout === "center"
        ? `radial-gradient(ellipse at center, ${alpha(0.85)} 0%, ${alpha(0.5)} 45%, transparent 75%)`
        : `linear-gradient(${layout === "right" ? "270deg" : "90deg"}, ${alpha(0.95)} 0%, ${alpha(0.8)} 28%, ${alpha(0.35)} 52%, transparent 72%), linear-gradient(0deg, ${alpha(0.8)}, transparent 22%)`;
    case "bottom":
      return `linear-gradient(0deg, ${alpha(1)} 0%, ${alpha(0.75)} 30%, transparent 70%)`;
    case "vignette":
      return `radial-gradient(ellipse at center, transparent 35%, ${alpha(0.9)} 100%)`;
    case "full":
      return alpha(0.75);
  }
}

function buttonCss(tokens: Tokens): string {
  const base = `.btn{display:inline-flex;align-items:center;justify-content:center;gap:14px;min-height:48px;padding:0 20px;border-radius:var(--radius);font:600 14px/1 var(--body);letter-spacing:-.01em;text-decoration:none;cursor:pointer;transition:transform .2s,background .2s,box-shadow .2s,border-color .2s,color .2s}
.btn:hover{transform:translateY(-2px)}
.btn .arr{font-weight:400;font-size:18px;line-height:0}`;

  switch (tokens.buttonStyle) {
    case "solid":
      return `${base}
.btn.primary{background:var(--accent);color:var(--accent-fg)}
.btn.primary:hover{background:color-mix(in srgb,var(--accent) 85%,#fff)}
.btn.secondary{color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 28%,transparent);background:color-mix(in srgb,var(--ink) 25%,transparent);backdrop-filter:blur(8px)}
.btn.secondary:hover{border-color:var(--accent)}`;
    case "outline":
      return `${base}
.btn.primary{border:1.5px solid var(--accent);color:var(--accent)}
.btn.primary:hover{background:var(--accent);color:var(--accent-fg)}
.btn.secondary{border:1.5px solid color-mix(in srgb,var(--fg) 30%,transparent);color:var(--fg)}
.btn.secondary:hover{border-color:var(--fg)}`;
    case "glass":
      return `${base}
.btn{backdrop-filter:blur(14px) saturate(1.4)}
.btn.primary{background:color-mix(in srgb,var(--accent) 30%,transparent);color:var(--fg);border:1px solid color-mix(in srgb,var(--accent) 60%,transparent)}
.btn.primary:hover{background:color-mix(in srgb,var(--accent) 45%,transparent)}
.btn.secondary{background:color-mix(in srgb,var(--fg) 8%,transparent);color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 18%,transparent)}`;
    case "pixel":
      return `${base}
.btn{border-radius:0;font:400 13px/1 var(--mono);text-transform:uppercase;letter-spacing:.08em}
.btn.primary{background:var(--accent);color:var(--accent-fg);box-shadow:4px 4px 0 var(--fg)}
.btn.primary:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--fg)}
.btn.secondary{color:var(--fg);border:2px solid var(--fg);background:var(--ink)}
.btn.secondary:hover{transform:translate(-2px,-2px);box-shadow:4px 4px 0 var(--accent)}`;
  }
}

const LAYOUT_CSS: Record<LayoutId, string> = {
  left: `.hero{align-self:center;max-width:min(820px,100%)}
.sub{max-width:520px}`,
  center: `.hero{align-self:center;justify-self:center;text-align:center;max-width:min(980px,100%);display:flex;flex-direction:column;align-items:center}
.sub{max-width:560px}
.act,.ctas{justify-content:center}`,
  bottom: `.hero{align-self:end;max-width:min(1100px,100%);padding-bottom:2vh}
h1{font-size:calc(var(--hs) * clamp(52px,7.4vw,140px))}
.sub{max-width:540px}`,
  split: `.hero{align-self:end;display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:clamp(24px,5vw,96px);align-items:end;padding-bottom:2vh}
h1{font-size:calc(var(--hs) * clamp(52px,7vw,132px))}
.side{display:flex;flex-direction:column;gap:26px}
.sub{margin:0}
.act{margin:0}`,
  poster: `.hero{align-self:end;display:flex;flex-direction:column}
h1{max-width:15ch;font-size:calc(var(--hs) * clamp(48px,8.4vw,156px));line-height:.94}
.lower{display:flex;align-items:flex-end;justify-content:space-between;gap:32px;margin-top:clamp(20px,3.5vh,44px);padding-top:22px;border-top:1px solid color-mix(in srgb,var(--fg) 14%,transparent)}
.pitch{max-width:500px}
.sub{margin:0;font-size:16px}
.act{margin-top:18px}`,
  stack: `.hero{align-self:stretch;display:flex;flex-direction:column;justify-content:space-between;padding:2vh 0}
h1{font-size:calc(var(--hs) * clamp(56px,10.5vw,220px));line-height:.92}
.lower{display:flex;justify-content:space-between;align-items:end;gap:32px;flex-wrap:wrap}
.sub{max-width:460px;margin:0}
.act{margin:0}`,
  right: `.hero{align-self:center;justify-self:end;width:min(700px,58%);min-width:0}
.sub{max-width:520px}`,
  inset: `.hero{align-self:center;justify-self:center;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:center;gap:clamp(28px,5vw,80px);width:min(1120px,100%);padding:clamp(28px,4vw,64px);border:1px solid color-mix(in srgb,var(--fg) 22%,transparent);background:color-mix(in srgb,var(--ink) 90%,transparent)}
h1{font-size:calc(var(--hs) * clamp(40px,4.8vw,80px))}
.side .sub{margin:0}`,
  compact: `.page{height:auto;min-height:0}
.mid{padding:clamp(56px,9vw,120px) 0}
.hero{align-self:start;max-width:960px}
h1{font-size:calc(var(--hs) * clamp(40px,5vw,80px))}
.sub{max-width:660px}`,
};

function placeCss(landing: Landing): string {
  const rules = (Object.entries(landing.place) as [ComponentId, Place][]).map(([id, place]) => {
    const widthRule =
      place.w !== undefined
        ? `width:calc(${place.w} * (100% - 2 * var(--px)));max-width:none;`
        : "";
    return `.page [data-c="${id}"],.document-bottom [data-c="${id}"]{position:absolute;left:calc(var(--px) + ${place.x} * (100% - 2 * var(--px)));top:calc(var(--py) + ${place.y} * (100% - 2 * var(--py)));right:auto;bottom:auto;transform:translate(${-place.ax * 100}%,${-place.ay * 100}%);margin:0;z-index:2;${widthRule}}`;
  });

  return rules.length > 0
    ? `@media (min-width:761px){
${rules.join("\n")}
}`
    : "";
}

function rampCss(palette: string[]): string {
  const lit = palette.filter((color) => HEX.test(color) && luminance(color) > 0.04);
  const ramp = lit.length >= 2 ? lit : ["#3d5afe", "#93a5ff", "#ffffff"];
  return [...ramp, ...ramp.slice(0, -1).reverse()].join(",");
}

export function accentCss(style: AccentId): string {
  if (style === "outline") {
    return "color:transparent;-webkit-text-stroke:max(1.5px,.014em) var(--accent)";
  }

  if (style === "gradient") {
    return "color:transparent;background:linear-gradient(120deg,color-mix(in srgb,var(--accent) 55%,var(--ink)),var(--accent) 55%,color-mix(in srgb,var(--accent) 40%,#fff));-webkit-background-clip:text;background-clip:text";
  }

  return "color:var(--accent)";
}

export function buildLandingStyles(landing: Landing, palette: string[]): string {
  const tokens = landing.tokens;
  const visibility = landing.hidden
    .map(
      (id) =>
        `[data-section-id="page:${COMPONENT_REGION[id]}"] [data-c="${id}"]{display:none!important}`,
    )
    .join("\n");

  return `:root{color-scheme:dark;--fg:${tokens.fg};--muted:${tokens.muted};--accent:${tokens.accent};--accent-fg:${tokens.accentFg};--ink:${tokens.ink};--radius:${tokens.radius}px;--hs:${tokens.headlineScale};--display:${fontStack(landing.fonts.display, "display")};--body:${fontStack(landing.fonts.body, "body")};--mono:${fontStack(landing.fonts.mono, "mono")}}
*{box-sizing:border-box}
html,body{height:100%}
html{background:var(--ink)}
body{margin:0;overflow-x:hidden;color:var(--fg);font:400 16px/1.6 var(--body);-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
::selection{background:var(--accent);color:var(--accent-fg)}
.shade{position:fixed;inset:0;z-index:-1;pointer-events:none;background:${shadeCss(tokens, landing.layout)}}
.page{position:relative;height:100vh;height:100svh;display:grid;grid-template-rows:auto 1fr auto auto;grid-template-columns:minmax(0,1fr);--px:clamp(20px,5.5vw,96px);--py:clamp(18px,3vw,40px);padding:var(--py) var(--px);gap:16px}
.page-sections{position:relative}
.page-section{position:relative;padding:clamp(64px,9vw,144px) clamp(20px,5.5vw,96px);border-top:1px solid color-mix(in srgb,var(--fg) 16%,transparent);background:color-mix(in srgb,var(--ink) 94%,transparent);overflow-wrap:anywhere}
.section-copy{min-width:0}
.section-headline{margin:0;font:${tokens.headlineWeight} calc(var(--hs) * clamp(32px,4.4vw,72px))/1.08 var(--display);letter-spacing:${tokens.tracking}em;text-wrap:balance${tokens.uppercase ? ";text-transform:uppercase" : ""}}
.section-headline em{font-style:${tokens.italicAccent ? "italic" : "normal"};${accentCss(tokens.accentStyle)}}
.section-body{max-width:68ch;margin:24px 0 0;font-size:clamp(16px,1.35vw,20px);line-height:1.75;color:color-mix(in srgb,var(--fg) 85%,var(--muted));white-space:pre-line;text-wrap:pretty}
.section-text .section-copy{max-width:960px;margin-inline:auto}
.section-text .section-headline{max-width:20ch}
.section-split,.section-split-reverse{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,6vw,96px);align-items:center;background:linear-gradient(90deg,var(--ink),color-mix(in srgb,var(--ink) 94%,transparent) 50%,transparent)}
.section-split .section-headline,.section-split-reverse .section-headline{font-size:calc(var(--hs) * clamp(32px,3.5vw,58px))}
.section-media{margin:0;min-width:0;overflow:hidden}
.section-media img{display:block;width:100%;height:auto;max-height:80vh;object-fit:contain}
:where(section).section-visual{background:linear-gradient(0deg,var(--ink),color-mix(in srgb,var(--ink) 94%,transparent) 20%,transparent 55%)}
:where(section).section-visual>.section-media{margin-bottom:clamp(32px,5vw,64px)}
:where(section).section-visual>.section-copy{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,6vw,96px);padding-top:28px;border-top:1px solid color-mix(in srgb,var(--fg) 24%,transparent)}
:where(section).section-visual>.section-copy .section-body{margin:0}
:where(section).section-visual>.section-copy:has(>:only-child){grid-template-columns:minmax(0,1fr)}
:where(.page-section).no-media{display:block;background:color-mix(in srgb,var(--ink) 94%,transparent)}
:where(.page-section).no-media>.section-copy{display:block;max-width:960px;margin-inline:auto;padding:0;border:0}
:where(.page-section).no-media .section-headline{max-width:20ch}
:where(section.section-visual).no-media>.section-copy .section-body{margin-top:24px}
.section-column-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:clamp(28px,4vw,64px);margin-top:clamp(40px,6vw,80px)}
.section-column{min-width:0;padding-top:24px;border-top:1px solid color-mix(in srgb,var(--accent) 60%,transparent)}
.section-column .section-headline{font-size:clamp(23px,2.1vw,32px);letter-spacing:${Math.max(tokens.tracking, -0.04)}em}
.section-column .section-body{margin-top:14px;font-size:16px}
.section-editorial{display:grid;grid-template-columns:minmax(180px,1fr) minmax(0,2fr);gap:clamp(32px,7vw,120px);align-items:start}
.section-editorial>.section-headline{font-size:calc(var(--hs) * clamp(28px,3vw,48px));max-width:12ch}
.section-prose .section-body{margin:0}
.section-step-list{counter-reset:step;list-style:none;margin:48px 0 0;padding:0;max-width:1000px}
.section-step-list>.section-column{position:relative;counter-increment:step;padding:28px 0 28px 72px;border-color:color-mix(in srgb,var(--fg) 22%,transparent)}
.section-step-list>.section-column::before{content:counter(step,decimal-leading-zero);position:absolute;left:0;top:32px;font:400 16px/1 var(--mono);color:var(--accent)}
.section-step-list .section-headline{font-size:clamp(24px,3vw,40px)}
.section-faq-list{margin-top:48px;max-width:1000px}
.section-faq-list details{padding:24px 0;border-color:color-mix(in srgb,var(--fg) 22%,transparent)}
.section-faq-list summary{cursor:pointer;padding-right:24px}
.section-faq-list summary::marker{color:var(--accent)}
.section-faq-list .section-body{max-width:68ch;margin-top:20px}
.section-gallery-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(16px,3vw,40px);margin-top:48px;align-items:start}
.section-gallery-grid>figure{margin:0;min-width:0}
.section-gallery-grid img{display:block;width:100%;height:auto;object-fit:contain}
.gallery-slot:where(:not(:has(img))){display:grid;place-items:center;min-height:240px;border:1px dashed color-mix(in srgb,var(--fg) 25%,transparent)}
.gallery-slot:where(:not(:has(img)))::before{content:"Add your image";padding:24px;color:var(--muted);font-size:14px}
.section-quotation{max-width:1080px;margin:0 auto}
.section-quotation blockquote{font-size:calc(var(--hs) * clamp(36px,5.6vw,88px));line-height:1.15;text-wrap:balance}
.section-quotation figcaption{font-size:16px;color:var(--muted);margin-top:32px}
.document-bottom{position:relative;--px:clamp(20px,5.5vw,96px);--py:32px;min-height:102px;padding:var(--py) var(--px);background:var(--ink);border-top:1px solid color-mix(in srgb,var(--fg) 16%,transparent)}
.top,.bottom{display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{display:inline-flex;align-items:center;gap:12px;font:600 22px/1 var(--display);letter-spacing:-.03em}
.brand svg,.brand img{display:block;width:28px;height:28px;flex-shrink:0;object-fit:contain}
.nav{display:flex;gap:8px}
.pill{display:inline-flex;align-items:center;min-height:38px;padding:0 14px;border:1px solid color-mix(in srgb,var(--fg) 20%,transparent);border-radius:var(--radius);background:color-mix(in srgb,var(--ink) 30%,transparent);backdrop-filter:blur(8px);font-size:13px;transition:border-color .2s}
.pill:hover{border-color:var(--accent)}
.mid{display:grid;grid-template-columns:minmax(0,1fr);min-height:0}
.eyebrow{display:inline-flex;align-items:center;gap:10px;margin:0 0 22px;font:500 11px/1 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.pip{width:6px;height:6px;background:var(--accent)}
h1{margin:0;font:${tokens.headlineWeight} calc(var(--hs) * clamp(44px,5.6vw,96px))/1.02 var(--display);letter-spacing:${tokens.tracking}em;text-wrap:balance${tokens.uppercase ? ";text-transform:uppercase" : ""}}
h1 em{white-space:nowrap;font-style:${tokens.italicAccent ? "italic" : "normal"};${accentCss(tokens.accentStyle)}}
.wm{position:relative;display:flex;align-items:flex-start;height:min(15vw,16vh);margin:0 -.04em;font:700 min(18vw,24vh)/.8 var(--display);letter-spacing:-.05em;white-space:nowrap;user-select:none}
.wm span{display:block}
.wm[data-fill="scan"] span{color:transparent;background:repeating-linear-gradient(0deg,color-mix(in srgb,var(--ink) 60%,transparent) 0 2px,transparent 2px 6px),linear-gradient(90deg,${rampCss(palette)});background-size:auto,300% 100%;-webkit-background-clip:text;background-clip:text;animation:roll 7s linear infinite}
.wm[data-fill="scan"]::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 40%,color-mix(in srgb,var(--fg) 70%,transparent) 50%,transparent 60%);background-size:250% 100%;mix-blend-mode:overlay;animation:sweep 3.2s cubic-bezier(.6,0,.2,1) infinite;pointer-events:none}
.wm[data-fill="dither"]>span:only-child,.wm[data-fill="pixel"]>span:only-child{color:transparent}
@keyframes roll{to{background-position:0 0,300% 0}}
@keyframes sweep{from{background-position:150% 0}to{background-position:-50% 0}}
.sub{margin:24px 0 0;font-size:clamp(16px,1.3vw,20px);line-height:1.65;color:color-mix(in srgb,var(--fg) 80%,var(--muted));text-wrap:pretty}
.act{display:flex;align-items:center;flex-wrap:wrap;gap:14px 22px;margin-top:30px}
.ctas{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
.note{display:inline-flex;align-items:center;gap:12px;font:500 12px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--fg)}
.orbit{position:relative;flex-shrink:0;width:22px;height:22px;border:1px dashed color-mix(in srgb,var(--accent) 55%,transparent);border-radius:50%;animation:spin 3.2s linear infinite}
.orbit::before{content:"";position:absolute;inset:7px;background:var(--accent)}
.orbit i{position:absolute;top:-3px;left:calc(50% - 2.5px);width:5px;height:5px;background:var(--fg)}
@keyframes spin{to{transform:rotate(1turn)}}
.type{display:inline-block;overflow:hidden;white-space:nowrap;width:calc(var(--n) * (1ch + .08em) + 1.6ch);max-width:100%;animation:type 1.6s steps(var(--n)) .4s both}
.type::after{content:"";display:inline-block;width:.62em;height:1.05em;margin-left:.35em;vertical-align:-.18em;background:var(--accent);animation:blink 1s steps(1) infinite}
@keyframes type{from{width:0}}
@keyframes blink{50%{opacity:0}}
.bottom{isolation:isolate;font-size:12px;color:var(--muted)}
.socials{display:flex;gap:6px}
.soc{display:grid;place-items:center;width:38px;height:38px;border-radius:var(--radius);color:var(--muted);transition:color .2s,background .2s}
.soc:hover{color:var(--fg);background:color-mix(in srgb,var(--fg) 10%,transparent)}
.fx{position:${landing.sections.length > 0 ? "absolute" : "fixed"};inset:0;width:100%;height:100vh;height:100svh;pointer-events:none;image-rendering:pixelated}
.corner{position:${landing.sections.length > 0 ? "absolute" : "fixed"};font:500 10px/1.4 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--muted);opacity:.85;pointer-events:none}
.c1{top:clamp(76px,12vh,130px);right:clamp(20px,5.5vw,96px)}
.c2{bottom:clamp(64px,10vh,110px);right:clamp(20px,5.5vw,96px)}
${buttonCss(tokens)}
${LAYOUT_CSS[landing.layout]}
${placeCss(landing)}
${visibility}
@media (max-width:760px){
.page{padding:18px 20px}
.nav .pill:not(:last-child){display:none}
.hero{align-self:end!important;justify-self:stretch!important;display:block!important;width:auto!important;max-width:100%!important;padding:0 0 2vh!important}
.page[data-layout="inset"] .hero{padding:24px!important}
.side,.lower{display:block!important;margin-top:20px}
h1{font-size:calc(var(--hs) * clamp(38px,11vw,64px))!important;line-height:1.02!important}
.sub{font-size:15px;margin-top:18px!important}
.act{margin-top:22px!important}
.corner{display:none}
.section-split,.section-split-reverse,.section-editorial,:where(section).section-visual>.section-copy{grid-template-columns:minmax(0,1fr);gap:32px}
.section-split .section-headline,.section-split-reverse .section-headline,.section-headline{font-size:calc(var(--hs) * clamp(30px,8.5vw,48px))}
.section-editorial>.section-headline{max-width:none}
.section-gallery-grid{grid-template-columns:minmax(0,1fr);gap:24px}
.gallery-slot:where(:not(:has(img))){min-height:200px}
.section-quotation blockquote{font-size:calc(var(--hs) * clamp(32px,8vw,48px))}
.section-step-list>.section-column{padding-left:52px}
.section-step-list>.section-column::before{font-size:14px}
.section-column .section-headline{font-size:25px}
.section-body{margin-top:20px;font-size:16px}
.section-column-grid{gap:32px}
.document-bottom{--px:20px;--py:24px;flex-wrap:wrap;min-height:86px}
.shade{background:linear-gradient(0deg,color-mix(in srgb,var(--ink) ${Math.round(tokens.shadeStrength * 95)}%,transparent) 0%,color-mix(in srgb,var(--ink) ${Math.round(tokens.shadeStrength * 70)}%,transparent) 50%,transparent 85%)}
}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}
