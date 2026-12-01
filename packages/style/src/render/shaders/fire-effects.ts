/** Lightweight, hand-painted fire effects rendered after the ink composite to one color target. */
export const effectVertex = /* glsl */ `
precision highp float;
in vec3 position;
in vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
out vec2 vUv;
out float vLin;
void main(){
  vUv = uv;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vLin = -view.z;
  gl_Position = projectionMatrix * view;
}
`;

export const haloFragment = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform float uGlow;
// The effects draw after the ink composite, straight onto the canvas; the scene's linear depth
// still hides them behind anything nearer (小灯 in front of the fire). uBias pulls the effect toward
// the eye so the fire's own logs and stones do not cut it.
in float vLin;
uniform sampler2D tDepth;
uniform vec2 uScreen;
uniform float uNear;
uniform float uDepthRange;
uniform float uBias;
uniform float uSeeThrough;
float sceneCut(){
  float z = uNear + texture(tDepth, gl_FragCoord.xy / uScreen).x * uDepthRange;
  return smoothstep(-0.12, 0.06, z - (vLin - uBias)) * uSeeThrough;
}
layout(location = 0) out vec4 oColor;
void main(){
  vec2 p = (vUv - 0.5) * vec2(2.0, 1.55);
  float r = dot(p, p);
  float haze = exp(-r * 3.2) * (1.0 - smoothstep(0.72, 1.0, r));
  float pool = exp(-r * 7.5) * 0.22;
  vec3 color = mix(vec3(1.0, 0.2, 0.025), vec3(1.0, 0.68, 0.24), exp(-r * 8.0));
  // Squared like the fire light: a faint warmth at dusk, the full pool of light at night.
  float g2 = uGlow * uGlow;
  float a = (haze * (0.03 + 0.22 * g2) + pool * g2) * sceneCut();
  oColor = vec4(color, a);
}
`;

export const flameFragment = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform float uGlow;
// The effects draw after the ink composite, straight onto the canvas; the scene's linear depth
// still hides them behind anything nearer (小灯 in front of the fire). uBias pulls the effect toward
// the eye so the fire's own logs and stones do not cut it.
in float vLin;
uniform sampler2D tDepth;
uniform vec2 uScreen;
uniform float uNear;
uniform float uDepthRange;
uniform float uBias;
uniform float uSeeThrough;
float sceneCut(){
  float z = uNear + texture(tDepth, gl_FragCoord.xy / uScreen).x * uDepthRange;
  return smoothstep(-0.12, 0.06, z - (vLin - uBias)) * uSeeThrough;
}
layout(location = 0) out vec4 oColor;

float tongue(vec2 p, float x, float width, float height, float bend, float phase){
  float t = p.y / height;
  if (t <= 0.0 || t >= 1.0) return 0.0;
  float sway = sin(uTime * (5.0 + phase) + phase * 2.7 + t * 5.0) * 0.035 * t;
  float center = x + bend * t + sway;
  float profile = sin(3.14159265 * pow(t, 0.78));
  float halfWidth = width * profile * mix(0.62, 1.0, smoothstep(0.0, 0.35, t));
  float edge = abs(p.x - center) - halfWidth;
  return (1.0 - smoothstep(-0.018, 0.022, edge)) * (1.0 - smoothstep(0.84, 1.0, t));
}

void main(){
  vec2 p = vec2((vUv.x - 0.5) * 0.92, vUv.y * 1.08 - 0.015);
  float outer = tongue(p, -0.018, 0.205, 0.93, 0.075, 0.2);
  float left = tongue(p, -0.105, 0.11, 0.72, -0.19, 1.3);
  float right = tongue(p, 0.095, 0.105, 0.66, 0.22, 2.4);
  float inner = tongue(p, 0.006, 0.067, 0.51, -0.035, 3.5);
  float core = tongue(p, -0.012, 0.035, 0.31, 0.025, 4.7);
  float coverage = max(max(outer, left), max(right, inner));
  vec3 color = vec3(1.0, 0.19, 0.025) * outer;
  color = mix(color, vec3(1.0, 0.37, 0.035), left * 0.92);
  color = mix(color, vec3(1.0, 0.5, 0.065), right * 0.94);
  color = mix(color, vec3(1.0, 0.79, 0.24), inner * 0.98);
  color = mix(color, vec3(1.0, 0.96, 0.69), core * 0.98);
  float halo = exp(-dot(p * vec2(1.1, 0.75), p * vec2(1.1, 0.75)) * 5.2) * (0.035 + uGlow * 0.07);
  float a = max(coverage, halo);
  color += vec3(1.0, 0.28, 0.035) * halo;
  color *= 1.0 + uGlow * 0.28;
  oColor = vec4(min(color / max(a, 0.001), vec3(1.0)), a * sceneCut());
}
`;

export const particlesVertex = /* glsl */ `
precision highp float;
in vec3 position;
in float aSize;
in float aKind;
in float aPhase;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
out float vKind;
out float vPhase;
out float vLin;
void main(){
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = aSize * (265.0 / max(0.25, -view.z));
  vLin = -view.z;
  vKind = aKind;
  vPhase = aPhase;
}
`;

export const particlesFragment = /* glsl */ `
precision highp float;
in float vKind;
in float vPhase;
uniform float uGlow;
uniform float uTime;
// The effects draw after the ink composite, straight onto the canvas; the scene's linear depth
// still hides them behind anything nearer (小灯 in front of the fire). uBias pulls the effect toward
// the eye so the fire's own logs and stones do not cut it.
in float vLin;
uniform sampler2D tDepth;
uniform vec2 uScreen;
uniform float uNear;
uniform float uDepthRange;
uniform float uBias;
uniform float uSeeThrough;
float sceneCut(){
  float z = uNear + texture(tDepth, gl_FragCoord.xy / uScreen).x * uDepthRange;
  return smoothstep(-0.12, 0.06, z - (vLin - uBias)) * uSeeThrough;
}
layout(location = 0) out vec4 oColor;
void main(){
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float r = dot(p, p);
  float soft = exp(-r * (vKind > 0.5 && vKind < 1.5 ? 2.0 : 5.2)) * (1.0 - smoothstep(0.82, 1.0, r));
  vec3 color;
  float alpha;
  if (vKind < 0.5) {
    float pulse = 0.62 + 0.38 * sin(uTime * 2.4 + vPhase * 6.28318);
    color = mix(vec3(1.0, 0.55, 0.18), vec3(1.0, 0.88, 0.48), pulse);
    alpha = soft * uGlow * (0.48 + 0.42 * pulse);
  } else if (vKind < 1.5) {
    color = vec3(0.42, 0.38, 0.34);
    alpha = soft * (0.055 + 0.075 * uGlow) * (1.0 - vPhase * 0.42);
  } else {
    color = vec3(1.0, 0.35 + 0.34 * vPhase, 0.055);
    alpha = soft * uGlow * 0.72;
  }
  oColor = vec4(color, alpha * sceneCut());
}
`;
