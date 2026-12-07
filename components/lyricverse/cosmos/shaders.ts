/** Stars are billboarded in view space with a 4-point starburst and halo ring on active words. */
export const STAR_VERTEX = /* glsl */ `
  attribute vec4 aState;
  attribute vec3 aColor;
  uniform float uScale;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vIntensity;
  varying float vHalo;

  void main() {
    vUv = uv;
    vColor = aColor;
    vHalo = aState.z;
    vIntensity = aState.y + aState.z * 0.95;
    float size = uScale * (0.28 + aState.y * 0.42 + aState.z * 1.45);
    vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    center.xy += position.xy * size * 2.0;
    gl_Position = projectionMatrix * center;
  }
`


export const STAR_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vIntensity;
  varying float vHalo;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float d = length(p);
    if (d > 1.0) discard;

    float core = exp(-d * d * 48.0);
    float glow = exp(-d * 4.2) * 0.42;

    float rayX = exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 2.8);
    float rayY = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 2.8);
    float starburst = (rayX + rayY) * vHalo * 0.95;

    float ring = exp(-pow((d - 0.42) * 16.0, 2.0)) * vHalo * 0.85;

    float alpha = (core + glow) * vIntensity + starburst + ring;
    if (alpha < 0.004) discard;

    float whiteMix = clamp(core * 0.78 + starburst * 0.85 + ring * 0.55, 0.0, 1.0);
    vec3 color = mix(vColor, vec3(1.0), whiteMix);
    gl_FragColor = vec4(color, min(alpha, 1.0));
  }
`

/** Distant multi-layer twinkling background stars with independent subtle drift. */
export const STARFIELD_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aTint;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uMotion;
  varying float vTwinkle;
  varying vec3 vTint;

  void main() {
    vTint = aTint;
    vec3 pos = position;
    pos.x += sin(uTime * 0.04 * aSpeed + aPhase) * 0.65 * uMotion;
    pos.y += cos(uTime * 0.03 * aSpeed + aPhase * 1.3) * 0.45 * uMotion;

    float wave = 0.5 + 0.5 * sin(uTime * (0.9 + aSpeed * 0.7) * uMotion + aPhase);
    vTwinkle = 0.35 + 0.65 * (wave * wave);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPosition.z, 1.0);
    gl_PointSize = clamp((aSize * uPixelRatio * 48.0) / dist, 1.0, 14.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`

export const STARFIELD_FRAGMENT = /* glsl */ `
  varying float vTwinkle;
  varying vec3 vTint;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 10.0);
    float glow = exp(-d * 3.2) * 0.38;
    float alpha = (core + glow) * vTwinkle;
    vec3 color = mix(vTint, vec3(1.0), core * 0.55);
    gl_FragColor = vec4(color, alpha);
  }
`

/** Word labels sit cleanly beneath their star node and brighten during active playback. */
export const LABEL_VERTEX = /* glsl */ `
  attribute vec4 aCell;
  attribute vec2 aSize;
  attribute vec4 aState;
  attribute vec3 aColor;
  uniform float uLabels;
  varying vec2 vAtlasUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHalo;

  void main() {
    vAtlasUv = mix(aCell.xy, aCell.zw, uv);
    vColor = aColor;
    vHalo = aState.z;
    float activeLift = mix(0.72, 1.0, clamp(aState.z, 0.0, 1.0));
    vAlpha = aState.x * uLabels * activeLift;
    vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    center.y -= 0.22 + aState.z * 0.1;
    center.xy += position.xy * aSize * (0.96 + aState.z * 0.2);
    gl_Position = projectionMatrix * center;
  }
`

export const LABEL_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vAtlasUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHalo;

  void main() {
    vec4 glyph = texture2D(uAtlas, vAtlasUv);
    float alpha = glyph.a * vAlpha;
    if (alpha < 0.01) discard;
    vec3 tint = mix(vColor, vec3(1.0), 0.55 + vHalo * 0.4);
    gl_FragColor = vec4(tint, alpha);
  }
`

/**
 * Constellation lines are a pure function of the clock: each edge appears when its
 * newer word starts, carries one light pulse toward that word, then settles to a
 * visible base. Seeking therefore restores the exact line state without bookkeeping.
 */
export const LINE_VERTEX = /* glsl */ `
  attribute float aStart;
  attribute float aAlong;
  uniform float uTime;
  uniform float uOpacity;
  varying float vAlpha;

  void main() {
    float age = uTime - aStart;
    float appear = smoothstep(0.0, 0.25, age);
    float settle = smoothstep(0.0, 8.0, age);
    float base = mix(0.62, 0.32, settle);
    float travel = clamp(age / 0.9, 0.0, 1.0);
    float pulse = exp(-pow((aAlong - travel) * 11.0, 2.0))
      * (1.0 - smoothstep(0.9, 1.6, age))
      * step(0.0, age);
    vAlpha = uOpacity * appear * (base + pulse * 0.95);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const LINE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.003) discard;
    gl_FragColor = vec4(uColor, vAlpha);
  }
`

export const PASS_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const NEBULA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uOpacity;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p *= 2.02;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 p = (vUv - 0.5) * vec2(3.0, 2.0) + uSeed;
    float t = uTime * 0.022;
    float n = fbm(p + vec2(t, -t * 0.6));
    float m = fbm(p * 1.7 - vec2(t * 0.7, 0.0) + n * 1.4);
    vec3 color = mix(uA, uB, smoothstep(0.2, 0.8, m));
    color = mix(color, uC, smoothstep(0.5, 0.9, n) * 0.6);
    float edge = smoothstep(0.25, 0.85, n);
    float vignette = smoothstep(0.5, 0.0, length(vUv - 0.5));
    gl_FragColor = vec4(color, edge * vignette * uOpacity);
  }
`

export const AURORA_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 p = position;
    p.y += sin(p.x * 0.16 + uTime * 0.35 + uPhase) * 2.4 + sin(p.x * 0.047 - uTime * 0.18) * 1.6;
    p.z += sin(p.x * 0.08 + uTime * 0.2) * 1.2;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

export const AURORA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uA;
  uniform vec3 uB;
  varying vec2 vUv;

  void main() {
    float band = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
    float shimmer = 0.6 + 0.4 * sin(vUv.x * 18.0 + uTime * 0.9 + vUv.y * 6.0);
    vec3 color = mix(uA, uB, clamp(vUv.x + 0.15 * sin(uTime * 0.3), 0.0, 1.0));
    gl_FragColor = vec4(color, band * shimmer * uOpacity);
  }
`

/** Slow expanding ambient light waves drifting across the cosmic backdrop. */
export const LIGHT_WAVE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float wave = sin(r * 14.0 - uTime * 1.1) * 0.5 + 0.5;
    float ring = pow(wave, 5.0);
    float mask = smoothstep(1.0, 0.15, r) * smoothstep(0.04, 0.25, r);
    gl_FragColor = vec4(uColor, ring * mask * uOpacity);
  }
`
