import { SHADER_PATTERNS } from "./shader-patterns.ts";

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG_HEADER = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2 uRes;
uniform float uCells;
uniform float uTime;
uniform float uInteractionTime;
uniform float uSeed;
uniform float uScale;
uniform float uWarp;
uniform float uRot;
uniform float uTwist;
uniform float uDetail;
uniform float uContrast;
uniform float uBias;
uniform float uGamma;
uniform float uVignette;
uniform float uDither;
uniform float uShift;
uniform int uPattern;
uniform int uDitherMode;
uniform int uShape;
uniform int uCount;
uniform int uInvert;
uniform int uTransparent;
uniform vec3 uPal[8];
uniform vec3 uBg;
uniform sampler2D uImg;
uniform int uHasImg;
uniform vec2 uImgSize;
uniform int uFit;
uniform int uColorMap;
uniform float uImageMix;
uniform int uImageBlend;
uniform vec2 uCenter;
uniform float uStretch;
uniform int uMirror;
uniform float uGrain;
uniform int uCellStyle;
uniform float uGap;
uniform int uInteract;
uniform float uIRadius;
uniform float uIStrength;
uniform vec2 uMouse;
uniform float uMouseOn;
uniform int uDMotion;
uniform float uDSpeed;
uniform sampler2D uMark;
uniform int uHasMark;
uniform vec2 uMarkSize;
uniform vec2 uMarkAt;
uniform float uMarkScale;
uniform float uMarkTone;
uniform float uMarkMix;
uniform float uMarkHalo;
uniform int uMarkOwn;

const float TAU = 6.28318530718;
`;

const FRAG_PIPELINE = `
vec4 sampleImage(vec2 q, float zoom) {
  if (uHasImg == 0) {
    return vec4(vec3(clamp(0.5 + (q.x - q.y) * 0.3, 0.0, 1.0)), 1.0);
  }
  float side = min(uRes.x, uRes.y);
  vec2 frameExt = uRes / side;
  float ia = uImgSize.x / uImgSize.y;
  float ca = frameExt.x / frameExt.y;
  bool matchHeight = (uFit == 0) == (ia > ca);
  vec2 ext = matchHeight ? vec2(frameExt.y * ia, frameExt.y) : vec2(frameExt.x, frameExt.x / ia);
  vec2 uv = vec2(0.5 + q.x / (2.0 * ext.x), 0.5 - q.y / (2.0 * ext.y));
  if (uPattern != 20 && uFit == 0) uv = clamp(uv, 0.0, 1.0);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
  float texels = uImgSize.x * zoom / (uCells * ext.x);
  vec4 c = textureLod(uImg, uv, log2(max(texels, 1.0)));
  return c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0);
}

vec3 blendImage(vec3 base, vec3 img) {
  vec3 b = clamp(base, 0.0, 1.0);
  vec3 darker = b * img;
  vec3 lighter = 1.0 - (1.0 - b) * (1.0 - img);
  if (uImageBlend == 1) return mix(2.0 * darker, 2.0 * lighter - 1.0, step(0.5, b));
  if (uImageBlend == 2) return darker;
  if (uImageBlend == 3) return lighter;
  return img;
}

vec3 rampColor(float v) {
  int last = max(uCount, 1) - 1;
  float at = clamp(v, 0.0, 1.0) * float(last);
  int i = int(at);
  return mix(uPal[i], uPal[min(i + 1, last)], fract(at));
}

float markAlpha(vec2 uv, float mipLevel) {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return textureLod(uMark, uv, mipLevel).a;
}

vec3 sampleMark(vec2 p) {
  float ar = uMarkSize.x / uMarkSize.y;
  vec2 half_ = ar >= 1.0 ? vec2(uMarkScale, uMarkScale / ar) : vec2(uMarkScale * ar, uMarkScale);
  vec2 uv = vec2(0.5 + (p.x - uMarkAt.x) / (2.0 * half_.x), 0.5 - (p.y - uMarkAt.y) / (2.0 * half_.y));
  float mipLevel = log2(max(uMarkSize.x / (uCells * half_.x), 1.0));
  float a = markAlpha(uv, mipLevel);
  float grown = a;
  if (uMarkHalo > 0.0) {
    float reach = uMarkHalo * 0.12 * uMarkScale;
    float widen = max(reach * 0.35 * uCells * 0.5, 1.0);
    float haloMip = mipLevel + log2(widen);
    for (int i = 0; i < 24; i++) {
      float t = float(i) * 2.39996;
      vec2 d = vec2(cos(t), sin(t)) * reach * sqrt((float(i) + 0.5) / 24.0);
      vec2 tap = uv + vec2(d.x / (2.0 * half_.x), -d.y / (2.0 * half_.y));
      grown = max(grown, markAlpha(tap, haloMip) * widen);
    }
  }
  vec4 c = a > 0.0 ? textureLod(uMark, uv, mipLevel) : vec4(0.0);
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  return vec3(a, grown, dot(rgb, vec3(0.2126, 0.7152, 0.0722)));
}

float bayer2(vec2 a) {
  a = mod(floor(a), 2.0);
  return fract(a.x * 0.5 + a.y * 0.75);
}

float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }

float bayer16(vec2 a) { return bayer8(0.5 * a) * 0.25 + bayer2(a); }

float threshold(vec2 cell) {
  if (uDitherMode == 1) return bayer2(cell) + 0.125;
  if (uDitherMode == 2) return bayer4(cell) + 0.03125;
  if (uDitherMode == 3) return bayer8(cell) + 0.0078125;
  if (uDitherMode == 4) return bayer16(cell) + 0.001953125;
  if (uDitherMode == 5) return fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
  if (uDitherMode == 6) return fract(sin(dot(cell + uSeed, vec2(12.9898, 78.233))) * 43758.5453);
  if (uDitherMode == 7) {
    vec2 f = fract(cell / 4.0) - 0.375;
    return length(f) * 1.335;
  }
  if (uDitherMode == 8) return fract((cell.x + cell.y) / 4.0) + 0.125;
  if (uDitherMode == 9) {
    return max(fract((cell.x + cell.y) / 6.0), fract((cell.x - cell.y) / 6.0)) * (54.0 / 61.0);
  }
  return 0.5;
}

float ditherAt(vec2 cell) {
  float loopPos = fract(uTime / TAU);
  if (uDMotion == 1) {
    vec2 moved = cell + floor(loopPos * 48.0 * uDSpeed);
    return threshold(moved - 48.0 * floor(moved.y / 48.0));
  }
  if (uDMotion == 2) return fract(threshold(cell) + loopPos * uDSpeed);
  if (uDMotion == 3) {
    float frame = floor(loopPos * 12.0 * uDSpeed);
    return threshold(cell + floor(hash2(vec2(frame, 3.1)) * 48.0));
  }
  return threshold(cell);
}

float shapeMask(vec2 p) {
  if (uShape == 1) return step(length(p), 1.0);
  if (uShape == 2) {
    vec2 s = p * p;
    return step(dot(s, s), 1.0);
  }
  if (uShape == 3) {
    vec2 a = abs(p);
    return step(max(a.x * 0.866 + a.y * 0.5, a.y), 0.92);
  }
  if (uShape == 4) return step(abs(p.x) + abs(p.y), 1.0);
  return 1.0;
}

bool asciiInk(vec2 local, float luminance, float dither) {
  int glyph = int(clamp(floor(clamp(luminance, 0.0, 1.0) * 7.0 + dither * uDither + 0.5), 0.0, 7.0));
  uvec2 bits = uvec2(0u);
  if (glyph == 1) bits = uvec2(0x0u, 0x80u);
  else if (glyph == 2) bits = uvec2(0x80u, 0x4u);
  else if (glyph == 3) bits = uvec2(0xf8000u, 0x0u);
  else if (glyph == 4) bits = uvec2(0xf9080u, 0x84u);
  else if (glyph == 5) bits = uvec2(0xfbaa0u, 0x2aeu);
  else if (glyph == 6) bits = uvec2(0x57d4au, 0x295fu);
  else if (glyph == 7) bits = uvec2(0xade2eu, 0x3a17u);
  vec2 uv = (local - 0.5) / (1.0 - uGap) + 0.5;
  ivec2 pixel = ivec2(floor(uv * vec2(6.0, 8.0) - 0.5));
  if (pixel.x < 0 || pixel.x >= 5 || pixel.y < 0 || pixel.y >= 7) return false;
  uint rows = pixel.y < 4 ? bits.x : bits.y;
  uint shift = uint((pixel.y % 4) * 5 + pixel.x);
  return ((rows >> shift) & 1u) != 0u;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float side = min(uRes.x, uRes.y);
  float cellPx = side / uCells;
  vec2 across = uRes / cellPx;
  vec2 pad = (ceil(across - 1e-3) - across) * 0.5;
  vec2 cell = floor(frag / cellPx + pad);
  vec2 local = frag / cellPx + pad - cell;
  vec2 centre = (cell + 0.5 - pad) * cellPx;
  vec2 p = (centre - uRes * 0.5) / (side * 0.5);
  p.y = -p.y;

  if (shapeMask(p) < 0.5) {
    outColor = uTransparent == 1 ? vec4(0.0) : vec4(uBg, 1.0);
    return;
  }

  if (uCellStyle != 3 && (uGap > 0.0 || uCellStyle != 0)) {
    vec2 l = abs(local - 0.5) * 2.0;
    float edge = uCellStyle == 1 ? length(l) : (uCellStyle == 2 ? l.x + l.y : max(l.x, l.y));
    if (edge > 1.0 - uGap) {
      outColor = uTransparent == 1 ? vec4(0.0) : vec4(uBg, 1.0);
      return;
    }
  }

  vec2 dm = p - uMouse;
  float rr = length(dm);
  float radius = max(uIRadius, 0.001);
  float r = rr / radius;
  float edge = 1.0 - smoothstep(0.72, 1.0, r);
  float power = uMouseOn * uIStrength;
  vec2 away = dm / max(rr, 1e-4);
  vec2 pp = p;
  float cleared = 0.0;
  float wave = 0.0;
  if (uInteract == 1 && r < 1.0 && power > 0.0) {
    pp = uMouse + dm / (1.0 + 1.6 * power * edge);
  } else if (uInteract == 2 && r < 1.0 && power > 0.0) {
    float hole = min(0.7, 0.48 * power);
    float sourceR = max(0.0, (r - hole) / (1.0 - hole));
    pp = uMouse + away * sourceR * radius;
    cleared = (1.0 - smoothstep(hole * 0.65, max(hole, 0.001), r)) * min(power, 1.0);
  } else if (uInteract == 3 && r < 1.0 && power > 0.0) {
    float annulus = smoothstep(0.04, 0.28, r) * edge;
    pp = uMouse + rot(power * annulus * 4.4) * dm;
  } else if (uInteract == 5 && r < 1.0 && power > 0.0) {
    float bands = clamp(radius * uCells / 8.0, 1.5, 3.0);
    wave = sin(r * TAU * bands - uInteractionTime * 4.0) * edge * smoothstep(0.0, 0.12, r);
    pp = p + away * wave * radius * 0.12 * power;
  }
  vec2 markPoint = pp;

  if (uMirror == 1 || uMirror == 3) pp.x = abs(pp.x);
  if (uMirror == 2 || uMirror == 3) pp.y = abs(pp.y);
  pp = (pp - uCenter) * vec2(exp(-uStretch), exp(uStretch));

  vec2 q = rot(uRot) * pp * uScale;
  q = rot(uTwist * length(q)) * q;
  if (uWarp > 0.0 && uPattern != 4 && uPattern != 14) {
    vec2 so = vec2(hash1(3.0), hash1(4.0)) * 40.0;
    q += uWarp * (vec2(noise(q * 1.3 + so + dr(0.5)), noise(q * 1.3 + so + 7.7 - dr(0.5))) - 0.5) * 2.0;
  }

  vec3 rgb;
  bool nearest = uColorMap == 0;
  if (uPattern == 20) {
    vec4 img = sampleImage(q, uScale);
    if (img.a < 0.5) {
      outColor = uTransparent == 1 ? vec4(0.0) : vec4(uBg, 1.0);
      return;
    }
    rgb = img.rgb;
  } else {
    float field = pattern(q, pp);
    vec2 at = markPoint;
    if (uImageBlend == 4) at += vec2(cos(field * TAU), sin(field * TAU)) * 0.1;
    vec4 img = uHasImg == 1 && uImageMix > 0.0 ? sampleImage(at, 1.0) : vec4(0.0);
    float weight = uImageMix * img.a;
    nearest = nearest && weight > 0.0;
    rgb = nearest ? rampColor(field) : vec3(field);
    if (weight > 0.0) rgb = rgb * (1.0 - weight) + blendImage(rgb, img.rgb) * weight;
  }
  rgb = (rgb - 0.5) * uContrast + 0.5 + uBias;
  rgb = clamp(rgb, 0.0, 1.0);
  rgb = vec3(powPos(rgb.r, uGamma), powPos(rgb.g, uGamma), powPos(rgb.b, uGamma));
  rgb *= 1.0 - uVignette * smoothstep(0.35, 1.45, length(p));
  if (uInvert == 1) rgb = 1.0 - rgb;
  if (uHasMark == 1) {
    vec3 m = sampleMark(markPoint);
    float tone = uMarkOwn == 1 ? m.z * mix(0.5, 1.0, uMarkTone) : uMarkTone;
    rgb = mix(rgb, vec3(1.0 - uMarkTone), smoothstep(0.2, 0.5, m.y) * (1.0 - m.x) * uMarkMix);
    rgb = mix(rgb, vec3(tone), m.x * uMarkMix);
  }
  if (uInteract == 2 && cleared > 0.0) rgb = mix(rgb, vec3(0.03), cleared);
  else if (uInteract == 4 && r < 1.0 && power > 0.0) {
    float reveal = clamp(power * (1.0 - smoothstep(0.35, 1.0, r)), 0.0, 1.0);
    rgb = mix(rgb, vec3(0.6) + rgb * 0.35, reveal);
  } else if (uInteract == 5 && r < 1.0 && power > 0.0) rgb += wave * min(power, 1.5) * 0.24;
  rgb += (hash2(cell + 17.0).x - 0.5) * uGrain;

  int count = max(uCount, 1);
  float n = float(count);
  float t = ditherAt(cell) - 0.5;
  if (uCellStyle == 3 && !asciiInk(local, dot(rgb, vec3(0.2126, 0.7152, 0.0722)), t)) {
    outColor = uTransparent == 1 ? vec4(0.0) : vec4(uBg, 1.0);
    return;
  }
  float idx;
  if (nearest) {
    vec3 c = rgb + t * uDither * 0.35;
    float best = 1e9;
    idx = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= count) break;
      vec3 d = c - uPal[i];
      float e = dot(d * d, vec3(0.299, 0.587, 0.114));
      if (e < best) {
        best = e;
        idx = float(i);
      }
    }
  } else {
    float v = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    idx = clamp(floor(v * (n - 1.0) + t * uDither + 0.5), 0.0, n - 1.0);
  }
  outColor = vec4(uPal[clamp(int(mod(idx + uShift, n)), 0, count - 1)], 1.0);
}
`;

export const FRAG = `${FRAG_HEADER}${SHADER_PATTERNS}${FRAG_PIPELINE}`;
