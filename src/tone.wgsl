// The last pass: the scene's linear light to the screen, through the exposure sky.wgsl set and an ACES curve, with a
// light FXAA (the far land is traced per pixel, without multisampling) and a faint dither against banding.

struct Light {
  sun: vec4f,
  sky: vec4f,       // w: the exposure
  clearSun: vec4f,
  fog: vec4f,
  wb: vec4f,        // the white balance the tone pass applies
};

@group(0) @binding(0) var hdrTex: texture_2d<f32>;
@group(0) @binding(1) var hdrSamp: sampler;
@group(0) @binding(2) var<storage, read> LT: Light;

struct FullOut {
  @builtin(position) pos: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vsFull(@builtin(vertex_index) vi: u32) -> FullOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: FullOut;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.ndc = p[vi];
  return o;
}

fn aces(x: vec3f) -> vec3f {
  let a = x * (2.51 * x + 0.03);
  let b = x * (2.43 * x + 0.59) + 0.14;
  return clamp(a / b, vec3f(0.0), vec3f(1.0));
}

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

fn toneAt(uv: vec2f) -> vec3f {
  let c = textureSampleLevel(hdrTex, hdrSamp, uv, 0.0).rgb * LT.sky.w * LT.wb.rgb;
  return pow(aces(c), vec3f(1.0 / 2.2));
}

@fragment
fn fsTone(i: FullOut) -> @location(0) vec4f {
  let uv = i.ndc * vec2f(0.5, -0.5) + 0.5;
  let ts = 1.0 / vec2f(textureDimensions(hdrTex));
  let cM = toneAt(uv);
  let lN = lum(toneAt(uv + vec2f(0.0, -ts.y)));
  let lS = lum(toneAt(uv + vec2f(0.0, ts.y)));
  let lE = lum(toneAt(uv + vec2f(ts.x, 0.0)));
  let lW = lum(toneAt(uv + vec2f(-ts.x, 0.0)));
  let lM = lum(cM);
  let lo = min(lM, min(min(lN, lS), min(lE, lW)));
  let hi = max(lM, max(max(lN, lS), max(lE, lW)));
  var c = cM;
  if (hi - lo > max(0.05, hi * 0.15)) {
    // blur along the edge, not across it
    let grad = vec2f(lE - lW, lS - lN);
    let along = normalize(vec2f(-grad.y, grad.x) + vec2f(1e-6, 0.0)) * ts;
    let a = toneAt(uv + along * 0.75);
    let b = toneAt(uv - along * 0.75);
    c = mix(cM, 0.5 * (a + b), 0.55);
  }
  // a lens's gentle fall-off towards the corners, and a little grain
  let v = uv - 0.5;
  c *= 1.0 - 0.28 * smoothstep(0.25, 0.85, length(v * vec2f(1.0, 0.8)));
  let n = fract(sin(dot(i.pos.xy, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4f(c + n * (2.2 / 255.0), 1.0);
}
