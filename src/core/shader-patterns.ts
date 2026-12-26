export const SHADER_PATTERNS = `
float angleOf(vec2 v) { return v == vec2(0.0) ? 0.0 : atan(v.y, v.x); }

float powPos(float x, float e) { return x > 0.0 ? pow(x, e) : 0.0; }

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
  int oct = int(clamp(uDetail, 1.0, 8.0));
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    v += a * noise(p);
    norm += a;
    p = m * p;
    a *= 0.5;
  }
  return v / norm;
}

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

float star(vec2 q, float density, float t) {
  vec2 sg = q * uCells / (6.0 * uScale);
  vec2 id = floor(sg);
  vec2 h = hash2(id + 7.0);
  if (h.x < 1.0 - density || floor(fract(sg) * 3.0) != floor(hash2(id + 31.0) * 3.0)) return -1.0;
  return 0.5 + 0.5 * sin(t * floor(12.0 + h.y * 24.0) + h.y * TAU);
}

float folds(vec2 q, float t, vec2 so, float k) {
  vec2 f = rot(0.3 + sin(t) * 0.12) * q;
  float bend = sin(f.y * 0.9 + sin(t)) * 0.35;
  float x = (f.x + bend) * (1.0 + k * 0.18) + f.y * 0.18 + sin(t) * 0.16;
  float facet = fract(x);
  float ridge = 1.0 - abs(facet * 2.0 - 1.0);
  float slope = facet < 0.5 ? -0.9 : 0.9;
  vec3 normal = normalize(vec3(slope, slope * (0.18 + cos(f.y * 0.9 + sin(t)) * 0.315), 1.0));
  float light = max(dot(normal, normalize(vec3(-0.55, 0.65, 1.0))), 0.0);
  float crease = 1.0 - smoothstep(0.0, 0.09, min(facet, 1.0 - facet));
  float sheen = powPos(ridge, 8.0) * 0.16;
  float grain = (fbm(f * 2.0 + so + dr(0.15)) - 0.5) * 0.06;
  return clamp(0.08 + light * 0.68 + ridge * 0.12 + sheen - crease * 0.18 + grain, 0.0, 1.0);
}

float galaxy(vec2 q, float t, vec2 so, float k) {
  float v = 0.03 + 0.05 * smoothstep(0.5, 0.9, fbm(q * 0.7 + so));
  float s = star(q, 0.08, t);
  if (s >= 0.0) v = mix(0.45, 1.0, s);

  vec2 g = rot(0.45) * q;
  g.y /= 0.45;
  float r = length(g);
  float a = angleOf(g);
  float arms = max(2.0, floor(k * 0.5));
  float spiral = powPos(0.5 + 0.5 * cos(arms * (a - t) + log(r + 0.04) * arms * 2.4), 2.5);
  float dust = fbm(rot(-t) * g * 2.2 + so);
  float disc = exp(-r * 1.5);
  float lum = disc * (0.15 + 0.85 * spiral) * (0.45 + 0.8 * dust) + exp(-r * r * 40.0) + exp(-r * 5.0) * 0.3;
  lum *= 1.0 - smoothstep(0.55, 0.75, dust) * 0.6 * disc;
  return clamp(max(v, lum), 0.0, 1.0);
}

float horizon(vec2 q, float t, vec2 so) {
  float v = 0.03 + 0.08 * (1.0 - smoothstep(-0.7, 0.3, q.y));
  v += smoothstep(0.55, 0.85, fbm(q * 0.9 + so + dr(0.2))) * 0.1;

  vec2 c = vec2(0.15, -3.2);
  float R = 2.65;
  vec2 d = (q - c) / R;
  float r = length(d);
  if (r > 1.0) {
    float glow = exp(-(r - 1.0) * R / 0.09);
    v = max(v, 0.85 * glow);
    return clamp(v, 0.0, 1.0);
  }
  vec3 n = vec3(d, sqrt(max(1.0 - r * r, 0.0)));
  vec2 xz = rot(t) * n.xz;
  vec3 sp = vec3(xz.x, n.y, xz.y);
  float tex = 0.5 * (fbm(sp.xy * 3.0 + so) + fbm(sp.zy * 3.0 + so + 3.1));
  float bands = 0.5 + 0.5 * sin(n.y * 40.0 + tex * 7.0);
  vec3 L = normalize(vec3(0.75, 0.55, 0.2));
  float lam = max(dot(n, L), 0.0);
  float rim = powPos(1.0 - n.z, 4.0) * lam;
  return clamp(mix(0.02, 0.8, lam * lam) * (0.55 + 0.45 * bands) + rim * 0.35, 0.0, 1.0);
}

float pattern(vec2 q, vec2 p) {
  float t = uTime;
  vec2 so = vec2(hash1(1.0), hash1(2.0)) * 50.0;
  float k = max(uDetail, 1.0);

  if (uPattern == 0) return q.x * 0.3 + 0.5;
  if (uPattern == 1) return length(q) * 0.55;
  if (uPattern == 2) return fract(angleOf(q) / TAU * floor(k * 0.5 + 1.0) + t / TAU);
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
    return fract(angleOf(q) / TAU * arms + length(q) * 0.8 - t / TAU);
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
    float spec = powPos(dot(reflect(-l, n), vec3(0.0, 0.0, 1.0)), 24.0);
    float tex = fbm(q * 0.8 + so) * uWarp * 0.6;
    return clamp(0.08 + diff * 0.75 + spec * 0.4 + tex, 0.0, 1.0);
  }
  if (uPattern == 15) return fract(abs(q.x) * 0.5 + abs(q.y) * 0.5 - t / TAU);
  if (uPattern == 16) {
    float v = 0.0;
    float a = 0.5;
    vec2 g = q + so;
    int oct = int(clamp(uDetail, 1.0, 8.0));
    for (int i = 0; i < 8; i++) {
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
    float y = p.y * min(uRes.x, uRes.y) / uRes.y;
    float amp = max(1.0 - abs(y) * 0.6, 0.0);
    return clamp(0.5 + 0.5 * sin(q.x * 1.5 + band * 6.0) * amp + y * -0.25, 0.0, 1.0);
  }
  if (uPattern == 18) {
    float n = floor(k) + 2.0;
    float a = angleOf(q);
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
  if (uPattern == 21) return folds(q, t, so, k);
  if (uPattern == 22) return galaxy(q, t, so, k);
  if (uPattern == 23) return horizon(q, t, so);
  return 0.0;
}
`;
