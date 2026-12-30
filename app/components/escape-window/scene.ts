// The basement window on the landing page, drawn by the graphics card (WebGL2 fragment shader).
// Everything is measured in inches, like the plans: the wall is z = 0, the room is z < 0 and daylight is z > 0.
// Sunlight is traced through the real opening, so a wider window lets in more of it.

export const VERTEX = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0, 1); }`;

/** The opening's fixed right side and top, in inches. Same numbers as in the shader. */
export const RIGHT_JAMB = 24;
export const HEAD = 72;

export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 r;        // canvas size in pixels
uniform float W;       // clear width of the window, inches
uniform float SILL;    // height of its sill above the floor, inches
uniform vec4 view;     // wall point at the canvas centre (x, y), inches of wall per canvas height, eye x
uniform float quality; // samples per pixel side

const float HEAD = 72.0, RIGHT = 24.0; // inches above the floor; the right jamb stays put
const float DEPTH = 10.0, FRAME_Z = 5.4, FRAME = 1.15, EYE_Y = 57.0, EYE_Z = 46.0;
const float WELL_Z = 46.0, GRADE = 66.5;
const vec3 L = vec3(0.4657, 0.6334, 0.6184); // towards the sun
const vec3 SUN = vec3(1.0, 0.80, 0.53) * 7.5;
const vec3 SKY = vec3(0.62, 0.74, 0.86);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }

float inside(vec2 q, float left, float right, float low, float high, float soft) {
  return smoothstep(-soft, soft, q.x - left) * smoothstep(-soft, soft, right - q.x) *
         smoothstep(-soft, soft, q.y - low) * smoothstep(-soft, soft, high - q.y);
}

// How much of the sun a point can see through the opening.
float sunAt(vec3 q) {
  float left = RIGHT - W, v = 1.0;
  if (q.z < 0.0) { float s = -q.z / L.z; v *= inside(q.xy + L.xy * s, left, RIGHT, SILL, HEAD, 0.03 + s * 0.010); }
  if (q.z < FRAME_Z) { float s = (FRAME_Z - q.z) / L.z; v *= inside(q.xy + L.xy * s, left + FRAME, RIGHT - FRAME, SILL + FRAME, HEAD - FRAME, 0.03 + s * 0.010); }
  float s = (DEPTH - q.z) / L.z;
  return v * inside(q.xy + L.xy * s, left, RIGHT, SILL, HEAD, 0.03 + s * 0.010);
}

// Cast concrete. Returns albedo; bump is its height, for grazing light.
float concrete(vec2 q, out float bump) {
  const float LIFT = 14.5;                          // height of one pour, inches
  float row = floor(q.y / LIFT), y = fract(q.y / LIFT) * LIFT;
  float cloud = fbm(q * 0.045 + row * 3.7);
  float mottle = fbm(q * vec2(0.16, 0.22) + 11.0);
  float sand = fbm(q * 2.6);
  float grit = noise(q * 15.0) * 0.6 + noise(q * 31.0) * 0.4;
  float run = fbm(vec2(q.x * 0.42 + row * 5.0, q.y * 0.030));      // water marks, top to bottom
  float seam = smoothstep(0.16, 0.02, abs(y - 0.18 + 0.10 * (noise(vec2(q.x * 0.6, row)) - 0.5)));
  float lip = smoothstep(0.9, 0.2, y) * (1.0 - seam);
  float pore = 0.0;
  for (int k = 0; k < 2; k++) {
    float f = 0.9 + float(k) * 1.7; vec2 cell = floor(q * f), at = fract(q * f) - 0.5;
    at -= (vec2(hash(cell + 3.0), hash(cell + 9.0)) - 0.5) * 0.7;
    float size = 0.05 + 0.13 * pow(hash(cell + 2.0), 3.0);
    pore = max(pore, smoothstep(size, size * 0.55, length(at * vec2(1.0, 1.25))) * step(0.80, hash(cell + 5.0 + float(k))));
  }
  bump = 0.5 + 0.34 * (sand - 0.5) + 0.34 * (grit - 0.5) + 0.34 * (mottle - 0.5) + 0.16 * lip - 0.55 * seam - 0.7 * pore;
  float a = 0.205 + 0.15 * (cloud - 0.5) + 0.055 * (mottle - 0.5) + 0.045 * (sand - 0.5) + 0.060 * (grit - 0.5);
  a *= 1.0 - 0.30 * smoothstep(0.48, 0.72, run) * smoothstep(LIFT, 0.0, y) - 0.04 * hash(vec2(row, 1.0));
  return a * (1.0 - 0.50 * seam) * (1.0 - 0.62 * pore);
}

vec3 outside(vec3 eye, vec3 rd) {
  vec3 q = eye + rd * ((WELL_Z - eye.z) / rd.z);
  // Sky: bright, a little warmer towards the sun, with thin high cloud.
  vec3 sky = mix(vec3(0.80, 0.90, 0.96), vec3(0.24, 0.46, 0.74), smoothstep(0.02, 0.34, rd.y)) * 1.25;
  sky = mix(sky, vec3(1.75, 1.66, 1.52), 0.85 * smoothstep(0.42, 0.74, fbm(rd.xy * vec2(4.2, 11.0) + vec2(2.0, 5.0))));
  sky += vec3(1.0, 0.74, 0.42) * pow(max(dot(rd, L), 0.0), 6.0) * 1.9;
  vec3 c = sky;
  // Grass along the edge of the well, lit from behind.
  for (int layer = 0; layer < 3; layer++) {
    float f = float(layer), density = 2.1 + f * 0.8;
    float lean = (noise(vec2(q.x * 0.22, f * 5.0)) - 0.5) * 1.6;
    float x = q.x * density + (q.y - GRADE) * lean * 0.5 + f * 13.0;
    float id = floor(x), across = abs(fract(x) - 0.5);
    float tall = (1.2 + 3.4 * hash(vec2(id, f + 1.0))) * (0.55 + 0.9 * noise(vec2(q.x * 0.13, f)));
    float h = (q.y - GRADE) / tall;
    float blade = smoothstep(0.06, 0.0, across - 0.42 * (1.0 - h)) * step(h, 1.0);
    vec3 green = mix(vec3(0.022, 0.034, 0.008), vec3(0.62, 0.70, 0.12), pow(clamp(h, 0.0, 1.0), 1.3) * (0.18 + 0.82 * hash(vec2(id, 4.0 + f)))) * (0.6 + f * 0.3);
    c = mix(c, green, blade);
  }
  // The far side of the well: ribbed steel in the shade.
  float rib = fract(q.y * 0.46), tilt = rib < 0.62 ? mix(1.0, -0.25, rib / 0.62) : mix(-1.0, 1.0, smoothstep(0.62, 1.0, rib));
  float above = smoothstep(33.0, GRADE + 3.0, q.y);  // less sky reaches the bottom
  float shine = pow(clamp(tilt * 0.5 + 0.5, 0.0, 1.0), 1.5);
  float zinc = 0.75 + 0.5 * noise(q.xy * vec2(1.3, 2.0)) * noise(q.xy * vec2(5.0, 7.0) + 3.0) + 0.16 * noise(vec2(q.x * 16.0, q.y * 0.7));
  vec3 steel = vec3(0.185, 0.215, 0.235) * (0.05 + 1.05 * shine) * zinc * (0.18 + 0.92 * above);
  steel += vec3(0.60, 0.66, 0.70) * smoothstep(0.86, 1.0, tilt) * 0.16 * above;
  float streak = fbm(vec2(q.x * 0.55, q.y * 0.06) + 20.0), bite = fbm(q.xy * vec2(3.0, 1.6));
  float rust = smoothstep(0.02, 0.10, streak - 0.56 + (bite - 0.5) * 0.30 - 0.03 * tilt);
  steel = mix(steel, mix(vec3(0.085, 0.032, 0.014), vec3(0.215, 0.098, 0.040), bite) * (0.10 + 0.95 * shine) * (0.25 + 0.95 * above), rust * 0.9);
  steel *= 1.0 - 0.8 * smoothstep(2.4, 0.0, GRADE - q.y) * smoothstep(0.30, 0.75, noise(vec2(q.x * 0.6, 2.0)));
  float soil = GRADE - 0.4 + 0.7 * noise(vec2(q.x * 0.9, 1.0));
  c = mix(c, steel, smoothstep(0.12, -0.12, q.y - soil));
  c = mix(c, vec3(0.045, 0.035, 0.02), smoothstep(0.1, -0.1, q.y - soil) * smoothstep(-1.5, -0.9, q.y - soil));
  return c;
}

vec3 scene(vec2 p) {
  vec3 eye = vec3(view.w, EYE_Y, -EYE_Z);
  vec3 onWall = vec3(view.xy + p * view.z, 0.0);
  vec3 rd = normalize(onWall - eye);
  float left = RIGHT - W, open = W * (HEAD - SILL) / 440.0;
  open /= 1.0 + 1.15 * max(open - 0.8, 0.0); // the eye adapts, which also keeps the words on the wall readable
  vec3 c;

  vec2 q = onWall.xy;
  vec2 mid = vec2((left + RIGHT) * 0.5, (SILL + HEAD) * 0.5), halfSize = vec2(W * 0.5, (HEAD - SILL) * 0.5);
  vec2 d = abs(q - mid) - halfSize;
  float toHole = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float bump;

  if (toHole > 0.0) {
    // The wall. Its light is sunlight bounced off the floor, so it grows with the opening.
    float albedo = concrete(q, bump);
    vec3 patchAt = vec3(mid.x - 48.0, 0.0, -56.0);
    vec3 v = patchAt - vec3(q, 0.0); float dd = dot(v, v);
    float bounce = open * 1.75e5 * max(q.y, 3.0) / (dd * dd);
    float graze = 1.0 + (bump - 0.5) * 1.1;
    c = albedo * (vec3(0.050, 0.056, 0.066) + vec3(1.0, 0.75, 0.50) * bounce) * graze;
    // Two form-tie holes.
    for (int k = 0; k < 2; k++) {
      vec2 at = q - vec2(k == 0 ? 11.0 : 31.0, 38.6); float rr = length(at);
      float hole = smoothstep(0.62, 0.56, rr);
      c = mix(c, c * (0.10 + 0.55 * smoothstep(0.1, -0.6, at.y)), hole);
      c *= 1.0 - 0.35 * smoothstep(1.0, 0.62, rr) * (1.0 - hole);
      c += smoothstep(0.10, 0.0, abs(rr - 0.64)) * max(-at.y / rr, 0.0) * albedo * bounce * 0.9;
    }
    // The cast edge of the opening is slightly rounded and catches light.
    float chip = pow(fbm(q * 1.9), 3.0) * 0.32;      // worn here and there
    float edge = smoothstep(0.095 + chip, 0.045 + chip, toHole);
    float side = q.x < left ? 0.50 : q.y < SILL ? 0.70 : 0.10;
    c += edge * side * vec3(0.52, 0.42, 0.30) * (0.35 + bump * 0.9) * (0.45 + 0.55 * step(q.y, HEAD));
    // A hairline crack runs down from the corner, where real walls crack.
    vec2 k = q - vec2(left, SILL); float along = -k.y;
    float path = -along * 0.62 + (fbm(vec2(along * 0.55, 2.0)) - 0.5) * 3.4 * smoothstep(0.0, 3.0, along) + (noise(vec2(along * 5.0, 8.0)) - 0.5) * 0.16;
    float crack = smoothstep(0.075, 0.015, abs(k.x - path) - 0.035 * smoothstep(13.0, 0.0, along)) * step(0.0, along) * smoothstep(13.5, 7.0, along);
    c *= 1.0 - 0.72 * crack;
    // Damp stain below the sill.
    float drip = smoothstep(0.5, 0.75, fbm(vec2(q.x * 0.55, q.y * 0.035))) * smoothstep(SILL - 22.0, SILL, q.y) * step(q.y, SILL) * smoothstep(halfSize.x + 1.0, halfSize.x - 1.0, abs(q.x - mid.x));
    c *= 1.0 - 0.42 * drip;
  } else {
    // Through the opening: whichever face of the thick wall comes first, or the world outside.
    float tx = rd.x > 0.0 ? (RIGHT - eye.x) / rd.x : (left - eye.x) / rd.x;
    float ty = rd.y > 0.0 ? (HEAD - eye.y) / rd.y : (SILL - eye.y) / rd.y;
    float t = min(tx, ty);
    vec3 h = eye + rd * t;
    float tf = (FRAME_Z - eye.z) / rd.z; vec3 f = eye + rd * tf;
    vec2 fd = abs(f.xy - mid) - (halfSize - FRAME);
    bool onFrame = tf < t && max(fd.x, fd.y) > 0.0;

    if (h.z < DEPTH && !(onFrame && tf < t)) {
      vec3 n = tx < ty ? vec3(rd.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0) : vec3(0.0, rd.y > 0.0 ? -1.0 : 1.0, 0.0);
      vec2 uv = tx < ty ? vec2(h.z * 1.0 + 70.0, h.y) : vec2(h.x, h.z + 200.0);
      float albedo = concrete(uv, bump) * 1.25 + 0.05;
      float sun = sunAt(h) * max(dot(n, L), 0.0);
      float sky = 0.10 + 0.55 * smoothstep(-2.0, DEPTH, h.z);
      // Light bouncing between the sunny sill and the jambs.
      float glow = 0.30 * exp(-abs(h.y - SILL) * 0.16);
      c = albedo * (SUN * sun * (0.86 + bump * 0.35) + SKY * sky + vec3(1.0, 0.72, 0.42) * glow);
      float corner = min(abs(tx - ty) * 0.9, 1.0);
      c *= 0.62 + 0.38 * smoothstep(0.0, 1.0, corner);
    } else if (onFrame) {
      float e = max(fd.x, fd.y);                       // 0 at the glass, FRAME at the wall
      vec2 dir = fd.x > fd.y ? vec2(sign(f.x - mid.x), 0.0) : vec2(0.0, sign(f.y - mid.y));
      float round = (e / FRAME) * 2.0 - 1.0;           // a softly rounded steel bar
      vec3 n = normalize(vec3(dir * round * 0.95, -1.0));
      float metal = 0.86 + 0.28 * fbm(f.xy * vec2(1.0, 5.0));
      vec3 base = vec3(0.070, 0.066, 0.060) * metal;
      vec3 back = normalize(vec3(-dir * 1.0, 0.7));
      c = base * (0.35 + SKY * 1.1 * max(dot(n, back) + 0.35, 0.0));
      c += vec3(0.9, 0.86, 0.78) * pow(max(1.0 - abs(e - 0.13) / 0.16, 0.0), 2.0) * 0.34; // daylight along the inner edge
      c *= mix(1.0, 0.55, smoothstep(FRAME * 0.8, FRAME, e));
    } else {
      c = outside(eye, rd);
      // Old glass: a thin veil, streaks, and dirt gathered along the edges.
      float e = -max(fd.x, fd.y);
      float dirt = 0.05 * fbm(f.xy * vec2(1.1, 0.30)) + 0.20 * exp(-e * 1.5) * fbm(f.xy * 1.7);
      c = mix(c, vec3(0.85, 0.74, 0.58), dirt);
    }

    // The brass pulls on the two sides that move, each with its shadow on the steel behind.
    for (int k = 0; k < 2; k++) {
    vec2 grip = k == 0 ? vec2(left + FRAME * 0.55, 58.2) : vec2(mid.x, SILL + FRAME * 0.55);
    vec2 reach = k == 0 ? vec2(0.0, 2.6) : vec2(2.6, 0.0);
    vec2 sh = f.xy - grip - vec2(-0.32, -0.55); sh -= clamp(sh, -reach, reach);
    if (onFrame) c *= 1.0 - 0.6 * smoothstep(0.62, 0.22, length(sh));
    float tb = (FRAME_Z - 1.2 - eye.z) / rd.z; vec3 b = eye + rd * tb;
    vec2 bp = b.xy - grip; bp -= clamp(bp, -reach, reach);
    const float R = 0.40; float br = length(bp);
    if (br < R && tb < min(tx, ty)) {
      vec3 n = normalize(vec3(bp / R, -sqrt(max(1.0 - br * br / (R * R), 0.0)) - 0.02));
      vec3 brass = vec3(0.93, 0.60, 0.22) * (0.88 + 0.24 * noise(k == 0 ? vec2(b.x * 46.0, b.y * 2.5) : vec2(b.x * 2.5, b.y * 46.0)));
      vec3 m = reflect(rd, n);
      float window = smoothstep(0.05, 0.75, dot(m, normalize(vec3(0.75, 0.25, 0.55))));
      float room = 0.15 + 0.15 * smoothstep(-0.55, 0.65, n.x) + 0.05 * smoothstep(64.0, 54.0, b.y);
      c = brass * (room + 1.35 * window * window) + SUN * brass * 0.20 * pow(max(dot(n, L), 0.0), 0.8) * sunAt(b);
      c += vec3(1.0, 0.84, 0.55) * pow(max(dot(m, normalize(vec3(0.62, 0.45, 0.30))), 0.0), 40.0) * 1.5;
      c *= 0.55 + 0.45 * smoothstep(R, R * 0.86, br);
    }
    }
  }
  return c;
}

// Sunlight hanging in the dusty air between the eye and the wall.
vec3 shaft(vec2 p, float dither) {
  vec3 eye = vec3(view.w, EYE_Y, -EYE_Z);
  vec3 onWall = vec3(view.xy + p * view.z, 0.0);
  float sum = 0.0; const int N = 28;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + dither) / float(N);
    vec3 q = mix(eye, onWall, t);
    float s = -q.z / L.z;
    sum += sunAt(q) * exp(-s * 0.017) * (0.75 + 0.5 * noise(q.xy * 0.10 + q.z * 0.06));
  }
  return vec3(1.0, 0.78, 0.50) * sum / float(N);
}

void main() {
  vec3 c = vec3(0.0); int n = int(quality);
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
    c += scene((gl_FragCoord.xy + (vec2(i, j) + 0.5) / float(n) - 0.5 - 0.5 * r) / r.y);
  c /= float(n * n);
  vec2 p = (gl_FragCoord.xy - 0.5 * r) / r.y;
  c += shaft(p, hash(gl_FragCoord.xy)) * 0.44 / (1.0 + 1.1 * max(W * (HEAD - SILL) / 440.0 - 0.8, 0.0));

  // Bright daylight spreads a little in the eye.
  vec2 q = view.xy + p * view.z; float left = RIGHT - W;
  vec2 d = max(abs(q - vec2(left + RIGHT, SILL + HEAD) * 0.5) - vec2(W, HEAD - SILL) * 0.5 + 2.0, 0.0);
  c += vec3(1.0, 0.86, 0.66) * 0.040 * exp(-length(d) * 0.16);

  c = max(c, 0.0);
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14); // filmic
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  c += (hash(gl_FragCoord.xy + 0.5) - 0.5) * 0.018;
  o = vec4(c, 1.0);
}`;
