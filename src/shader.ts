import { CELL_STYLES, COLOR_MAPS, DITHER_MOTIONS, DITHERS, FITS, INTERACTIONS, MIRRORS, PATTERNS, type Params, SHAPES, hexToRgb } from "./params.ts";

/* One fragment shader draws every avatar and background.

   The image is cut into a square grid of `cells`; every fragment snaps to the
   centre of its cell, so the pattern, the dither threshold and the shape mask
   are all evaluated once per pixel-art pixel. That keeps the output identical
   at any export size: a 64-cell avatar is the same 64×64 grid at 256px or
   2048px. For other aspects, `cells` counts across the shorter side.

   Time arrives as a phase angle. Every pattern moves only through whole
   multiples of it, or drifts around a circle in noise space, so advancing the
   phase by 2π returns the exact first frame: exported videos loop seamlessly. */

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2 uRes;
uniform float uCells;
uniform float uTime;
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

// A point that circles once per 2π of phase: moving noise that still loops.
vec2 dr(float r) { return r * vec2(cos(uTime), sin(uTime)); }

float hash1(float n) { return fract(sin(n * 127.1 + uSeed * 0.731) * 43758.5453); }
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))) + uSeed * 0.917;
  return fract(sin(p) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i).x;
  float b = hash2(i + vec2(1.0, 0.0)).x;
  float c = hash2(i + vec2(0.0, 1.0)).x;
  float d = hash2(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  float norm = 0.0;
  int oct = int(clamp(uDetail, 1.0, 7.0));
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 7; i++) {
    if (i >= oct) break;
    v += a * noise(p);
    norm += a;
    p = m * p;
    a *= 0.5;
  }
  return v / norm;
}

// x: distance to nearest feature, y: to second nearest, z: id of nearest.
vec3 voronoi(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = hash2(i + g);
      o = 0.5 + 0.5 * sin(uTime + TAU * o);
      float d = length(g + o - f);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash2(i + g).y;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return vec3(d1, d2, id);
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// A twinkling point: at most one per grid cell, exactly one pixel-art cell in
// size (a grid cell holds 3×3 of them). Returns brightness, or -1 for none.
float star(vec2 q, float density, float t) {
  vec2 sg = q * uCells / (6.0 * uScale);
  vec2 id = floor(sg);
  vec2 h = hash2(id + 7.0);
  if (h.x < 1.0 - density || floor(fract(sg) * 3.0) != floor(hash2(id + 31.0) * 3.0)) return -1.0;
  // A whole number of blinks per loop keeps exported videos seamless.
  return 0.5 + 0.5 * sin(t * floor(12.0 + h.y * 24.0) + h.y * TAU);
}

// Deep space: a nebula sky over a ridge line, twinkling stars, a ringed
// planet turning once per loop, and a moon orbiting it.
float space(vec2 q, float t, vec2 so) {
  vec2 c = vec2(0.85, 0.32);
  float R = 0.52;

  float v = 0.5 + 0.08 * clamp(-q.y, -1.0, 1.0);
  float band = exp(-pow((q.y - q.x * 0.3 - 0.15) * 1.5, 2.0));
  v += smoothstep(0.45, 0.85, fbm(q * 0.8 + so + dr(0.25))) * 0.2 * band;
  float s = star(q, 0.16, t);
  if (s >= 0.0) v = mix(0.72, 1.0, s);

  vec2 d = (q - c) / R;
  float r2 = dot(d, d);
  float glow = 1.0 - (sqrt(r2) - 1.0) / 0.08;
  if (r2 > 1.0 && glow > 0.0) v = max(v, 0.62 * glow);

  // The ring is a tilted ellipse; its upper half passes behind the planet.
  vec2 rq = rot(0.35) * d;
  vec2 e = vec2(rq.x, rq.y / 0.22);
  float rd = length(e);
  float ring = step(1.35, rd) * step(rd, 2.1) * step(0.0, sin(rd * 26.0) + 0.5) * step(0.32, noise(e * 9.0 + so));
  float ringV = 0.78 + 0.12 * sin(rd * 9.0);

  float ma = t * 2.0 + 1.0;
  vec2 mc = c + rot(-0.35) * vec2(cos(ma) * 2.3, sin(ma) * 0.5) * R;
  vec2 md = (q - mc) / (R * 0.15);
  float mr2 = dot(md, md);
  vec3 L = normalize(vec3(-0.55, 0.45, 0.7));
  float moon = mr2 < 1.0 ? 0.3 + 0.48 * max(dot(vec3(md, sqrt(1.0 - mr2)), L), 0.0) : -1.0;
  bool moonBehind = sin(ma) > 0.0;

  if (moon >= 0.0 && moonBehind) v = moon;
  if (ring > 0.0 && rq.y >= 0.0) v = ringV;
  if (r2 < 1.0) {
    vec3 n = vec3(d, sqrt(1.0 - r2));
    // Turning about the planet's axis: one whole turn per loop.
    vec2 xz = rot(t) * n.xz;
    vec3 sp = vec3(xz.x, n.y, xz.y);
    float tex = 0.5 * (fbm(sp.xy * 2.2 + so) + fbm(sp.zy * 2.2 + so + 3.1));
    float lam = max(dot(n, L), 0.0);
    v = mix(0.26, 0.98, lam) - smoothstep(0.48, 0.58, tex) * 0.3 * lam;
    v *= 0.88 + 0.12 * n.z;
  }
  if (ring > 0.0 && rq.y < 0.0) v = ringV * (r2 < 1.0 ? 1.0 : 0.94);
  if (moon >= 0.0 && !moonBehind) v = moon;

  // A ridge line along the bottom, with a few beacons on it.
  float ridge = -0.74 + 0.18 * fbm(vec2(q.x * 1.4, 3.7) + so) + 0.05 * noise(vec2(q.x * 7.0, 1.3) + so);
  if (q.y < ridge) {
    v = 0.1 + 0.16 * fbm(q * 5.0 + so);
    if (q.y > ridge - 0.025) v = 0.42;
    float b = star(q, 0.05, t);
    if (b >= 0.0 && q.y > ridge - 0.3) v = b > 0.5 ? 0.92 : 0.3;
  }
  return clamp(v, 0.0, 1.0);
}

// A spiral galaxy seen at a tilt: a bright core, log-spiral arms (one per
// two detail steps) laced with dust, over a sparse starfield. The disc turns
// once per loop.
float galaxy(vec2 q, float t, vec2 so, float k) {
  float v = 0.03 + 0.05 * smoothstep(0.5, 0.9, fbm(q * 0.7 + so));
  float s = star(q, 0.08, t);
  if (s >= 0.0) v = mix(0.45, 1.0, s);

  vec2 g = rot(0.45) * q;
  g.y /= 0.45;
  float r = length(g);
  float a = atan(g.y, g.x);
  float arms = max(2.0, floor(k * 0.5));
  float spiral = pow(0.5 + 0.5 * cos(arms * (a - t) + log(r + 0.04) * arms * 2.4), 2.5);
  float dust = fbm(rot(-t) * g * 2.2 + so);
  float disc = exp(-r * 1.5);
  float lum = disc * (0.15 + 0.85 * spiral) * (0.45 + 0.8 * dust) + exp(-r * r * 40.0) + exp(-r * 5.0) * 0.3;
  // Dust lanes cut dark gaps through the arms.
  lum *= 1.0 - smoothstep(0.55, 0.75, dust) * 0.6 * disc;
  return clamp(max(v, lum), 0.0, 1.0);
}

// A planet rising from the bottom edge, its lit limb wrapped in atmosphere,
// under a starfield and a small moon running through its phases. The top of
// the frame stays dark and quiet: room for a headline.
float horizon(vec2 q, float t, vec2 so) {
  float v = 0.03 + 0.08 * smoothstep(0.3, -0.7, q.y);
  v += smoothstep(0.55, 0.85, fbm(q * 0.9 + so + dr(0.2))) * 0.1;
  float s = star(q, 0.08, t);
  if (s >= 0.0) v = mix(0.5, 1.0, s);

  // The moon stays put; its light comes round once per loop.
  vec2 md = (q - vec2(1.15, 0.45)) / 0.11;
  float mr2 = dot(md, md);
  if (mr2 < 1.0) {
    vec3 n = vec3(md, sqrt(1.0 - mr2));
    v = 0.04 + 0.86 * smoothstep(0.0, 0.15, dot(n, vec3(cos(t), 0.15, sin(t))));
  }

  vec2 c = vec2(0.15, -3.2);
  float R = 2.65;
  vec2 d = (q - c) / R;
  float r = length(d);
  if (r > 1.0) {
    float glow = exp(-(r - 1.0) * R / 0.09);
    v = max(v, 0.85 * glow);
    return clamp(v, 0.0, 1.0);
  }
  vec3 n = vec3(d, sqrt(1.0 - r * r));
  vec2 xz = rot(t) * n.xz;
  vec3 sp = vec3(xz.x, n.y, xz.y);
  float tex = 0.5 * (fbm(sp.xy * 3.0 + so) + fbm(sp.zy * 3.0 + so + 3.1));
  float bands = 0.5 + 0.5 * sin(n.y * 40.0 + tex * 7.0);
  // Lit from the upper right, so a terminator crosses the disc.
  vec3 L = normalize(vec3(0.75, 0.55, 0.2));
  float lam = max(dot(n, L), 0.0);
  float rim = pow(1.0 - n.z, 4.0) * lam;
  return clamp(mix(0.02, 0.8, lam * lam) * (0.55 + 0.45 * bands) + rim * 0.35, 0.0, 1.0);
}

float pattern(vec2 q, vec2 p) {
  float t = uTime;
  vec2 so = vec2(hash1(1.0), hash1(2.0)) * 50.0;
  float k = max(uDetail, 1.0);

  if (uPattern == 0) return q.x * 0.3 + 0.5;
  if (uPattern == 1) return length(q) * 0.55;
  if (uPattern == 2) return fract(atan(q.y, q.x) / TAU * floor(k * 0.5 + 1.0) + t / TAU);
  if (uPattern == 3) return fbm(q + so + dr(0.6));
  if (uPattern == 4) {
    vec2 w = vec2(fbm(q + so), fbm(q + so + 5.2));
    vec2 w2 = vec2(fbm(q + 4.0 * w + vec2(1.7, 9.2) + dr(0.5)), fbm(q + 4.0 * w + vec2(8.3, 2.8) - dr(0.4)));
    return fbm(q + 4.0 * w2);
  }
  if (uPattern == 5) return voronoi(q * 1.5 + so).z;
  if (uPattern == 6) {
    vec3 v = voronoi(q * 1.5 + so);
    return clamp((v.y - v.x) * 2.0, 0.0, 1.0);
  }
  if (uPattern == 7) {
    float s = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float a = hash1(fi + 10.0) * TAU;
      vec2 d = vec2(cos(a), sin(a));
      s += sin(dot(q, d) * (2.0 + hash1(fi + 20.0) * k) + t + hash1(fi + 30.0) * TAU);
    }
    return s * 0.1 + 0.5;
  }
  if (uPattern == 8) {
    float s = sin(q.x * 2.1 + t) + sin(q.y * 1.7 - t) + sin((q.x + q.y) * 1.3 + 2.0 * t);
    s += sin(length(q + vec2(sin(t), cos(t)) * 0.6) * 2.4 - t);
    return s * 0.125 + 0.5;
  }
  if (uPattern == 9) return 0.5 + 0.5 * sin(length(q) * k * 2.5 - t * 2.0);
  if (uPattern == 10) {
    float arms = floor(k * 0.5 + 1.0);
    return fract(atan(q.y, q.x) / TAU * arms + length(q) * 0.8 - t / TAU);
  }
  if (uPattern == 11) {
    vec2 g = q * 1.5 + so;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    if (hash2(id).x > 0.5) f.x = -f.x;
    float d = abs(abs(f.x + f.y) - 0.5) / 1.41421;
    float d2 = min(length(f - 0.5), length(f + 0.5));
    float arc = abs(d2 - 0.5);
    return 1.0 - clamp(mix(d, arc, step(0.5, hash2(id + 7.0).y)) * 3.0, 0.0, 1.0);
  }
  if (uPattern == 12) {
    float s = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      vec2 c = (vec2(hash1(fi + 40.0), hash1(fi + 50.0)) - 0.5) * 2.4;
      c += 0.4 * vec2(sin(t * floor(1.0 + hash1(fi) * 2.0) + fi), cos(t * floor(1.0 + hash1(fi + 3.0) * 2.0) + fi * 2.0));
      float r = 0.25 + 0.35 * hash1(fi + 60.0);
      s += r * r / max(dot(q - c, q - c), 1e-3);
    }
    return clamp(s * 0.35, 0.0, 1.0);
  }
  if (uPattern == 13) return 0.5 + 0.5 * sin(q.x * 2.0 + q.y + fbm(q * 1.2 + so + dr(0.3)) * 8.0);
  if (uPattern == 14) {
    float r = length(p);
    float rad = 0.78;
    float a = hash1(70.0) * TAU + t;
    vec3 l = normalize(vec3(cos(a), sin(a), 0.9));
    if (r > rad) return 0.12 - (p.y + 1.0) * 0.04;
    vec3 n = normalize(vec3(p / rad, sqrt(max(1.0 - r * r / (rad * rad), 0.0))));
    float diff = max(dot(n, l), 0.0);
    float spec = pow(max(dot(reflect(-l, n), vec3(0.0, 0.0, 1.0)), 0.0), 24.0);
    float tex = fbm(q * 0.8 + so) * uWarp * 0.6;
    return clamp(0.08 + diff * 0.75 + spec * 0.4 + tex, 0.0, 1.0);
  }
  if (uPattern == 15) return fract(abs(q.x) * 0.5 + abs(q.y) * 0.5 - t / TAU);
  if (uPattern == 16) {
    float v = 0.0;
    float a = 0.5;
    vec2 g = q + so;
    int oct = int(clamp(uDetail, 1.0, 7.0));
    for (int i = 0; i < 7; i++) {
      if (i >= oct) break;
      float n = 1.0 - abs(noise(g + dr(0.3)) * 2.0 - 1.0);
      v += a * n * n;
      g *= 2.03;
      a *= 0.5;
    }
    return v * 1.2;
  }
  if (uPattern == 17) {
    float band = fbm(vec2(q.x * 0.6, q.y * 0.15) + so + dr(0.3));
    return clamp(0.5 + 0.5 * sin(q.x * 1.5 + band * 6.0) * (1.0 - abs(p.y) * 0.6) + p.y * -0.25, 0.0, 1.0);
  }
  if (uPattern == 18) {
    float n = floor(k) + 2.0;
    float a = atan(q.y, q.x);
    float seg = TAU / n;
    a = abs(mod(a, seg) - seg * 0.5);
    vec2 kq = vec2(cos(a), sin(a)) * length(q);
    return fbm(kq * 1.4 + so + dr(0.3));
  }
  if (uPattern == 19) {
    float g = floor(q.x * 2.0) + floor(q.y * 2.0);
    float c = mod(g, 2.0);
    return mix(c, fbm(q + so + dr(0.3)), 0.35);
  }
  if (uPattern == 21) return space(q, t, so);
  if (uPattern == 22) return galaxy(q, t, so, k);
  if (uPattern == 23) return horizon(q, t, so);
  return 0.0;
}

// A dropped image in pattern space. Alpha 0 means "outside the image": the
// letterbox of a contained fit, or a transparent pixel of the source.
vec4 sampleImage(vec2 q) {
  if (uHasImg == 0) {
    // No image yet: a soft diagonal ramp, so the tile and stage aren't blank.
    return vec4(vec3(clamp(0.5 + (q.x - q.y) * 0.3, 0.0, 1.0)), 1.0);
  }
  float side = min(uRes.x, uRes.y);
  vec2 frameExt = uRes / side;
  float ia = uImgSize.x / uImgSize.y;
  float ca = frameExt.x / frameExt.y;
  // Cover matches the side that leaves no gap; contain the side that leaves no overflow.
  bool matchHeight = (uFit == 0) == (ia > ca);
  vec2 ext = matchHeight ? vec2(frameExt.y * ia, frameExt.y) : vec2(frameExt.x, frameExt.x / ia);
  vec2 uv = vec2(0.5 + q.x / (2.0 * ext.x), 0.5 - q.y / (2.0 * ext.y));
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
  // One cell covers this many source texels; sampling the matching mip level
  // averages them, instead of picking one texel and aliasing.
  float texels = uImgSize.x * uScale / (uCells * ext.x);
  vec4 c = textureLod(uImg, uv, log2(max(texels, 1.0)));
  return c.a < 0.5 ? vec4(0.0) : vec4(c.rgb / c.a, 1.0);
}

// The logo at frame point p, cell-snapped like everything else: x is its
// coverage, y its outline grown by the halo width (for the ring), z its own
// brightness.
float markAlpha(vec2 uv, float lod) {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return textureLod(uMark, uv, lod).a;
}

vec3 sampleMark(vec2 p) {
  float ar = uMarkSize.x / uMarkSize.y;
  vec2 half_ = ar >= 1.0 ? vec2(uMarkScale, uMarkScale / ar) : vec2(uMarkScale * ar, uMarkScale);
  vec2 uv = vec2(0.5 + (p.x - uMarkAt.x) / (2.0 * half_.x), 0.5 - (p.y - uMarkAt.y) / (2.0 * half_.y));
  float lod = log2(max(uMarkSize.x / (uCells * half_.x), 1.0));
  float a = markAlpha(uv, lod);
  // Grow the outline: the most coverage in a ring of taps around this point,
  // in frame units so the halo is round whatever the logo's shape.
  float grown = a;
  if (uMarkHalo > 0.0) {
    float r = uMarkHalo * 0.12 * uMarkScale;
    for (int i = 0; i < 16; i++) {
      float t = float(i) * 0.3927;
      vec2 d = vec2(cos(t), sin(t)) * r * (i % 2 == 0 ? 1.0 : 0.55);
      grown = max(grown, markAlpha(uv + vec2(d.x / (2.0 * half_.x), -d.y / (2.0 * half_.y)), lod));
    }
  }
  vec4 c = a > 0.0 ? textureLod(uMark, uv, lod) : vec4(0.0);
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  return vec3(a, grown, dot(rgb, vec3(0.2126, 0.7152, 0.0722)));
}

float bayer2(vec2 a) {
  a = floor(a);
  return fract(a.x / 2.0 + a.y * a.y * 0.75);
}
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
float bayer16(vec2 a) { return bayer8(0.5 * a) * 0.25 + bayer2(a); }

// Threshold in [0, 1) for a cell, by dither mode.
float threshold(vec2 cell) {
  if (uDitherMode == 1) return bayer2(cell);
  if (uDitherMode == 2) return bayer4(cell);
  if (uDitherMode == 3) return bayer8(cell);
  if (uDitherMode == 4) return bayer16(cell);
  if (uDitherMode == 5) return fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
  if (uDitherMode == 6) return fract(sin(dot(cell + uSeed, vec2(12.9898, 78.233))) * 43758.5453);
  if (uDitherMode == 7) {
    vec2 f = fract(cell / 4.0) - 0.375;
    return clamp(length(f) * 1.6, 0.0, 1.0);
  }
  if (uDitherMode == 8) return fract((cell.x + cell.y) / 4.0);
  if (uDitherMode == 9) return max(fract((cell.x + cell.y) / 6.0), fract((cell.x - cell.y) / 6.0));
  return 0.5;
}

// The dither threshold as it moves. Offsets advance in whole multiples of 48
// cells per loop (48 divides by every matrix period: 2, 4, 6, 8, 16), and
// shimmer adds whole turns, so the last frame still meets the first.
float ditherAt(vec2 cell) {
  float loopPos = fract(uTime / TAU);
  if (uDMotion == 1) return threshold(cell + floor(loopPos * 48.0 * uDSpeed));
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
    vec2 a = abs(p);
    return step(pow(a.x, 4.0) + pow(a.y, 4.0), 1.0);
  }
  if (uShape == 3) {
    vec2 a = abs(p);
    return step(max(a.x * 0.866 + a.y * 0.5, a.y), 0.92);
  }
  if (uShape == 4) return step(abs(p.x) + abs(p.y), 1.0);
  return 1.0;
}

void main() {
  // Square cells sized off the shorter side. On an axis where they don't fit
  // a whole number of times, the partial cells are split between both edges.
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

  // Pixel styles: square, dot or diamond, with a gap painted in the background colour.
  if (uGap > 0.0 || uCellStyle != 0) {
    vec2 l = abs(local - 0.5) * 2.0;
    float edge = uCellStyle == 1 ? length(l) : (uCellStyle == 2 ? l.x + l.y : max(l.x, l.y));
    if (edge > 1.0 - uGap) {
      outColor = uTransparent == 1 ? vec4(0.0) : vec4(uBg, 1.0);
      return;
    }
  }

  // The pointer bends the pattern, never the grid. Worked in frame space, so
  // the effect sits under the cursor whatever the pattern transform is.
  vec2 dm = p - uMouse;
  float rr = length(dm);
  float fall = exp(-rr * rr / (uIRadius * uIRadius)) * uMouseOn;
  float k = fall * uIStrength;
  vec2 away = dm / max(rr, 1e-4);
  vec2 pp = p;
  if (uInteract == 1) pp = uMouse + dm * (1.0 - 0.6 * clamp(k, 0.0, 1.5));
  else if (uInteract == 2) pp = p - away * k * uIRadius * 0.5;
  else if (uInteract == 3) pp = uMouse + rot(k * 2.5) * dm;
  else if (uInteract == 5) pp = p + away * sin(rr * 22.0 - uTime * 4.0) * 0.035 * k;

  if (uMirror == 1 || uMirror == 3) pp.x = abs(pp.x);
  if (uMirror == 2 || uMirror == 3) pp.y = abs(pp.y);
  pp = (pp - uCenter) * vec2(exp(-uStretch), exp(uStretch));

  vec2 q = rot(uRot) * pp * uScale;
  q = rot(uTwist * length(q)) * q;
  if (uWarp > 0.0 && uPattern != 4 && uPattern != 14) {
    vec2 so = vec2(hash1(3.0), hash1(4.0)) * 40.0;
    q += uWarp * (vec2(noise(q * 1.3 + so + dr(0.5)), noise(q * 1.3 + so + 7.7 - dr(0.5))) - 0.5) * 2.0;
  }

  // Patterns are a single value; an image keeps its colour alongside one.
  vec3 rgb;
  if (uPattern == 20) {
    vec4 img = sampleImage(q);
    if (img.a < 0.5) {
      outColor = uTransparent == 1 ? vec4(0.0) : vec4(uBg, 1.0);
      return;
    }
    rgb = img.rgb;
  } else {
    rgb = vec3(pattern(q, pp));
  }
  rgb = (rgb - 0.5) * uContrast + 0.5 + uBias;
  rgb = pow(clamp(rgb, 0.0, 1.0), vec3(uGamma));
  rgb *= 1.0 - uVignette * smoothstep(0.35, 1.45, length(p));
  if (uInteract == 4) rgb = rgb * (1.0 - 0.55 * uIStrength * uMouseOn) + fall * uIStrength * 0.8;
  if (uInvert == 1) rgb = 1.0 - rgb;
  // The logo goes in before the dither, so it breaks into the same cells and palette as the pattern.
  if (uHasMark == 1) {
    vec3 m = sampleMark(p);
    float tone = uMarkOwn == 1 ? mix(1.0 - uMarkTone, uMarkTone, m.z) : uMarkTone;
    rgb = mix(rgb, vec3(1.0 - uMarkTone), smoothstep(0.2, 0.5, m.y) * (1.0 - m.x));
    rgb = mix(rgb, vec3(tone), m.x * uMarkMix);
  }
  rgb += (hash2(cell + 17.0).x - 0.5) * uGrain;

  float n = float(uCount);
  float t = ditherAt(cell) - 0.5;
  float idx;
  if (uPattern == 20 && uColorMap == 0) {
    // Nearest palette colour after nudging by the dither threshold, so areas
    // between two palette colours break into a pattern of both.
    vec3 c = rgb + t * uDither * 0.35;
    float best = 1e9;
    idx = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= uCount) break;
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
  idx = mod(idx + uShift, n);
  outColor = vec4(uPal[int(idx)], 1.0);
}
`;

/** Uniform values for a recipe, apart from size, time, pointer and image. The
 * embed snippet ships these precomputed, so it never needs this module. */
export type DesignUniforms = { f: Record<string, number>; i: Record<string, number>; v: Record<string, number[]> };

const idx = <T extends readonly { id: string }[]>(list: T, id: string): number => Math.max(0, list.findIndex((x) => x.id === id));

export function designUniforms(params: Params): DesignUniforms {
  const colors = params.palette.slice(0, 8);
  const pal = new Array<number>(24).fill(0);
  colors.forEach((hex, n) => pal.splice(n * 3, 3, ...hexToRgb(hex)));
  return {
    f: {
      uCells: params.cells,
      uSeed: params.seed % 1000,
      uScale: params.scale,
      uWarp: params.warp,
      uRot: (params.rotation * Math.PI) / 180,
      uTwist: params.twist,
      uDetail: params.detail,
      uContrast: params.contrast,
      uBias: params.bias,
      uGamma: params.gamma,
      uVignette: params.vignette,
      uDither: params.ditherMode === "none" ? 0 : params.ditherAmount,
      uShift: params.shift,
      uStretch: params.stretch,
      uGrain: params.grain,
      uGap: params.cellGap,
      uIRadius: params.interactRadius,
      uIStrength: params.interactStrength,
      uDSpeed: params.ditherSpeed,
      uMarkScale: params.logoSize,
      uMarkTone: params.logoTone,
      uMarkMix: params.logoMix,
      uMarkHalo: params.logoHalo,
    },
    i: {
      uPattern: idx(PATTERNS, params.pattern),
      uDitherMode: idx(DITHERS, params.ditherMode),
      uShape: idx(SHAPES, params.shape),
      uCount: colors.length,
      uInvert: params.invert ? 1 : 0,
      uTransparent: params.transparent ? 1 : 0,
      uFit: idx(FITS, params.fit),
      uColorMap: idx(COLOR_MAPS, params.colorMap),
      uMirror: idx(MIRRORS, params.mirror),
      uCellStyle: idx(CELL_STYLES, params.cellStyle),
      uInteract: idx(INTERACTIONS, params.interact),
      uDMotion: idx(DITHER_MOTIONS, params.ditherMotion),
      uMarkOwn: params.logoColors ? 1 : 0,
    },
    v: { uPal: pal, uBg: hexToRgb(params.background), uCenter: [params.centerX, params.centerY], uMarkAt: [params.logoX, params.logoY] },
  };
}

/** Where the pointer is, in frame units (centre 0, short side ±1, y up), and how present it is (0–1). */
export type Pointer = { x: number; y: number; on: number };

export const NO_POINTER: Pointer = { x: 0, y: 0, on: 0 };

/** Client coordinates over `rect` to frame units. */
export function pointerIn(rect: DOMRect, clientX: number, clientY: number): { x: number; y: number } {
  const half = Math.min(rect.width, rect.height) / 2;
  return { x: (clientX - rect.left - rect.width / 2) / half, y: -(clientY - rect.top - rect.height / 2) / half };
}

/* The dropped image is app-wide, but each renderer is its own WebGL context
   with its own textures. Renderers upload the current source lazily, the
   first time they draw after it changes. */

let source: { bitmap: ImageBitmap; version: number } | null = null;
let sourceVersion = 0;

export function setSourceImage(bitmap: ImageBitmap | null): void {
  sourceVersion++;
  source = bitmap ? { bitmap, version: sourceVersion } : null;
}

// The dropped logo, the same way: one app-wide bitmap, uploaded per renderer.
let logo: ImageBitmap | null = null;
let logoVersion = 0;

export function setLogoImage(bitmap: ImageBitmap | null): void {
  logoVersion++;
  logo = bitmap;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("shader: cannot allocate");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader: ${gl.getShaderInfoLog(shader) ?? "compile failed"}`);
  }
  return shader;
}

/** A WebGL2 context bound to one canvas that can paint any `Params`. */
export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly markTexture: WebGLTexture;
  private uploaded = 0;
  private uploadedMark = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
    if (!gl) throw new Error("WebGL2 is not available in this browser");
    this.gl = gl;

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`shader: ${gl.getProgramInfoLog(program) ?? "link failed"}`);
    }
    gl.useProgram(program);
    this.program = program;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);


    this.texture = blankTexture(gl);
    this.markTexture = blankTexture(gl);
  }

  private syncImage(): void {
    const { gl } = this;
    if (this.uploaded !== sourceVersion) {
      this.uploaded = sourceVersion;
      if (source) upload(gl, this.texture, source.bitmap);
    }
    if (this.uploadedMark !== logoVersion) {
      this.uploadedMark = logoVersion;
      if (logo) upload(gl, this.markTexture, logo);
    }
  }

  /** Give the context back now rather than at GC: browsers cap how many are live. */
  dispose(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private loc(name: string): WebGLUniformLocation | null {
    if (!(name in this.u)) this.u[name] = this.gl.getUniformLocation(this.program, name);
    return this.u[name] ?? null;
  }

  /** Paint `params` at `width`×`height` device pixels, at animation phase `phase` (radians, see `phaseAt`). */
  render(params: Params, width: number, height: number, phase: number, pointer: Pointer = NO_POINTER): void {
    const { gl } = this;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const { f, i, v } = designUniforms(params);
    for (const [name, value] of Object.entries(f)) gl.uniform1f(this.loc(name), value);
    for (const [name, value] of Object.entries(i)) gl.uniform1i(this.loc(name), value);
    for (const [name, value] of Object.entries(v)) {
      if (value.length === 2) gl.uniform2fv(this.loc(name), value);
      else gl.uniform3fv(this.loc(name), value);
    }
    gl.uniform2f(this.loc("uRes"), width, height);
    gl.uniform1f(this.loc("uTime"), stepPhase(phase, params.steps));
    gl.uniform2f(this.loc("uMouse"), pointer.x, pointer.y);
    gl.uniform1f(this.loc("uMouseOn"), pointer.on);

    this.syncImage();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.loc("uImg"), 0);
    gl.uniform1i(this.loc("uHasImg"), source ? 1 : 0);
    gl.uniform2f(this.loc("uImgSize"), source?.bitmap.width ?? 1, source?.bitmap.height ?? 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.markTexture);
    gl.uniform1i(this.loc("uMark"), 1);
    gl.uniform1i(this.loc("uHasMark"), logo && params.logo ? 1 : 0);
    gl.uniform2f(this.loc("uMarkSize"), logo?.width ?? 1, logo?.height ?? 1);
    gl.activeTexture(gl.TEXTURE0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

function blankTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return t;
}

function upload(gl: WebGL2RenderingContext, t: WebGLTexture, bitmap: ImageBitmap): void {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  gl.generateMipmap(gl.TEXTURE_2D);
}

/** Snap `phase` to `steps` positions per loop (none when 0): the stepped, sprite-like look. */
export function stepPhase(phase: number, steps: number): number {
  if (steps <= 0) return phase;
  const turn = Math.PI * 2;
  return (Math.floor((phase / turn) * steps) / steps) * turn;
}

/** The phase for live playback: the static `phase` param, plus running time when animating. */
export function phaseAt(params: Params, seconds: number): number {
  return params.phase + (params.animate && params.drive === "time" ? seconds * params.speed : 0);
}
