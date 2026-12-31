import * as THREE from "./vendor/three.module.min.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function wrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

const STORAGE_KEY = "holodocchi_nousagi_presets_v1";
const EXPORT_FILENAME = "nousagi-motion-preset.json";

const IDLE_POOL = [
  "watch", "hop", "cute_pose", "nap", "snore",
  "wander", "stretch", "shake_body", "sniff",
  "play_spin", "hum", "startle"
];

const EXPRESSIONS = [
  "watch", "blink", "pet_lv1", "pet_lv2", "pet_lv3",
  "cute_pose", "nap", "snore", "sniff", "dizzy", "startle", "hum", "sad"
];

const ACTION_ALIASES = {
  sneak: "sneak_hop",
  stroll: "beckon_hop",
  trot: "beckon_hop"
};

const INNER_EAR_PALETTE = {
  gray: 0xdcdce2,
  pink: 0xf7c5d3
};

export const NOUSAGI_MODEL_DEFAULTS = {
  modelScale: 1.0,
  outlineThickness: 0.025,
  bodyScaleX: 1.0,
  bodyScaleY: 1.0,
  earSpread: 0.36,
  earTilt: 0.24,
  earScale: 1.0,
  carrotTilt: 0.24,
  carrotScale: 1.0,
  tailScale: 1.0,
  innerEarColor: "pink",
  gazeDelaySec: 0.30,
  gazeTurnSpeed: 2.00,
  idleSwitchSec: 14.0
};

const DEFAULT_MOTION_BASE = {
  hopHeight: 0.0,
  hopFreq: 1.8,
  burstCount: 3,
  breathAmp: 0.032,
  blinkInterval: 3.4,
  tipToeLift: 0.048,
  nodDepth: 0.28,
  joltStrength: 0.72,
  stretchArch: 0.20,
  trembleAmp: 0.042,
  particleSpeed: 1.0,
  particleSize: 1.0,
  particleRate: 1.0,
  wanderLookAmp: 0.36,
  wanderRadius: 72,
  shakeTwist: 0.42,
  sniffYawAmp: 0.34,
  sniffTwitch: 0.075,
  spinTurns: 1,
  earCentrifugal: 0.32,
  humBeatBounce: 0.065,
  earAltBounce: 0.26,
  startleFreezeSec: 0.14,
  startleLookAmp: 0.46,
  petMeltDepth: 0.34,
  petEarFlop: 0.32,
  dizzyWobble: 0.16,
  dizzyShakeAmp: 0.44,
  moveSpeed: 0.0,
  modelScale: 1.0,
  anticipationSquash: 0.08,
  airStretch: 0.12,
  landingSquash: 0.14,
  landingRecoil: 0.35,
  earSwingAmp: 0.16,
  earLag: 0.14,
  bodyTilt: 0.05,
  pauseSec: 0.0,
  turnSpeed: 1.75,
  shadowBaseScale: 1.0,
  shadowPeakScale: 1.38,
  shadowPeakOpacity: 0.11,
  shadowPeakBlur: 0.72,
  exprHoldSec: 1.2,
  tiltX: 0.0,
  spinSpeed: 0.0,
  earPitch: 0.0,
  earBendL: 0.0,
  earBendR: 0.0,
  tailWag: 0.12,
  expr: "watch"
};

function makePreset(overrides) {
  return { ...DEFAULT_MOTION_BASE, ...overrides };
}

export const NOUSAGI_MOTION_PRESETS = {
  sneak_hop: {"hopHeight": 0.17, "hopFreq": 0.95, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 3, "modelScale": 1, "anticipationSquash": 0.14, "airStretch": 0.08, "landingSquash": 0.13, "landingRecoil": 0.24, "earSwingAmp": 0.14, "earLag": 0.16, "bodyTilt": 0.055, "pauseSec": 0.18, "turnSpeed": 1.15, "shadowBaseScale": 1.04, "shadowPeakScale": 1.22, "shadowPeakOpacity": 0.17, "shadowPeakBlur": 0.56, "exprHoldSec": 2.2, "tiltX": 0.11, "spinSpeed": 0, "earPitch": -0.42, "earBendL": 0.04, "earBendR": 0.04, "tailWag": 0.06, "expr": "watch"},
  beckon_hop: {"hopHeight": 0.75, "hopFreq": 0.8, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 31, "modelScale": 1, "anticipationSquash": 0.17, "airStretch": 0.34, "landingSquash": 0.24, "landingRecoil": 0.4, "earSwingAmp": 0.34, "earLag": 0.18, "bodyTilt": 0.08, "pauseSec": 0, "turnSpeed": 1.95, "shadowBaseScale": 1, "shadowPeakScale": 1.63, "shadowPeakOpacity": 0.09, "shadowPeakBlur": 0.8, "exprHoldSec": 1.4, "tiltX": 0.09, "spinSpeed": 0, "earPitch": -0.18, "earBendL": 0, "earBendR": 0, "tailWag": 0.24, "expr": "pet_lv2"},
  return_home: {"hopHeight": 0.16, "hopFreq": 1.45, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 22, "modelScale": 1, "anticipationSquash": 0.13, "airStretch": 0.1, "landingSquash": 0.19, "landingRecoil": 0.22, "earSwingAmp": 0.2, "earLag": 0.22, "bodyTilt": 0.065, "pauseSec": 1.1, "turnSpeed": 1.45, "shadowBaseScale": 1.02, "shadowPeakScale": 1.32, "shadowPeakOpacity": 0.13, "shadowPeakBlur": 0.66, "exprHoldSec": 1.8, "tiltX": 0.08, "spinSpeed": 0, "earPitch": -0.54, "earBendL": 0.22, "earBendR": 0.22, "tailWag": 0.07, "expr": "sad"},
  watch: {"hopHeight": 0, "hopFreq": 1.65, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.032, "airStretch": 0.04, "landingSquash": 0.032, "landingRecoil": 0.28, "earSwingAmp": 0.18, "earLag": 0.16, "bodyTilt": 0.075, "pauseSec": 0, "turnSpeed": 1.75, "shadowBaseScale": 1, "shadowPeakScale": 1.12, "shadowPeakOpacity": 0.26, "shadowPeakBlur": 0.28, "exprHoldSec": 1.8, "tiltX": 0.065, "spinSpeed": 0, "earPitch": 0.02, "earBendL": 0, "earBendR": 0, "tailWag": 0.09, "expr": "watch"},
  pet_lv1: {"hopHeight": 0, "hopFreq": 1.85, "burstCount": 3, "breathAmp": 0.036, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.22, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.09, "airStretch": 0.12, "landingSquash": 0.11, "landingRecoil": 0.3, "earSwingAmp": 0.18, "earLag": 0.15, "bodyTilt": 0.055, "pauseSec": 0, "turnSpeed": 1.75, "shadowBaseScale": 1.04, "shadowPeakScale": 1.14, "shadowPeakOpacity": 0.26, "shadowPeakBlur": 0.2, "exprHoldSec": 1.5, "tiltX": 0.075, "spinSpeed": 0, "earPitch": -0.18, "earBendL": 0.18, "earBendR": 0.18, "tailWag": 0.14, "expr": "pet_lv1"},
  pet_lv2: {"hopHeight": 0.035, "hopFreq": 2.85, "burstCount": 3, "breathAmp": 0.042, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1.08, "particleSize": 1.06, "particleRate": 1.15, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.28, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.14, "airStretch": 0.06, "landingSquash": 0.16, "landingRecoil": 0.38, "earSwingAmp": 0.34, "earLag": 0.16, "bodyTilt": 0.145, "pauseSec": 0, "turnSpeed": 1.75, "shadowBaseScale": 1.06, "shadowPeakScale": 1.2, "shadowPeakOpacity": 0.24, "shadowPeakBlur": 0.28, "exprHoldSec": 2.5, "tiltX": -0.04, "spinSpeed": 0, "earPitch": -0.24, "earBendL": 0.2, "earBendR": 0.2, "tailWag": 0.28, "expr": "pet_lv2"},
  pet_lv3: {"hopHeight": 0, "hopFreq": 1.55, "burstCount": 3, "breathAmp": 0.038, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.045, "particleSpeed": 1.15, "particleSize": 1.14, "particleRate": 1.35, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.35, "petEarFlop": 0.44, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.34, "airStretch": 0.12, "landingSquash": 0.35, "landingRecoil": 0.52, "earSwingAmp": 0.16, "earLag": 0.22, "bodyTilt": 0.045, "pauseSec": 0.55, "turnSpeed": 1.75, "shadowBaseScale": 1.12, "shadowPeakScale": 1.32, "shadowPeakOpacity": 0.34, "shadowPeakBlur": 0.14, "exprHoldSec": 3.2, "tiltX": 0.04, "spinSpeed": 0, "earPitch": -0.68, "earBendL": 0.38, "earBendR": 0.38, "tailWag": 0.22, "expr": "pet_lv3"},
  dizzy: {"hopHeight": 0, "hopFreq": 3.8, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1.12, "particleSize": 1.08, "particleRate": 1.15, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.17, "dizzyShakeAmp": 0.46, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.06, "airStretch": 0.12, "landingSquash": 0.08, "landingRecoil": 0.36, "earSwingAmp": 0.36, "earLag": 0.2, "bodyTilt": 0.19, "pauseSec": 0.42, "turnSpeed": 3.8, "shadowBaseScale": 1.02, "shadowPeakScale": 1.16, "shadowPeakOpacity": 0.24, "shadowPeakBlur": 0.26, "exprHoldSec": 2.2, "tiltX": 0.12, "spinSpeed": 0, "earPitch": -0.18, "earBendL": 0.22, "earBendR": -0.14, "tailWag": 0.14, "expr": "dizzy"},
  hop: {"hopHeight": 0.75, "hopFreq": 1.15, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.18, "airStretch": 0.28, "landingSquash": 0.26, "landingRecoil": 0.48, "earSwingAmp": 0.42, "earLag": 0.17, "bodyTilt": 0.075, "pauseSec": 1.7, "turnSpeed": 1.85, "shadowBaseScale": 1, "shadowPeakScale": 1.52, "shadowPeakOpacity": 0.08, "shadowPeakBlur": 0.84, "exprHoldSec": 1.6, "tiltX": 0.05, "spinSpeed": 0, "earPitch": -0.16, "earBendL": 0, "earBendR": 0, "tailWag": 0.24, "expr": "pet_lv2"},
  cute_pose: {"hopHeight": 0.048, "hopFreq": 2.8, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.09, "airStretch": 0.07, "landingSquash": 0.08, "landingRecoil": 0.36, "earSwingAmp": 0.2, "earLag": 0.15, "bodyTilt": 0.24, "pauseSec": 0.55, "turnSpeed": 1.75, "shadowBaseScale": 1, "shadowPeakScale": 1.18, "shadowPeakOpacity": 0.22, "shadowPeakBlur": 0.38, "exprHoldSec": 2.2, "tiltX": -0.08, "spinSpeed": 0, "earPitch": 0.06, "earBendL": 0.54, "earBendR": -0.06, "tailWag": 0.2, "expr": "cute_pose"},
  nap: {"hopHeight": 0.028, "hopFreq": 0.34, "burstCount": 3, "breathAmp": 0.026, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 0.75, "particleSize": 0.78, "particleRate": 0.55, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.12, "airStretch": 0.1, "landingSquash": 0.14, "landingRecoil": 0.32, "earSwingAmp": 0.24, "earLag": 0.2, "bodyTilt": 0.055, "pauseSec": 0.45, "turnSpeed": 1.25, "shadowBaseScale": 1.06, "shadowPeakScale": 1.18, "shadowPeakOpacity": 0.24, "shadowPeakBlur": 0.24, "exprHoldSec": 0.55, "tiltX": 0.28, "spinSpeed": 0, "earPitch": -0.52, "earBendL": 0.16, "earBendR": 0.16, "tailWag": 0.035, "expr": "nap"},
  snore: {"hopHeight": 0, "hopFreq": 0.48, "burstCount": 3, "breathAmp": 0.068, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1.05, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.2, "airStretch": 0.06, "landingSquash": 0.21, "landingRecoil": 0.2, "earSwingAmp": 0.16, "earLag": 0.22, "bodyTilt": 0.032, "pauseSec": 0.35, "turnSpeed": 1.05, "shadowBaseScale": 1.18, "shadowPeakScale": 1.28, "shadowPeakOpacity": 0.34, "shadowPeakBlur": 0.15, "exprHoldSec": 2, "tiltX": 0.08, "spinSpeed": 0, "earPitch": -0.74, "earBendL": 0.24, "earBendR": 0.24, "tailWag": 0.03, "expr": "snore"},
  wander: {"hopHeight": 0.32, "hopFreq": 1.1, "burstCount": 3, "breathAmp": 0.028, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 16, "modelScale": 1, "anticipationSquash": 0.13, "airStretch": 0.14, "landingSquash": 0.17, "landingRecoil": 0.34, "earSwingAmp": 0.22, "earLag": 0.16, "bodyTilt": 0.075, "pauseSec": 1.15, "turnSpeed": 1.65, "shadowBaseScale": 1, "shadowPeakScale": 1.34, "shadowPeakOpacity": 0.12, "shadowPeakBlur": 0.68, "exprHoldSec": 1.2, "tiltX": 0.06, "spinSpeed": 0, "earPitch": -0.06, "earBendL": 0, "earBendR": 0, "tailWag": 0.18, "expr": "watch"},
  stretch: {"hopHeight": 0.036, "hopFreq": 0.32, "burstCount": 3, "breathAmp": 0.024, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.24, "trembleAmp": 0.058, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.14, "airStretch": 0.345, "landingSquash": 0.17, "landingRecoil": 0.44, "earSwingAmp": 0.26, "earLag": 0.14, "bodyTilt": 0.055, "pauseSec": 0.75, "turnSpeed": 1.55, "shadowBaseScale": 1.02, "shadowPeakScale": 0.9, "shadowPeakOpacity": 0.22, "shadowPeakBlur": 0.34, "exprHoldSec": 1.6, "tiltX": 0.19, "spinSpeed": 0, "earPitch": 0.26, "earBendL": -0.01, "earBendR": 0.19, "tailWag": 0.18, "expr": "pet_lv1"},
  shake_body: {"hopHeight": 0.028, "hopFreq": 13.95, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.53, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.15, "airStretch": 0.08, "landingSquash": 0.12, "landingRecoil": 0.38, "earSwingAmp": 0.42, "earLag": 0.22, "bodyTilt": 0.2, "pauseSec": 1.2, "turnSpeed": 2.2, "shadowBaseScale": 1.04, "shadowPeakScale": 1.14, "shadowPeakOpacity": 0.22, "shadowPeakBlur": 0.28, "exprHoldSec": 0.92, "tiltX": 0.08, "spinSpeed": 0.42, "earPitch": 0.22, "earBendL": 0.18, "earBendR": 0.18, "tailWag": 0.38, "expr": "pet_lv2"},
  sniff: {"hopHeight": 0, "hopFreq": 7.2, "burstCount": 3, "breathAmp": 0.024, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.08, "airStretch": 0.05, "landingSquash": 0.09, "landingRecoil": 0.28, "earSwingAmp": 0.18, "earLag": 0.12, "bodyTilt": 0.045, "pauseSec": 0.55, "turnSpeed": 1.85, "shadowBaseScale": 1.06, "shadowPeakScale": 1.14, "shadowPeakOpacity": 0.24, "shadowPeakBlur": 0.22, "exprHoldSec": 1.1, "tiltX": 0.3, "spinSpeed": 0.34, "earPitch": 0.26, "earBendL": -0.1, "earBendR": -0.1, "tailWag": 0.2, "expr": "sniff"},
  play_spin: {"hopHeight": 0.24, "hopFreq": 1.35, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 1, "particleSize": 1, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.34, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.15, "airStretch": 0.16, "landingSquash": 0.2, "landingRecoil": 0.42, "earSwingAmp": 0.28, "earLag": 0.18, "bodyTilt": 0.08, "pauseSec": 0.72, "turnSpeed": 2.8, "shadowBaseScale": 1, "shadowPeakScale": 1.44, "shadowPeakOpacity": 0.1, "shadowPeakBlur": 0.76, "exprHoldSec": 1.25, "tiltX": 0.04, "spinSpeed": 2.6, "earPitch": -0.2, "earBendL": 0.06, "earBendR": 0.06, "tailWag": 0.32, "expr": "pet_lv2"},
  hum: {"hopHeight": 0.055, "hopFreq": 2.2, "burstCount": 3, "breathAmp": 0.03, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.042, "particleSpeed": 0.6, "particleSize": 2.1, "particleRate": 1.15, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.06, "earAltBounce": 0.28, "startleFreezeSec": 0.14, "startleLookAmp": 0.46, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.06, "airStretch": 0.07, "landingSquash": 0.075, "landingRecoil": 0.28, "earSwingAmp": 0.22, "earLag": 0.14, "bodyTilt": 0.16, "pauseSec": 2.65, "turnSpeed": 1.75, "shadowBaseScale": 1, "shadowPeakScale": 1.18, "shadowPeakOpacity": 0.22, "shadowPeakBlur": 0.42, "exprHoldSec": 2.4, "tiltX": -0.04, "spinSpeed": 0, "earPitch": 0.05, "earBendL": 0.08, "earBendR": 0.08, "tailWag": 0.27, "expr": "hum"},
  startle: {"hopHeight": 0.52, "hopFreq": 1.05, "burstCount": 3, "breathAmp": 0.032, "blinkInterval": 3.4, "tipToeLift": 0.048, "nodDepth": 0.28, "joltStrength": 0.72, "stretchArch": 0.2, "trembleAmp": 0.038, "particleSpeed": 1.15, "particleSize": 1.7, "particleRate": 1, "wanderLookAmp": 0.36, "wanderRadius": 72, "shakeTwist": 0.42, "sniffYawAmp": 0.34, "sniffTwitch": 0.075, "spinTurns": 1, "earCentrifugal": 0.32, "humBeatBounce": 0.065, "earAltBounce": 0.26, "startleFreezeSec": 0.41, "startleLookAmp": 0.74, "petMeltDepth": 0.34, "petEarFlop": 0.32, "dizzyWobble": 0.16, "dizzyShakeAmp": 0.44, "moveSpeed": 0, "modelScale": 1, "anticipationSquash": 0.14, "airStretch": 0.28, "landingSquash": 0.25, "landingRecoil": 0.48, "earSwingAmp": 0.36, "earLag": 0.12, "bodyTilt": 0.06, "pauseSec": 0.75, "turnSpeed": 3.4, "shadowBaseScale": 1, "shadowPeakScale": 1.36, "shadowPeakOpacity": 0.08, "shadowPeakBlur": 0.56, "exprHoldSec": 1.35, "tiltX": -0.09, "spinSpeed": 0, "earPitch": 0.24, "earBendL": -0.14, "earBendR": -0.14, "tailWag": 0.26, "expr": "startle"}
};

export function resolveActionKey(action) {
  if (NOUSAGI_MOTION_PRESETS[action]) return action;
  if (ACTION_ALIASES[action] && NOUSAGI_MOTION_PRESETS[ACTION_ALIASES[action]]) {
    return ACTION_ALIASES[action];
  }
  return "watch";
}

export function evaluateHopCycle(rawPhase, cfg, speedNorm = 0.5) {
  const phase = ((rawPhase % 1) + 1) % 1;
  const isBeckon = cfg._mode === "beckon_hop";
  const heightMul = isBeckon ? lerp(0.62, 1.32, clamp(speedNorm, 0, 1)) : 1.0;
  const weightMul = isBeckon ? lerp(0.74, 1.24, clamp(speedNorm, 0, 1)) : 1.0;
  const hopH = Math.max(0, cfg.hopHeight * heightMul);
  const antSq = clamp(cfg.anticipationSquash * weightMul, 0, 0.42);
  const airStr = clamp(cfg.airStretch * heightMul, 0, 0.45);
  const landSq = clamp(cfg.landingSquash * weightMul, 0, 0.45);
  const recoil = clamp(cfg.landingRecoil, 0, 1.0);

  const T_ANT = 0.18;
  const T_ASC = 0.44;
  const T_APX = 0.58;
  const T_DES = 0.78;

  let py = 0;
  let sy = 1;
  let rxOffset = 0;
  let airborneSpeedWeight = 0;
  let stage = "anticipation";
  let stageLabel = "Anticipation 蓄力壓扁";

  if (phase < T_ANT) {
    const u = phase / T_ANT;
    const curve = Math.sin(Math.pow(u, 0.85) * Math.PI);
    py = 0;
    sy = 1 - antSq * curve;
    rxOffset = 0.12 * curve;
    airborneSpeedWeight = 0;
    stage = "anticipation";
    stageLabel = "Anticipation 蓄力壓扁";
  } else if (phase < T_ASC) {
    const u = (phase - T_ANT) / (T_ASC - T_ANT);
    py = hopH * 0.92 * (1 - (1 - u) * (1 - u));
    const stretch = Math.sin(u * Math.PI * 0.85 + 0.15) * (1 - 0.35 * u);
    sy = 1 + airStr * stretch;
    rxOffset = -0.10 * (1 - u);
    const uAir = (phase - T_ANT) / (T_DES - T_ANT);
    airborneSpeedWeight = ((Math.PI * 0.5) * Math.sin(uAir * Math.PI)) / (T_DES - T_ANT);
    stage = "ascent";
    stageLabel = "Takeoff & Ascent 垂直拉伸";
  } else if (phase < T_APX) {
    const u = (phase - T_ASC) / (T_APX - T_ASC);
    py = hopH * (0.92 + 0.08 * Math.sin(u * Math.PI));
    sy = 1 + airStr * 0.22 * Math.cos((u - 0.5) * Math.PI);
    rxOffset = lerp(-0.02, 0.03, u);
    const uAir = (phase - T_ANT) / (T_DES - T_ANT);
    airborneSpeedWeight = ((Math.PI * 0.5) * Math.sin(uAir * Math.PI)) / (T_DES - T_ANT);
    stage = "apex";
    stageLabel = "Apex Hang 最高點滯空";
  } else if (phase < T_DES) {
    const u = (phase - T_APX) / (T_DES - T_APX);
    py = hopH * 0.92 * (1 - u * u);
    sy = 1 + airStr * 0.58 * Math.sin(u * Math.PI * 0.9);
    rxOffset = 0.09 * u;
    const uAir = (phase - T_ANT) / (T_DES - T_ANT);
    airborneSpeedWeight = ((Math.PI * 0.5) * Math.sin(uAir * Math.PI)) / (T_DES - T_ANT);
    stage = "descent";
    stageLabel = "Descent 重力下落";
  } else {
    const u = (phase - T_DES) / (1 - T_DES);
    py = 0;
    if (u < 0.42) {
      const k = u / 0.42;
      sy = 1 - landSq * Math.sin(k * Math.PI * 0.5);
      rxOffset = 0.14 * Math.sin(k * Math.PI * 0.5);
    } else {
      const v = (u - 0.42) / 0.58;
      const damp = Math.exp(-v * 2.8);
      const rebound = -Math.cos(v * Math.PI * 1.5) * damp;
      const amp = rebound >= 0 ? landSq * (0.28 + recoil * 0.55) : landSq * 0.95;
      sy = 1 + rebound * amp;
      rxOffset = -0.04 * rebound * damp;
    }
    airborneSpeedWeight = 0;
    stage = "landing";
    stageLabel = "Landing Impact 落地壓扁回彈";
  }

  sy = clamp(sy, 0.56, 1.48);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  const lag = clamp(cfg.earLag || 0.15, 0, 0.35);
  const lp = (phase - lag + 1) % 1;
  let earImpulse = 0;
  if (lp < T_ANT) {
    earImpulse = -0.32 * Math.sin((lp / T_ANT) * Math.PI);
  } else if (lp < T_ASC) {
    const u = (lp - T_ANT) / (T_ASC - T_ANT);
    earImpulse = -0.68 * Math.sin(u * Math.PI * 0.75);
  } else if (lp < T_DES) {
    const u = (lp - T_ASC) / (T_DES - T_ASC);
    earImpulse = 0.55 * Math.sin(u * Math.PI);
  } else {
    const u = (lp - T_DES) / (1 - T_DES);
    earImpulse = -1.05 * Math.sin(u * Math.PI * 1.45) * Math.exp(-u * 1.85);
  }
  const earPitchDelta = earImpulse * clamp(cfg.earSwingAmp || 0.2, 0, 0.9);
  const earFlapDelta = Math.abs(earImpulse) * clamp(cfg.earSwingAmp || 0.2, 0, 0.9) * 0.28;

  return {
    py,
    sx,
    sy,
    sz,
    rxOffset,
    earPitchDelta,
    earFlapDelta,
    airborneSpeedWeight,
    isAirborne: airborneSpeedWeight > 0,
    stage,
    stageLabel,
    refHopHeight: Math.max(0.08, hopH)
  };
}

export function evaluateShadowOptics(py, sy, cfg, refHopHeight = 0.35, sprawlBoost = 0) {
  const denom = Math.max(0.08, refHopHeight || cfg.hopHeight || 0.35);
  const h = clamp(py / denom, 0, 1);
  const sprawl = clamp(sprawlBoost || 0, 0, 0.45);
  const impactBoost = py < 0.015 ? clamp((1 - sy) * 1.5 + sprawl * 0.42, 0, 0.46) : 0;

  const baseScale = clamp(cfg.shadowBaseScale ?? 1.0, 0.4, 2.0);
  const peakMult = clamp(cfg.shadowPeakScale ?? 1.38, 0.5, 1.8);
  const peakOpacity = clamp(cfg.shadowPeakOpacity ?? 0.11, 0.02, 0.6);
  const peakBlur = clamp(cfg.shadowPeakBlur ?? 0.72, 0.08, 1.0);

  const groundScale = baseScale * (1 + impactBoost * 0.22 + sprawl * 0.14);
  const peakScale = baseScale * peakMult;
  const scale = lerp(groundScale, peakScale, Math.pow(h, 0.85));

  const groundOpacity = clamp(0.32 + impactBoost * 0.34 + sprawl * 0.18, 0.20, 0.60);
  const opacity = lerp(groundOpacity, peakOpacity, Math.pow(h, 0.8));

  const groundBlur = clamp(0.18 - impactBoost * 0.13 - sprawl * 0.08, 0.07, 0.30);
  const blur = lerp(groundBlur, peakBlur, Math.pow(h, 0.75));

  return { scale, opacity, blur, heightRatio: h, impactBoost };
}

function smooth01(u) {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
}

export function evaluateWatchCycle(t, cfg, yaw = 0, opts = {}) {
  const f = Math.max(0.3, cfg.hopFreq || 1.65);
  const breathAmp = clamp(cfg.breathAmp ?? cfg.anticipationSquash ?? 0.032, 0, 0.14);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.18, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.16, 0, 0.35);
  const holdSec = clamp(cfg.exprHoldSec ?? 1.8, 0.3, 6.0);
  const blinkInt = clamp(cfg.blinkInterval ?? 3.4, 1.2, 6.0);

  let phaseTime = t;
  let isBlinking = false;
  let stage = "listen";
  let stageLabel = "Watch 柔和呼吸聆聽";

  if (opts.phase !== undefined) {
    const ph = ((opts.phase % 1) + 1) % 1;
    phaseTime = ph * (holdSec * 2.0);
    if (ph >= 0.65 && ph < 0.80) {
      isBlinking = true;
      stage = "blink";
      stageLabel = "Watch 自然眨眼";
    } else if (ph >= 0.35 && ph < 0.65) {
      stage = "curious_tilt";
      stageLabel = "Watch 好奇微傾歪頭";
    } else if (ph >= 0.80) {
      stage = "settle";
      stageLabel = "Watch 回正張望";
    } else {
      stage = "listen";
      stageLabel = "Watch 柔和呼吸聆聽";
    }
  } else {
    const uBlink = ((t % blinkInt) + blinkInt) % blinkInt;
    const cycleIdx = Math.floor(t / blinkInt);
    const mainBlink = uBlink >= blinkInt - 0.14;
    const doubleBlink = (cycleIdx % 3 === 2) && (uBlink >= blinkInt - 0.36 && uBlink < blinkInt - 0.24);
    isBlinking = mainBlink || doubleBlink;
    if (isBlinking) {
      stage = "blink";
      stageLabel = "Watch 自然眨眼";
    } else {
      const curiosityWave = Math.sin((t * Math.PI) / holdSec);
      if (Math.abs(curiosityWave) > 0.55) {
        stage = "curious_tilt";
        stageLabel = "Watch 好奇微傾歪頭";
      } else {
        stage = "listen";
        stageLabel = "Watch 柔和呼吸聆聽";
      }
    }
  }

  const breathWave = Math.sin(phaseTime * f) + 0.22 * Math.sin(phaseTime * f * 2 + 0.6);
  const sy = clamp(1 + breathWave * breathAmp - (isBlinking ? 0.012 : 0), 0.84, 1.18);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  const viewSin = Math.sin(yaw);
  const periodicCuriosity = Math.sin((phaseTime * Math.PI) / holdSec);
  const tiltDriver = Math.abs(viewSin) > 0.08
    ? clamp(viewSin * 0.85 + periodicCuriosity * 0.25, -1, 1)
    : periodicCuriosity * 0.88;

  const rz = tiltDriver * clamp(cfg.bodyTilt ?? 0.075, -0.35, 0.35);
  const leanFactor = 0.62 + 0.38 * Math.abs(tiltDriver);
  const rx = clamp(cfg.tiltX ?? 0.065, -0.35, 0.35) * leanFactor + (isBlinking ? 0.018 : 0);

  const perkL = Math.pow(Math.max(0, Math.sin(phaseTime * 1.15 + 0.4)), 3);
  const perkR = Math.pow(Math.max(0, Math.sin(phaseTime * 1.15 - earLag * Math.PI * 3.0 - 1.35)), 3);
  const microL = Math.sin(phaseTime * 1.65) * 0.35 + perkL * 0.75;
  const microR = Math.sin(phaseTime * 1.65 - earLag * Math.PI * 2.4 - 1.1) * 0.35 + perkR * 0.75;

  const blinkDip = isBlinking ? -0.09 : 0;
  const earPitchL = cfg.earPitch + microL * earAmp + (tiltDriver > 0 ? 0.05 : -0.02) + blinkDip;
  const earPitchR = cfg.earPitch + microR * earAmp + (tiltDriver < 0 ? 0.05 : -0.02) + blinkDip;
  const earBendL = cfg.earBendL + perkL * earAmp * 0.48 + Math.max(0, tiltDriver) * 0.07;
  const earBendR = cfg.earBendR + perkR * earAmp * 0.48 + Math.max(0, -tiltDriver) * 0.07;

  const baseExpr = cfg.expr || "watch";
  const expr = isBlinking && baseExpr === "watch" ? "blink" : baseExpr;
  const tailWag = Math.sin(phaseTime * Math.max(1.5, f * 1.1)) * (cfg.tailWag ?? 0.09);

  return {
    py: 0,
    sx,
    sy,
    sz,
    rx,
    rz,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr,
    isBlinking,
    stage,
    stageLabel,
    refHopHeight: 0.16
  };
}

export function evaluateJoyHopBurst(t, cfg, opts = {}) {
  const burstN = Math.round(clamp(cfg.burstCount ?? 3, 1, 4));
  const f = Math.max(0.35, cfg.hopFreq || 1.95);
  const singleHopDur = 1 / f;
  const restDur = clamp(cfg.pauseSec ?? 0.68, 0, 3.5);
  const totalDur = burstN * singleHopDur + restDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const energyTable = burstN === 1
    ? [1.0]
    : burstN === 2
      ? [0.92, 1.08]
      : burstN === 3
        ? [0.88, 1.08, 0.84]
        : [0.84, 1.02, 1.08, 0.82];

  if (localT < burstN * singleHopDur) {
    const hopIdx = Math.min(burstN - 1, Math.floor(localT / singleHopDur));
    const hopLocalPhase = (localT - hopIdx * singleHopDur) / singleHopDur;
    const energy = energyTable[hopIdx];
    const scaledCfg = {
      ...cfg,
      hopHeight: Math.max(0, (cfg.hopHeight || 0.44) * energy)
    };
    const hop = evaluateHopCycle(hopLocalPhase, scaledCfg, 0.5);
    const dir = hopIdx % 2 === 0 ? 1 : -1;
    const rz = dir * Math.sin(hopLocalPhase * Math.PI) * clamp(cfg.bodyTilt ?? 0.075, -0.35, 0.35);
    const rx = (cfg.tiltX ?? 0.05) + hop.rxOffset;
    const asym = dir * clamp(cfg.earSwingAmp ?? 0.38, 0, 0.85) * 0.08;
    const earPitchL = cfg.earPitch + hop.earPitchDelta + asym;
    const earPitchR = cfg.earPitch + hop.earPitchDelta - asym;
    const earBendL = cfg.earBendL + hop.earFlapDelta;
    const earBendR = cfg.earBendR + hop.earFlapDelta;
    const tailWag = Math.sin(hopLocalPhase * Math.PI * 2) * (cfg.tailWag ?? 0.24);
    const expr = cfg.expr || "pet_lv2";

    return {
      py: hop.py,
      sx: hop.sx,
      sy: hop.sy,
      sz: hop.sz,
      rx,
      rz,
      earPitchL,
      earPitchR,
      earBendL,
      earBendR,
      tailWag,
      expr,
      hopIndex: hopIdx + 1,
      burstCount: burstN,
      stage: hop.stage,
      stageLabel: `Hop ${hopIdx + 1}/${burstN} · ${hop.stageLabel}`,
      refHopHeight: Math.max(0.12, (cfg.hopHeight || 0.44) * 1.08)
    };
  }

  const uRest = restDur > 1e-4 ? clamp((localT - burstN * singleHopDur) / restDur, 0, 1) : 0;
  const settleDamp = Math.exp(-uRest * 3.2);
  const sy = clamp(1 - Math.sin(uRest * Math.PI * 2.2) * 0.045 * settleDamp + Math.sin(uRest * Math.PI) * 0.02, 0.86, 1.12);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;
  const rz = Math.sin(uRest * Math.PI * 2) * clamp(cfg.bodyTilt ?? 0.075, -0.35, 0.35) * 0.45;
  const rx = (cfg.tiltX ?? 0.05) * (1 - uRest * 0.5);
  const earSettle = Math.sin(uRest * Math.PI * 2.5) * settleDamp * clamp(cfg.earSwingAmp ?? 0.38, 0, 0.85) * 0.25;
  const earPitchL = cfg.earPitch * 0.5 + earSettle;
  const earPitchR = cfg.earPitch * 0.5 - earSettle * 0.7;
  const tailWag = Math.sin(uRest * Math.PI * 3) * (cfg.tailWag ?? 0.24) * 0.7;
  const baseExpr = cfg.expr || "pet_lv2";
  const holdBias = clamp((cfg.exprHoldSec ?? 1.6) / Math.max(0.5, totalDur), 0.2, 1.0);
  const expr = baseExpr === "pet_lv2" && uRest > holdBias * 0.55 ? "pet_lv1" : baseExpr;

  return {
    py: 0,
    sx,
    sy,
    sz,
    rx,
    rz,
    earPitchL,
    earPitchR,
    earBendL: cfg.earBendL,
    earBendR: cfg.earBendR,
    tailWag,
    expr,
    hopIndex: 0,
    burstCount: burstN,
    stage: "rest_pause",
    stageLabel: `Rest Pause 連跳後開心停頓 (${burstN}連跳)`,
    refHopHeight: Math.max(0.12, (cfg.hopHeight || 0.44) * 1.08)
  };
}

export function evaluateCutePoseCycle(t, cfg, opts = {}) {
  const prepDur = 0.32;
  const holdDur = clamp(cfg.exprHoldSec ?? 2.2, 0.4, 6.0);
  const returnDur = 0.42;
  const restDur = clamp(cfg.pauseSec ?? 0.55, 0.1, 3.5);
  const totalDur = prepDur + holdDur + returnDur + restDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const f = Math.max(0.4, cfg.hopFreq || 2.8);
  const antSq = clamp(cfg.anticipationSquash ?? 0.09, 0, 0.35);
  const airStr = clamp(cfg.airStretch ?? 0.07, 0, 0.35);
  const landSq = clamp(cfg.landingSquash ?? 0.08, 0, 0.35);
  const recoil = clamp(cfg.landingRecoil ?? 0.36, 0, 1.0);
  const tipLift = clamp(cfg.tipToeLift ?? cfg.hopHeight ?? 0.048, 0, 0.18);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.20, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.15, 0, 0.35);
  const targetTilt = clamp(cfg.bodyTilt ?? 0.24, -0.35, 0.35);
  const targetTiltX = clamp(cfg.tiltX ?? -0.08, -0.35, 0.35);
  const baseExpr = cfg.expr || "cute_pose";

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let earPitchL = 0;
  let earPitchR = 0;
  let earBendL = 0;
  let earBendR = 0;
  let tailWag = 0;
  let expr = "watch";
  let stage = "prep";
  let stageLabel = "Prep 蓄勢準備";

  if (localT < prepDur) {
    const u = localT / prepDur;
    const sqCurve = Math.sin(u * Math.PI);
    sy = 1 - antSq * sqCurve;
    rz = -targetTilt * 0.18 * sqCurve;
    rx = 0.05 * sqCurve;
    earPitchL = -0.08 * sqCurve;
    earPitchR = -0.06 * sqCurve;
    earBendL = cfg.earBendL * 0.14 * smooth01(u);
    earBendR = cfg.earBendR * 0.14 * smooth01(u);
    tailWag = Math.sin(u * Math.PI) * (cfg.tailWag ?? 0.2) * 0.4;
    expr = "watch";
    stage = "prep";
    stageLabel = "Prep 蓄勢準備";
  } else if (localT < prepDur + holdDur) {
    const u = (localT - prepDur) / holdDur;
    const enterEnv = smooth01(u / 0.18);
    const exitEnv = smooth01((1 - u) / 0.16);
    const poseEnv = Math.min(enterEnv, exitEnv);
    const swayT = u * holdDur * f;
    const sway = Math.sin(swayT);
    const tipWave = 0.72 + 0.28 * Math.sin(swayT * 2);

    py = tipLift * tipWave * poseEnv;
    sy = 1 + (airStr * 0.48 + Math.sin(swayT * 2) * 0.022) * poseEnv;
    rz = targetTilt * poseEnv + sway * 0.048 * poseEnv;
    rx = targetTiltX * poseEnv + Math.cos(swayT * 0.5) * 0.02 * poseEnv;

    const lagSwingL = Math.sin(swayT - earLag * 5.0) * earAmp * 0.28 * poseEnv;
    const lagSwingR = Math.sin(swayT - earLag * 3.0) * earAmp * 0.16 * poseEnv;
    earPitchL = (cfg.earPitch + 0.12) * poseEnv + lagSwingL * 0.4;
    earPitchR = (cfg.earPitch + 0.18) * poseEnv - lagSwingR * 0.35;
    earBendL = cfg.earBendL * poseEnv + lagSwingL;
    earBendR = cfg.earBendR * poseEnv - lagSwingR;

    tailWag = Math.sin(swayT * 1.6) * (cfg.tailWag ?? 0.2);
    expr = baseExpr;
    stage = "wink_hold";
    stageLabel = "Wink Pose 歪頭賣萌踮身";
  } else if (localT < prepDur + holdDur + returnDur) {
    const u = (localT - prepDur - holdDur) / returnDur;
    const easeOut = 1 - smooth01(u);
    const damp = Math.exp(-u * 3.4);
    const bounce = -Math.sin(u * Math.PI * 1.8) * damp;
    py = 0;
    sy = 1 + bounce * landSq * (0.65 + recoil * 0.45);
    rz = targetTilt * 0.22 * easeOut;
    rx = targetTiltX * 0.2 * easeOut + 0.03 * Math.sin(u * Math.PI);
    earPitchL = cfg.earPitch * easeOut - 0.07 * Math.sin(u * Math.PI);
    earPitchR = cfg.earPitch * easeOut - 0.04 * Math.sin(u * Math.PI);
    earBendL = cfg.earBendL * easeOut;
    earBendR = cfg.earBendR * easeOut;
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.2) * 0.5;
    expr = u >= 0.14 && u <= 0.38 ? "blink" : "watch";
    stage = "return_settle";
    stageLabel = "Return & Settle 優雅回正";
  } else {
    const u = (localT - prepDur - holdDur - returnDur) / restDur;
    py = 0;
    sy = 1 + Math.sin(u * Math.PI * 2) * 0.022;
    rx = 0.015;
    rz = Math.sin(u * Math.PI) * 0.02;
    earPitchL = 0.02;
    earPitchR = 0.02;
    earBendL = 0;
    earBendR = 0;
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.2) * 0.35;
    expr = "watch";
    stage = "rest_pause";
    stageLabel = "Rest Pause 回正停頓";
  }

  sy = clamp(sy, 0.72, 1.24);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py,
    sx,
    sy,
    sz,
    rx,
    rz,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr,
    stage,
    stageLabel,
    refHopHeight: Math.max(0.08, tipLift || 0.08)
  };
}

export function evaluateNapCycle(t, cfg, opts = {}) {
  const f = clamp(cfg.hopFreq ?? 0.34, 0.14, 1.2);
  const baseDur = 1 / f;
  const pauseDur = clamp(cfg.pauseSec ?? 0.45, 0, 3.0);
  const totalDur = baseDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const uCycle = localT < baseDur ? localT / baseDur : 1.0;
  const nodDepth = clamp(cfg.nodDepth ?? cfg.tiltX ?? 0.28, 0.05, 0.55);
  const joltStr = clamp(cfg.joltStrength ?? 0.72, 0.1, 1.2);
  const breathAmp = clamp(cfg.breathAmp ?? 0.026, 0, 0.10);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.24, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.20, 0, 0.35);
  const landSq = clamp(cfg.landingSquash ?? 0.14, 0, 0.40);
  const airStr = clamp(cfg.airStretch ?? 0.10, 0, 0.35);
  const recoil = clamp(cfg.landingRecoil ?? 0.32, 0, 1.0);
  const swayAmp = clamp(cfg.bodyTilt ?? 0.055, -0.35, 0.35);
  const baseExpr = cfg.expr || "nap";

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let earPitchL = cfg.earPitch ?? -0.52;
  let earPitchR = cfg.earPitch ?? -0.52;
  let earBendL = cfg.earBendL ?? 0.16;
  let earBendR = cfg.earBendR ?? 0.16;
  let tailWag = 0;
  let expr = baseExpr;
  let stage = "drift_nod";
  let stageLabel = "Nap 半閉眼緩慢前傾點頭";
  let isSleepingParticle = false;
  let sprawlBoost = 0.08;

  if (localT >= baseDur) {
    const uRest = pauseDur > 1e-4 ? (localT - baseDur) / pauseDur : 0;
    const breath = Math.sin(uRest * Math.PI * 2) * breathAmp;
    sy = 1 - landSq * 0.48 + breath;
    rx = nodDepth * 0.24 * smooth01(uRest);
    rz = Math.sin(uRest * Math.PI) * swayAmp * 0.35;
    earPitchL = (cfg.earPitch ?? -0.52) * (0.72 + 0.18 * uRest);
    earPitchR = (cfg.earPitch ?? -0.52) * (0.75 + 0.16 * uRest);
    earBendL = (cfg.earBendL ?? 0.16) * 0.85;
    earBendR = (cfg.earBendR ?? 0.16) * 0.85;
    tailWag = Math.sin(uRest * Math.PI * 2) * (cfg.tailWag ?? 0.035);
    expr = baseExpr;
    stage = "sleepy_pause";
    stageLabel = "Nap 睡意襲來微垂停頓";
    sprawlBoost = 0.12;
  } else if (uCycle < 0.56) {
    const u = uCycle / 0.56;
    const drift = Math.pow(smooth01(u), 1.35);
    const stepNod = drift + Math.sin(u * Math.PI * 2.5) * 0.045 * u;
    const breath = Math.sin(u * Math.PI * 3.0) * breathAmp;
    sy = 1 - landSq * (0.35 + 0.52 * drift) + breath;
    rx = nodDepth * (0.18 + 0.72 * stepNod);
    rz = Math.sin(u * Math.PI * 1.5) * swayAmp * (0.4 + 0.7 * drift);
    const droopL = -earAmp * (0.45 + 0.65 * drift);
    const droopR = -earAmp * (0.42 + 0.68 * clamp(drift - earLag * 0.35, 0, 1));
    earPitchL = (cfg.earPitch ?? -0.52) + droopL;
    earPitchR = (cfg.earPitch ?? -0.52) + droopR;
    earBendL = (cfg.earBendL ?? 0.16) + 0.16 * drift;
    earBendR = (cfg.earBendR ?? 0.16) + 0.19 * drift;
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.035) * 0.7;
    expr = baseExpr;
    stage = "drift_nod";
    stageLabel = "Nap 半閉眼緩慢前傾點頭";
    isSleepingParticle = u > 0.35;
    sprawlBoost = 0.10 + 0.12 * drift;
  } else if (uCycle < 0.68) {
    const u = (uCycle - 0.56) / 0.12;
    const tip = smooth01(u);
    sy = 1 - landSq * (0.88 + 0.18 * tip);
    rx = nodDepth * (0.90 + 0.24 * tip);
    rz = swayAmp * (0.85 + 0.45 * Math.sin(u * Math.PI));
    earPitchL = (cfg.earPitch ?? -0.52) - earAmp * 1.15;
    earPitchR = (cfg.earPitch ?? -0.52) - earAmp * 1.08;
    earBendL = (cfg.earBendL ?? 0.16) + 0.24;
    earBendR = (cfg.earBendR ?? 0.16) + 0.26;
    tailWag = 0;
    expr = baseExpr;
    stage = "near_fall";
    stageLabel = "Nap 快倒下臨界點頭";
    sprawlBoost = 0.22;
  } else if (uCycle < 0.82) {
    const u = (uCycle - 0.68) / 0.14;
    const snap = Math.sin(u * Math.PI);
    const snapRise = smooth01(u / 0.32);
    const settleDamp = Math.exp(-u * 3.0);
    const hopLift = clamp(cfg.hopHeight ?? 0.028, 0, 0.14) * joltStr;
    py = hopLift * Math.sin(Math.min(1, u * 1.35) * Math.PI);
    sy = 1 + airStr * joltStr * 0.92 * snap - landSq * 0.25 * Math.sin(u * Math.PI * 2.2) * settleDamp * recoil;
    rx = lerp(nodDepth * 1.14, -0.09 * joltStr, snapRise) + 0.04 * Math.sin(u * Math.PI * 2.4) * settleDamp;
    rz = -swayAmp * 0.6 * Math.sin(u * Math.PI * 2) * settleDamp;
    const earSnap = Math.sin(u * Math.PI * 1.6) * settleDamp;
    earPitchL = lerp(-0.62, 0.24 * joltStr, snapRise) + earSnap * earAmp * 0.55;
    earPitchR = lerp(-0.62, 0.20 * joltStr, clamp(snapRise - earLag * 0.3, 0, 1)) - earSnap * earAmp * 0.42;
    earBendL = -0.08 * snapRise;
    earBendR = -0.06 * snapRise;
    tailWag = Math.sin(u * Math.PI * 4) * (cfg.tailWag ?? 0.035) * 3.2;
    const awakeCut = clamp((cfg.exprHoldSec ?? 0.55) / 1.2, 0.25, 0.85);
    expr = u < awakeCut * 0.65 ? "startle" : "watch";
    stage = "jolt_awake";
    stageLabel = "Nap 驚醒回彈豎耳";
    sprawlBoost = 0;
  } else {
    const u = (uCycle - 0.82) / 0.18;
    const ease = smooth01(u);
    py = 0;
    sy = 1 - landSq * 0.48 * ease + Math.sin(u * Math.PI * 2) * 0.015;
    rx = lerp(-0.04 * joltStr, nodDepth * 0.18, ease);
    rz = Math.sin(u * Math.PI) * swayAmp * 0.25;
    earPitchL = lerp(0.14 * joltStr, (cfg.earPitch ?? -0.52) * 0.72, ease);
    earPitchR = lerp(0.12 * joltStr, (cfg.earPitch ?? -0.52) * 0.75, ease);
    earBendL = lerp(-0.04, (cfg.earBendL ?? 0.16) * 0.85, ease);
    earBendR = lerp(-0.03, (cfg.earBendR ?? 0.16) * 0.85, ease);
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.035);
    expr = u < 0.28 ? "watch" : (u < 0.52 ? "blink" : baseExpr);
    stage = "settle_back";
    stageLabel = "Nap 眨眼回神再打盹";
    sprawlBoost = 0.10 * ease;
  }

  sy = clamp(sy, 0.68, 1.26);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py,
    sx,
    sy,
    sz,
    rx,
    rz,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr,
    stage,
    stageLabel,
    isSleepingParticle,
    sprawlBoost,
    refHopHeight: Math.max(0.08, cfg.hopHeight || 0.08)
  };
}

export function evaluateSnoreCycle(t, cfg, opts = {}) {
  const f = clamp(cfg.hopFreq ?? 0.48, 0.18, 1.6);
  const breathDur = 1 / f;
  const pauseDur = clamp(cfg.pauseSec ?? 0.35, 0, 2.5);
  const totalDur = breathDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const u = localT < breathDur ? localT / breathDur : 1.0;
  const sprawlSq = clamp(cfg.landingSquash ?? 0.21, 0.04, 0.38);
  const breathAmp = clamp(cfg.breathAmp ?? 0.068, 0.01, 0.14);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.16, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.22, 0, 0.35);
  const tiltXBase = clamp(cfg.tiltX ?? 0.08, -0.35, 0.35);
  const swayAmp = clamp(cfg.bodyTilt ?? 0.032, -0.35, 0.35);
  const baseExpr = cfg.expr || "snore";

  let breathEnv = 0;
  let snoreRumble = 0;
  let stage = "inhale_swell";
  let stageLabel = "Snore 慢速吸氣膨脹";

  if (localT >= breathDur) {
    const uRest = pauseDur > 1e-4 ? (localT - breathDur) / pauseDur : 0;
    breathEnv = 0.06 * Math.sin(uRest * Math.PI);
    stage = "deep_rest";
    stageLabel = "Snore 攤圓貼地安穩停頓";
  } else if (u < 0.42) {
    const k = u / 0.42;
    breathEnv = smooth01(k);
    stage = "inhale_swell";
    stageLabel = "Snore 慢速吸氣膨脹";
  } else if (u < 0.54) {
    const k = (u - 0.42) / 0.12;
    breathEnv = 1.0 + 0.05 * Math.sin(k * Math.PI);
    stage = "inhale_peak";
    stageLabel = "Snore 吸氣頂點微停";
  } else {
    const k = (u - 0.54) / 0.46;
    breathEnv = 1.0 - smooth01(k);
    snoreRumble = Math.sin(k * Math.PI * 6.0) * Math.sin(k * Math.PI) * 0.016;
    stage = "exhale_snore";
    stageLabel = "Snore 呼氣打呼收縮 Zzz";
  }

  const sy = clamp(1 - sprawlSq + breathEnv * breathAmp * 1.15 + snoreRumble, 0.62, 1.12);
  const radial = (1 / Math.sqrt(sy)) * (1 + sprawlSq * 0.16);
  const sx = radial * (1 + breathEnv * breathAmp * 0.38);
  const sz = radial * (1 + breathEnv * breathAmp * 0.32);

  const rx = tiltXBase - breathEnv * 0.045 + snoreRumble * 0.6;
  const rz = Math.sin(u * Math.PI * 2) * swayAmp + snoreRumble * 0.4;

  const lagU = (u - earLag * 0.45 + 1) % 1;
  const lagBreath = Math.sin(lagU * Math.PI);
  const earBasePitch = cfg.earPitch ?? -0.74;
  const earPitchL = earBasePitch + lagBreath * earAmp * 0.36 + snoreRumble * 1.4;
  const earPitchR = earBasePitch + lagBreath * earAmp * 0.32 - snoreRumble * 1.1;
  const earBendL = (cfg.earBendL ?? 0.24) + (1 - breathEnv) * 0.08;
  const earBendR = (cfg.earBendR ?? 0.24) + (1 - breathEnv) * 0.09;
  const tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.03);

  const sprawlBoost = clamp(0.24 + sprawlSq * 0.72 + (1 - breathEnv) * 0.08, 0.18, 0.44);

  return {
    py: 0,
    sx,
    sy,
    sz,
    rx,
    rz,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr: baseExpr,
    stage,
    stageLabel,
    sprawlBoost,
    refHopHeight: 0.12
  };
}

export function evaluateStretchCycle(t, cfg, opts = {}) {
  const f = clamp(cfg.hopFreq ?? 0.32, 0.14, 1.2);
  const holdSec = clamp(cfg.exprHoldSec ?? 0.85, 0.25, 3.0);
  const pauseDur = clamp(cfg.pauseSec ?? 0.48, 0.1, 3.0);
  const gatherDur = 0.42;
  const riseDur = 0.96 / Math.max(0.55, f / 0.32);
  const recoilDur = 0.62;
  const totalDur = gatherDur + riseDur + holdSec + recoilDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const antSq = clamp(cfg.anticipationSquash ?? 0.14, 0, 0.38);
  const airStr = clamp(cfg.airStretch ?? 0.24, 0.04, 0.45);
  const landSq = clamp(cfg.landingSquash ?? 0.17, 0, 0.40);
  const recoil = clamp(cfg.landingRecoil ?? 0.44, 0, 1.0);
  const archAmp = clamp(cfg.stretchArch ?? cfg.tiltX ?? 0.20, -0.35, 0.42);
  const trembleAmp = clamp(cfg.trembleAmp ?? 0.042, 0, 0.15);
  const liftAmp = clamp(cfg.hopHeight ?? 0.036, 0, 0.16);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.26, 0, 0.85);
  const swayAmp = clamp(cfg.bodyTilt ?? 0.055, -0.35, 0.35);
  const baseExpr = cfg.expr || "pet_lv1";

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let earPitchL = 0;
  let earPitchR = 0;
  let earBendL = 0;
  let earBendR = 0;
  let tailWag = 0;
  let expr = "watch";
  let stage = "gather";
  let stageLabel = "Stretch 蓄力微蹲";

  if (localT < gatherDur) {
    const u = localT / gatherDur;
    const sq = Math.sin(u * Math.PI);
    sy = 1 - antSq * sq;
    rx = 0.06 * sq;
    rz = 0;
    earPitchL = -0.18 * sq;
    earPitchR = -0.18 * sq;
    earBendL = 0.08 * sq;
    earBendR = 0.08 * sq;
    tailWag = Math.sin(u * Math.PI) * (cfg.tailWag ?? 0.18) * 0.4;
    expr = "watch";
    stage = "gather";
    stageLabel = "Stretch 蓄力微蹲";
  } else if (localT < gatherDur + riseDur) {
    const u = (localT - gatherDur) / riseDur;
    const rise = smooth01(u);
    py = liftAmp * rise;
    sy = 1 + airStr * rise;
    rx = archAmp * Math.sin(rise * Math.PI * 0.65);
    rz = Math.sin(u * Math.PI) * swayAmp * 0.25;
    earPitchL = lerp(-0.08, cfg.earPitch ?? 0.26, rise);
    earPitchR = lerp(-0.08, cfg.earPitch ?? 0.26, rise);
    earBendL = lerp(0.04, cfg.earBendL ?? -0.12, rise);
    earBendR = lerp(0.04, cfg.earBendR ?? -0.12, rise);
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.18) * 0.6;
    expr = u > 0.45 ? baseExpr : "watch";
    stage = "arch_rise";
    stageLabel = "Stretch 緩慢向上前拱拉長";
  } else if (localT < gatherDur + riseDur + holdSec) {
    const u = (localT - gatherDur - riseDur) / holdSec;
    const micro = Math.sin(u * holdSec * 34.0);
    const microR = Math.sin(u * holdSec * 34.0 + 1.15);
    const env = 0.72 + 0.28 * Math.sin(u * Math.PI);
    py = liftAmp * (1.0 + 0.12 * Math.sin(u * Math.PI));
    sy = 1 + airStr * (1.04 + 0.04 * Math.sin(u * Math.PI)) + micro * trembleAmp * 0.25;
    rx = archAmp * 0.96 + micro * trembleAmp * 0.32;
    rz = micro * trembleAmp * 0.58 * env;
    earPitchL = (cfg.earPitch ?? 0.26) + 0.06 + micro * trembleAmp * 2.1 * env;
    earPitchR = (cfg.earPitch ?? 0.26) + 0.06 + microR * trembleAmp * 2.1 * env;
    earBendL = (cfg.earBendL ?? -0.12) + micro * trembleAmp * 1.3;
    earBendR = (cfg.earBendR ?? -0.12) - microR * trembleAmp * 1.3;
    tailWag = micro * (cfg.tailWag ?? 0.18) * 0.85;
    expr = baseExpr;
    stage = "peak_tremble";
    stageLabel = "Stretch 頂點直耳微顫抖";
  } else if (localT < gatherDur + riseDur + holdSec + recoilDur) {
    const u = (localT - gatherDur - riseDur - holdSec) / recoilDur;
    if (u < 0.45) {
      const k = u / 0.45;
      const drop = smooth01(k);
      py = liftAmp * (1 - drop);
      sy = lerp(1 + airStr, 1 - landSq, drop);
      rx = lerp(archAmp * 0.92, 0.05, drop);
      rz = 0;
      earPitchL = lerp(cfg.earPitch ?? 0.26, -0.28, drop);
      earPitchR = lerp(cfg.earPitch ?? 0.26, -0.28, drop);
      earBendL = lerp(cfg.earBendL ?? -0.12, 0.14, drop);
      earBendR = lerp(cfg.earBendR ?? -0.12, 0.14, drop);
      expr = k < 0.4 ? baseExpr : "blink";
      stage = "relax_recoil";
      stageLabel = "Stretch 放鬆回彈落地";
    } else {
      const v = (u - 0.45) / 0.55;
      const damp = Math.exp(-v * 3.0);
      const bounce = -Math.cos(v * Math.PI * 1.8) * damp;
      const shake = Math.sin(v * Math.PI * 5.0) * damp;
      py = 0;
      sy = 1 + bounce * landSq * (0.45 + recoil * 0.48);
      rx = 0.03 * (1 - v);
      rz = shake * (Math.abs(swayAmp) + 0.085);
      earPitchL = -0.16 * damp + shake * earAmp * 0.52;
      earPitchR = -0.16 * damp - shake * earAmp * 0.52;
      earBendL = 0.10 * damp + shake * earAmp * 0.45;
      earBendR = 0.10 * damp - shake * earAmp * 0.45;
      tailWag = shake * (cfg.tailWag ?? 0.18) * 1.8;
      expr = v < 0.35 ? "blink" : "watch";
      stage = "shake_settle";
      stageLabel = "Stretch 回彈小抖恢復站姿";
    }
  } else {
    const u = (localT - gatherDur - riseDur - holdSec - recoilDur) / pauseDur;
    py = 0;
    sy = 1 + Math.sin(u * Math.PI * 2) * 0.022;
    rx = 0.015;
    rz = Math.sin(u * Math.PI) * 0.015;
    earPitchL = 0.02;
    earPitchR = 0.02;
    earBendL = 0;
    earBendR = 0;
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.18) * 0.4;
    expr = "watch";
    stage = "stand_settle";
    stageLabel = "Stretch 神清氣爽恢復站姿";
  }

  sy = clamp(sy, 0.72, 1.38);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py,
    sx,
    sy,
    sz,
    rx,
    rz,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr,
    stage,
    stageLabel,
    refHopHeight: Math.max(0.08, liftAmp || 0.08)
  };
}



export function evaluateWanderCycle(t, cfg, opts = {}) {
  const hopCount = clamp(Math.round(cfg.burstCount ?? 3), 1, 5);
  const f = clamp(cfg.hopFreq ?? 1.95, 0.5, 4.0);
  const turnSpeed = clamp(cfg.turnSpeed ?? 1.65, 0.5, 4.5);
  const lookAmp = clamp(cfg.wanderLookAmp ?? 0.36, 0.05, 0.85);
  const pauseDur = clamp(cfg.pauseSec ?? 1.15, 0.2, 3.5);
  const hopDur = 1 / f;
  const turnDur = clamp(0.68 / Math.max(0.65, turnSpeed / 1.65), 0.28, 0.95);
  const hopsTotalDur = hopCount * hopDur;
  const settleDur = 0.36;
  const totalDur = turnDur + hopsTotalDur + settleDur + pauseDur;

  const rawElapsed = t - (opts.replayOrigin || 0);
  const cycleIndex = opts.phase !== undefined ? 0 : Math.floor(Math.max(0, rawElapsed) / totalDur);
  const dirSign = cycleIndex % 2 === 0 ? 1 : -1;
  const targetYawOffset = dirSign * Math.min(0.65, lookAmp * 1.15);

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : ((rawElapsed % totalDur) + totalDur) % totalDur;

  const antSq = clamp(cfg.anticipationSquash ?? 0.13, 0, 0.38);
  const landSq = clamp(cfg.landingSquash ?? 0.17, 0, 0.40);
  const recoil = clamp(cfg.landingRecoil ?? 0.34, 0, 1.0);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.22, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.16, 0, 0.35);
  const swayAmp = clamp(cfg.bodyTilt ?? 0.075, -0.35, 0.35);
  const breathAmp = clamp(cfg.breathAmp ?? 0.028, 0, 0.12);
  const baseExpr = cfg.expr || "watch";

  let py = 0;
  let sx = 1;
  let sy = 1;
  let sz = 1;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let earPitchL = cfg.earPitch ?? -0.06;
  let earPitchR = cfg.earPitch ?? -0.06;
  let earBendL = cfg.earBendL ?? 0;
  let earBendR = cfg.earBendR ?? 0;
  let tailWag = 0;
  let expr = baseExpr;
  let stage = "pick_turn";
  let stageLabel = "Wander 選點平滑轉身";
  let refHopHeight = Math.max(0.10, cfg.hopHeight || 0.17);
  let sprawlBoost = 0;

  if (opts.wanderPhase === "look") {
    const u = ((t * 0.85) % 1 + 1) % 1;
    const scan = Math.sin(u * Math.PI * 2);
    const earLead = Math.sin(u * Math.PI * 2 - earLag * 5.0);
    py = 0;
    sy = 1 + Math.sin(u * Math.PI * 4) * breathAmp;
    sx = 1 / Math.sqrt(sy);
    sz = sx;
    rx = 0.04 + Math.abs(scan) * 0.03;
    rz = scan * swayAmp * 0.85;
    spin = scan * lookAmp;
    earPitchL = 0.08 + Math.max(0, earLead) * earAmp * 0.72;
    earPitchR = 0.08 + Math.max(0, -earLead) * earAmp * 0.72;
    earBendL = (cfg.earBendL ?? 0) + scan * earAmp * 0.38;
    earBendR = (cfg.earBendR ?? 0) - scan * earAmp * 0.38;
    tailWag = Math.sin(u * Math.PI * 4) * (cfg.tailWag ?? 0.18) * 0.7;
    expr = u > 0.44 && u < 0.52 ? "blink" : baseExpr;
    stage = "curious_look";
    stageLabel = "Wander 抵達好奇停頓張望";
    return {
      py, sx, sy, sz, rx, rz, spin,
      earPitchL, earPitchR, earBendL, earBendR,
      tailWag, expr, stage, stageLabel, refHopHeight, sprawlBoost
    };
  }

  if (localT < turnDur) {
    const u = localT / turnDur;
    const ease = smooth01(u);
    const squat = Math.sin(u * Math.PI);
    py = 0;
    sy = 1 - antSq * 0.45 * squat;
    sx = 1 / Math.sqrt(sy);
    sz = sx;
    rx = (cfg.tiltX ?? 0.06) * 0.65 * ease + 0.04 * squat;
    rz = dirSign * swayAmp * 0.55 * squat;
    spin = lerp(0, targetYawOffset, ease);
    earPitchL = 0.06 + squat * earAmp * 0.42;
    earPitchR = 0.06 - squat * earAmp * 0.18;
    earBendL = (cfg.earBendL ?? 0) + dirSign * earLag * 0.65 * squat;
    earBendR = (cfg.earBendR ?? 0) - dirSign * earLag * 0.45 * squat;
    tailWag = Math.sin(u * Math.PI * 2) * (cfg.tailWag ?? 0.18) * 0.7;
    expr = baseExpr;
    stage = "pick_turn";
    stageLabel = "Wander 選點平滑轉身";
  } else if (localT < turnDur + hopsTotalDur) {
    const hopElapsed = localT - turnDur;
    const hopIdx = Math.min(hopCount - 1, Math.floor(hopElapsed / hopDur));
    const hopLocalPhase = (hopElapsed - hopIdx * hopDur) / hopDur;
    const hop = evaluateHopCycle(hopLocalPhase, cfg, 0.5);
    const altSign = hopIdx % 2 === 0 ? dirSign : -dirSign;
    py = hop.py;
    sx = hop.sx;
    sy = hop.sy;
    sz = hop.sz;
    rx = (cfg.tiltX ?? 0.06) + hop.rxOffset;
    rz = Math.sin(hopLocalPhase * Math.PI * 2) * swayAmp * altSign;
    spin = targetYawOffset + Math.sin(hopLocalPhase * Math.PI) * 0.06 * altSign;
    earPitchL = (cfg.earPitch ?? -0.06) + hop.earPitchDelta + altSign * 0.04;
    earPitchR = (cfg.earPitch ?? -0.06) + hop.earPitchDelta - altSign * 0.04;
    earBendL = (cfg.earBendL ?? 0) + hop.earFlapDelta;
    earBendR = (cfg.earBendR ?? 0) + hop.earFlapDelta;
    tailWag = Math.sin(hopLocalPhase * Math.PI * 2) * (cfg.tailWag ?? 0.18) * 1.25;
    expr = baseExpr;
    stage = "light_hops";
    stageLabel = `Wander 輕快小碎跳 (${hopIdx + 1}/${hopCount})`;
    refHopHeight = hop.refHopHeight;
  } else if (localT < turnDur + hopsTotalDur + settleDur) {
    const u = (localT - turnDur - hopsTotalDur) / settleDur;
    const damp = Math.exp(-u * 3.8);
    const osc = -Math.cos(u * Math.PI * 2.2) * damp;
    py = 0;
    sy = 1 + osc * landSq * (0.42 + recoil * 0.45);
    sx = 1 / Math.sqrt(sy);
    sz = sx;
    rx = lerp(cfg.tiltX ?? 0.06, 0.03, smooth01(u));
    rz = Math.sin(u * Math.PI * 2) * swayAmp * 0.35 * damp;
    spin = lerp(targetYawOffset, targetYawOffset * 0.35, smooth01(u));
    earPitchL = lerp(-0.14, 0.08, smooth01(u)) + osc * earAmp * 0.3;
    earPitchR = lerp(-0.14, 0.08, smooth01(u)) + osc * earAmp * 0.3;
    earBendL = (cfg.earBendL ?? 0) + 0.08 * damp;
    earBendR = (cfg.earBendR ?? 0) + 0.08 * damp;
    tailWag = Math.sin(u * Math.PI * 3) * (cfg.tailWag ?? 0.18) * damp;
    expr = baseExpr;
    stage = "arrive_settle";
    stageLabel = "Wander 抵達緩衝停住";
  } else {
    const u = (localT - turnDur - hopsTotalDur - settleDur) / pauseDur;
    const scan = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
    const earLead = Math.sin(u * Math.PI * 2 - earLag * 4.5);
    py = 0;
    sy = 1 + Math.sin(u * Math.PI * 4) * breathAmp;
    sx = 1 / Math.sqrt(sy);
    sz = sx;
    rx = 0.035 + Math.abs(scan) * 0.04;
    rz = scan * swayAmp * 0.92;
    spin = lerp(targetYawOffset * 0.35, 0, clamp(u * 2.2, 0, 1)) + scan * lookAmp;
    earPitchL = 0.10 + Math.max(0, earLead) * earAmp * 0.85;
    earPitchR = 0.10 + Math.max(0, -earLead) * earAmp * 0.85;
    earBendL = (cfg.earBendL ?? 0) + scan * earAmp * 0.44;
    earBendR = (cfg.earBendR ?? 0) - scan * earAmp * 0.44;
    tailWag = Math.sin(u * Math.PI * 4) * (cfg.tailWag ?? 0.18) * 0.75;
    expr = u > 0.46 && u < 0.56 ? "blink" : baseExpr;
    stage = "curious_look";
    stageLabel = "Wander 抵達好奇停頓張望";
  }

  sy = clamp(sy, 0.72, 1.38);
  sx = 1 / Math.sqrt(sy);
  sz = sx;

  return {
    py, sx, sy, sz, rx, rz, spin,
    earPitchL, earPitchR, earBendL, earBendR,
    tailWag, expr, stage, stageLabel, refHopHeight, sprawlBoost
  };
}

export function evaluateShakeBodyCycle(t, cfg, opts = {}) {
  const shakeFreq = clamp(cfg.hopFreq ?? 16.0, 6.0, 26.0);
  const holdDur = clamp(cfg.exprHoldSec ?? 0.92, 0.35, 2.5);
  const pauseDur = clamp(cfg.pauseSec ?? 0.65, 0.15, 3.0);
  const crouchDur = 0.34;
  const rampDur = 0.24;
  const decayDur = 0.48;
  const perkDur = 0.42;
  const totalDur = crouchDur + rampDur + holdDur + decayDur + perkDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const antSq = clamp(cfg.anticipationSquash ?? 0.15, 0, 0.38);
  const airStr = clamp(cfg.airStretch ?? 0.08, 0, 0.35);
  const landSq = clamp(cfg.landingSquash ?? 0.12, 0, 0.35);
  const twistAmp = clamp(cfg.shakeTwist ?? cfg.spinSpeed ?? 0.42, 0.06, 0.85);
  const tiltAmp = clamp(cfg.bodyTilt ?? 0.20, -0.35, 0.35);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.42, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.22, 0, 0.35);
  const tailAmp = clamp(cfg.tailWag ?? 0.38, 0, 0.45);
  const liftAmp = clamp(cfg.hopHeight ?? 0.028, 0, 0.14);
  const baseExpr = cfg.expr || "pet_lv2";
  const omega = shakeFreq * 2.15;
  const earPhaseLag = 0.65 + earLag * 5.2;
  const tailPhaseLag = 0.95 + earLag * 6.4;

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let earPitchL = 0;
  let earPitchR = 0;
  let earBendL = 0;
  let earBendR = 0;
  let tailWag = 0;
  let bellSwing = 0;
  let expr = "watch";
  let stage = "gather_crouch";
  let stageLabel = "Shake 蓄力微蹲";
  let sprawlBoost = 0;

  if (localT < crouchDur) {
    const u = localT / crouchDur;
    const sq = smooth01(u);
    py = 0;
    sy = 1 - antSq * sq;
    rx = (cfg.tiltX ?? 0.08) * 1.15 * sq;
    rz = 0;
    spin = 0;
    earPitchL = -0.26 * sq;
    earPitchR = -0.26 * sq;
    earBendL = 0.14 * sq;
    earBendR = 0.14 * sq;
    tailWag = 0;
    expr = u > 0.35 ? "blink" : "watch";
    stage = "gather_crouch";
    stageLabel = "Shake 蓄力微蹲";
    sprawlBoost = 0.06 * sq;
  } else if (localT < crouchDur + rampDur) {
    const u = (localT - crouchDur) / rampDur;
    const env = smooth01(u);
    const st = localT - crouchDur;
    const bodyWave = Math.sin(st * omega);
    const earWave = Math.sin(st * omega - earPhaseLag);
    const tailWave = Math.sin(st * omega - tailPhaseLag);
    py = Math.abs(bodyWave) * liftAmp * env;
    sy = lerp(1 - antSq, 1 - landSq * 0.45, env) + Math.abs(bodyWave) * 0.025 * env;
    rx = (cfg.tiltX ?? 0.08) * (1.15 - 0.35 * env);
    spin = bodyWave * twistAmp * env;
    rz = Math.sin(st * omega - 0.32) * tiltAmp * env;
    earPitchL = lerp(-0.26, -0.06, env) + earWave * earAmp * 0.72 * env;
    earPitchR = lerp(-0.26, -0.06, env) - earWave * earAmp * 0.72 * env;
    earBendL = (cfg.earBendL ?? 0.18) * env + earWave * earAmp * 1.25 * env;
    earBendR = (cfg.earBendR ?? 0.18) * env - earWave * earAmp * 1.25 * env;
    tailWag = tailWave * tailAmp * 2.1 * env;
    bellSwing = bodyWave * 0.24 * env;
    expr = baseExpr;
    stage = "shake_ramp";
    stageLabel = "Shake 縱軸高頻加速甩動";
  } else if (localT < crouchDur + rampDur + holdDur) {
    const st = localT - crouchDur;
    const bodyWave = Math.sin(st * omega);
    const earWave = Math.sin(st * omega - earPhaseLag);
    const tailWave = Math.sin(st * omega - tailPhaseLag);
    py = Math.abs(bodyWave) * liftAmp;
    sy = 1 - landSq * 0.40 + Math.abs(bodyWave) * 0.032;
    rx = (cfg.tiltX ?? 0.08) * 0.80 + Math.cos(st * omega * 0.5) * 0.03;
    spin = bodyWave * twistAmp;
    rz = Math.sin(st * omega - 0.35) * tiltAmp;
    earPitchL = -0.08 + earWave * earAmp * 0.92;
    earPitchR = -0.08 - earWave * earAmp * 0.92;
    earBendL = (cfg.earBendL ?? 0.18) + earWave * earAmp * 1.48;
    earBendR = (cfg.earBendR ?? 0.18) - earWave * earAmp * 1.48;
    tailWag = tailWave * tailAmp * 2.45;
    bellSwing = bodyWave * 0.28;
    expr = baseExpr;
    stage = "shake_peak";
    stageLabel = "Shake 全速抖毛・雙耳尾巴甩動慣性";
  } else if (localT < crouchDur + rampDur + holdDur + decayDur) {
    const u = (localT - crouchDur - rampDur - holdDur) / decayDur;
    const st = localT - crouchDur;
    const bodyDamp = Math.exp(-u * 4.2);
    const earDamp = Math.exp(-u * 2.4);
    const tailDamp = Math.exp(-u * 2.1);
    const bodyWave = Math.sin(st * omega * (1 - u * 0.22));
    const earWave = Math.sin(st * omega * (1 - u * 0.18) - earPhaseLag);
    const tailWave = Math.sin(st * omega * (1 - u * 0.18) - tailPhaseLag);
    py = Math.abs(bodyWave) * liftAmp * bodyDamp;
    sy = 1 - landSq * 0.35 * bodyDamp;
    rx = (cfg.tiltX ?? 0.08) * 0.75 * bodyDamp;
    spin = bodyWave * twistAmp * bodyDamp;
    rz = Math.sin(st * omega - 0.35) * tiltAmp * bodyDamp;
    earPitchL = lerp(-0.08, 0.06, u) + earWave * earAmp * 0.85 * earDamp;
    earPitchR = lerp(-0.08, 0.06, u) - earWave * earAmp * 0.85 * earDamp;
    earBendL = (cfg.earBendL ?? 0.18) * earDamp + earWave * earAmp * 1.25 * earDamp;
    earBendR = (cfg.earBendR ?? 0.18) * earDamp - earWave * earAmp * 1.25 * earDamp;
    tailWag = tailWave * tailAmp * 2.2 * tailDamp;
    bellSwing = bodyWave * 0.22 * bodyDamp;
    expr = u < 0.45 ? baseExpr : "blink";
    stage = "shake_decay";
    stageLabel = "Shake 減速平復・慣性餘韻";
  } else if (localT < crouchDur + rampDur + holdDur + decayDur + perkDur) {
    const u = (localT - crouchDur - rampDur - holdDur - decayDur) / perkDur;
    const pop = Math.sin(u * Math.PI);
    const targetPerk = clamp(cfg.earPitch ?? 0.22, -0.2, 0.4);
    py = liftAmp * 0.55 * pop;
    sy = 1 + airStr * pop;
    rx = -0.05 * pop;
    rz = 0;
    spin = 0;
    earPitchL = lerp(0.06, targetPerk, smooth01(Math.min(1, u * 1.4)));
    earPitchR = lerp(0.06, targetPerk, smooth01(Math.min(1, u * 1.4)));
    earBendL = lerp(0.04, -0.08, smooth01(u));
    earBendR = lerp(0.04, -0.08, smooth01(u));
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.35;
    expr = u < 0.22 ? "blink" : "watch";
    stage = "perk_up";
    stageLabel = "Shake 豎起耳朵神清氣爽";
  } else {
    const u = (localT - crouchDur - rampDur - holdDur - decayDur - perkDur) / pauseDur;
    const targetPerk = clamp(cfg.earPitch ?? 0.22, -0.2, 0.4);
    py = 0;
    sy = 1 + Math.sin(u * Math.PI * 2) * 0.02;
    rx = 0.01;
    rz = 0;
    spin = 0;
    earPitchL = lerp(targetPerk, 0.04, smooth01(u));
    earPitchR = lerp(targetPerk, 0.04, smooth01(u));
    earBendL = lerp(-0.08, 0, smooth01(u));
    earBendR = lerp(-0.08, 0, smooth01(u));
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.22;
    expr = "watch";
    stage = "calm_rest";
    stageLabel = "Shake 平復待機";
  }

  sy = clamp(sy, 0.74, 1.28);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py, sx, sy, sz, rx, rz, spin,
    earPitchL, earPitchR, earBendL, earBendR,
    tailWag, bellSwing, expr, stage, stageLabel,
    refHopHeight: Math.max(0.08, liftAmp || 0.08),
    sprawlBoost
  };
}

export function evaluateSniffCycle(t, cfg, opts = {}) {
  const sniffFreq = clamp(cfg.hopFreq ?? 7.2, 2.5, 14.0);
  const rateMul = sniffFreq / 7.2;
  const leanDur = 0.42;
  const sniffLeftDur = clamp(0.82 / Math.max(0.5, rateMul), 0.38, 1.4);
  const sweepDur = 0.36;
  const sniffRightDur = sniffLeftDur;
  const liftDur = 0.42;
  const pauseDur = clamp(cfg.pauseSec ?? 0.55, 0.15, 3.0);
  const totalDur = leanDur + sniffLeftDur + sweepDur + sniffRightDur + liftDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const leanPitch = clamp(cfg.tiltX ?? 0.30, 0.08, 0.45);
  const yawAmp = clamp(cfg.sniffYawAmp ?? cfg.spinSpeed ?? 0.34, 0.06, 0.75);
  const twitchAmp = clamp(cfg.sniffTwitch ?? 0.075, 0.01, 0.18);
  const lowSq = clamp(cfg.landingSquash ?? 0.09, 0, 0.30);
  const earFwd = clamp(cfg.earPitch ?? 0.26, -0.2, 0.45);
  const earBendBaseL = clamp(cfg.earBendL ?? -0.10, -0.4, 0.5);
  const earBendBaseR = clamp(cfg.earBendR ?? -0.10, -0.4, 0.5);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.18, 0, 0.85);
  const swayAmp = clamp(cfg.bodyTilt ?? 0.045, -0.35, 0.35);
  const tailAmp = clamp(cfg.tailWag ?? 0.20, 0, 0.45);
  const baseExpr = cfg.expr || "sniff";

  let py = 0;
  let sy = 1;
  let noseStretch = 0;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let earPitchL = earFwd;
  let earPitchR = earFwd;
  let earBendL = earBendBaseL;
  let earBendR = earBendBaseR;
  let tailWag = 0;
  let expr = baseExpr;
  let stage = "lean_down";
  let stageLabel = "Sniff 低頭前傾警戒";
  let sprawlBoost = 0;

  if (localT < leanDur) {
    const u = localT / leanDur;
    const ease = smooth01(u);
    sy = 1 - lowSq * ease;
    rx = leanPitch * ease;
    rz = swayAmp * 0.4 * ease;
    spin = yawAmp * ease;
    earPitchL = lerp(0.04, earFwd, ease);
    earPitchR = lerp(0.04, earFwd, ease);
    earBendL = lerp(0, earBendBaseL, ease);
    earBendR = lerp(0, earBendBaseR, ease);
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.5;
    expr = u > 0.3 ? baseExpr : "watch";
    stage = "lean_down";
    stageLabel = "Sniff 低頭前傾壓低・雙耳前傾";
    sprawlBoost = 0.05 * ease;
  } else if (localT < leanDur + sniffLeftDur) {
    const u = (localT - leanDur) / sniffLeftDur;
    const doubleSniff = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2)), 2);
    const microFlutter = Math.sin(u * Math.PI * 8) * 0.22 * doubleSniff;
    const pulse = doubleSniff + microFlutter;
    sy = 1 - lowSq - twitchAmp * 0.34 * pulse;
    noseStretch = twitchAmp * 0.65 * pulse;
    rx = leanPitch - twitchAmp * 1.15 * pulse;
    rz = swayAmp * 0.75 + twitchAmp * 0.25 * pulse;
    spin = yawAmp + Math.sin(u * Math.PI * 2) * 0.045;
    earPitchL = earFwd + 0.08 + pulse * earAmp * 0.58;
    earPitchR = earFwd + 0.04 + pulse * earAmp * 0.42;
    earBendL = earBendBaseL - pulse * earAmp * 0.28;
    earBendR = earBendBaseR + pulse * earAmp * 0.16;
    tailWag = Math.sin(u * Math.PI * 6) * tailAmp * 0.95;
    expr = baseExpr;
    stage = "sniff_left";
    stageLabel = u < 0.5 ? "Sniff 左看嗅聞 (1/2)" : "Sniff 左看嗅聞 (2/2)";
    sprawlBoost = 0.06;
  } else if (localT < leanDur + sniffLeftDur + sweepDur) {
    const u = (localT - leanDur - sniffLeftDur) / sweepDur;
    const ease = smooth01(u);
    sy = 1 - lowSq * (1 - 0.18 * Math.sin(u * Math.PI));
    rx = leanPitch * (0.94 + 0.06 * Math.cos(u * Math.PI * 2));
    rz = lerp(swayAmp * 0.75, -swayAmp * 0.75, ease);
    spin = lerp(yawAmp, -yawAmp, ease);
    earPitchL = earFwd + 0.05;
    earPitchR = earFwd + 0.05;
    earBendL = earBendBaseL;
    earBendR = earBendBaseR;
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.65;
    expr = baseExpr;
    stage = "turn_right";
    stageLabel = "Sniff 低姿轉向右側探索";
    sprawlBoost = 0.05;
  } else if (localT < leanDur + sniffLeftDur + sweepDur + sniffRightDur) {
    const u = (localT - leanDur - sniffLeftDur - sweepDur) / sniffRightDur;
    const doubleSniff = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2)), 2);
    const microFlutter = Math.sin(u * Math.PI * 8) * 0.22 * doubleSniff;
    const pulse = doubleSniff + microFlutter;
    sy = 1 - lowSq - twitchAmp * 0.34 * pulse;
    noseStretch = twitchAmp * 0.65 * pulse;
    rx = leanPitch - twitchAmp * 1.15 * pulse;
    rz = -swayAmp * 0.75 - twitchAmp * 0.25 * pulse;
    spin = -yawAmp - Math.sin(u * Math.PI * 2) * 0.045;
    earPitchL = earFwd + 0.04 + pulse * earAmp * 0.42;
    earPitchR = earFwd + 0.08 + pulse * earAmp * 0.58;
    earBendL = earBendBaseL + pulse * earAmp * 0.16;
    earBendR = earBendBaseR - pulse * earAmp * 0.28;
    tailWag = Math.sin(u * Math.PI * 6) * tailAmp * 0.95;
    expr = baseExpr;
    stage = "sniff_right";
    stageLabel = u < 0.5 ? "Sniff 右看嗅聞 (1/2)" : "Sniff 右看嗅聞 (2/2)";
    sprawlBoost = 0.06;
  } else if (localT < leanDur + sniffLeftDur + sweepDur + sniffRightDur + liftDur) {
    const u = (localT - leanDur - sniffLeftDur - sweepDur - sniffRightDur) / liftDur;
    const ease = smooth01(u);
    sy = lerp(1 - lowSq, 1.0, ease);
    rx = lerp(leanPitch, 0.04, ease);
    rz = lerp(-swayAmp * 0.75, 0, ease);
    spin = lerp(-yawAmp, 0, ease);
    earPitchL = lerp(earFwd + 0.05, 0.12, ease);
    earPitchR = lerp(earFwd + 0.05, 0.12, ease);
    earBendL = lerp(earBendBaseL, 0, ease);
    earBendR = lerp(earBendBaseR, 0, ease);
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.4;
    expr = u > 0.35 && u < 0.65 ? "blink" : "watch";
    stage = "lift_reset";
    stageLabel = "Sniff 抬頭警戒回正";
    sprawlBoost = 0.05 * (1 - ease);
  } else {
    const u = (localT - leanDur - sniffLeftDur - sweepDur - sniffRightDur - liftDur) / pauseDur;
    sy = 1 + Math.sin(u * Math.PI * 2) * (cfg.breathAmp ?? 0.024);
    rx = 0.04;
    rz = 0;
    spin = 0;
    earPitchL = 0.12;
    earPitchR = 0.12;
    earBendL = 0;
    earBendR = 0;
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.3;
    expr = "watch";
    stage = "alert_pause";
    stageLabel = "Sniff 警戒確認停頓";
  }

  sy = clamp(sy, 0.78, 1.18);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial * (1 - noseStretch * 0.35);
  const sz = radial * (1 + noseStretch);

  return {
    py, sx, sy, sz, rx, rz, spin,
    earPitchL, earPitchR, earBendL, earBendR,
    tailWag, expr, stage, stageLabel,
    refHopHeight: 0.10,
    sprawlBoost
  };
}


export function evaluatePlaySpinCycle(t, cfg, opts = {}) {
  const rateMul = clamp((cfg.hopFreq ?? 1.35) / 1.35, 0.4, 2.6);
  const turns = clamp(Math.round(cfg.spinTurns ?? 1), 1, 3);
  const windupDur = 0.28 / rateMul;
  const airDur = (0.76 + (turns - 1) * 0.26) / rateMul;
  const landDur = 0.38 / rateMul;
  const pauseDur = clamp(cfg.pauseSec ?? 0.72, 0.12, 3.5);
  const totalDur = windupDur + airDur + landDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const hopH = clamp(cfg.hopHeight ?? 0.24, 0.02, 0.65);
  const antSq = clamp(cfg.anticipationSquash ?? 0.15, 0, 0.40);
  const airStr = clamp(cfg.airStretch ?? 0.16, 0, 0.42);
  const landSq = clamp(cfg.landingSquash ?? 0.20, 0, 0.42);
  const recoil = clamp(cfg.landingRecoil ?? 0.42, 0, 1.0);
  const earCent = clamp(cfg.earCentrifugal ?? 0.34, 0.04, 0.65);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.28, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.18, 0, 0.35);
  const tiltAmp = clamp(cfg.bodyTilt ?? 0.08, -0.35, 0.35);
  const tailAmp = clamp(cfg.tailWag ?? 0.32, 0, 0.45);
  const baseEarPitch = clamp(cfg.earPitch ?? -0.20, -0.6, 0.35);
  const baseEarBendL = clamp(cfg.earBendL ?? 0.06, -0.4, 0.6);
  const baseEarBendR = clamp(cfg.earBendR ?? 0.06, -0.4, 0.6);
  const baseExpr = cfg.expr || "pet_lv2";
  const totalAngle = Math.PI * 2 * turns;
  const windupAngle = -0.24;

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let earPitchL = 0;
  let earPitchR = 0;
  let earBendL = baseEarBendL;
  let earBendR = baseEarBendR;
  let tailWag = 0;
  let expr = baseExpr;
  let stage = "windup_crouch";
  let stageLabel = "PlaySpin 蓄力微蹲扭轉";
  let sprawlBoost = 0;

  if (localT < windupDur) {
    const u = localT / windupDur;
    const sq = smooth01(u);
    py = 0;
    sy = 1 - antSq * sq;
    rx = (cfg.tiltX ?? 0.04) * 1.4 * sq + 0.05 * sq;
    rz = -tiltAmp * 0.75 * sq;
    spin = lerp(0, windupAngle, sq);
    earPitchL = lerp(0.04, -0.22, sq);
    earPitchR = lerp(0.04, -0.14, sq);
    earBendL = baseEarBendL + 0.08 * sq;
    earBendR = baseEarBendR - 0.04 * sq;
    tailWag = -tailAmp * 0.6 * sq;
    expr = u > 0.45 ? "pet_lv1" : "watch";
    stage = "windup_crouch";
    stageLabel = "PlaySpin 蓄力微蹲反扭";
    sprawlBoost = 0.08 * sq;
  } else if (localT < windupDur + airDur) {
    const u = (localT - windupDur) / airDur;
    const arc = Math.sin(u * Math.PI);
    const spinEase = u < 0.5
      ? 2 * u * u
      : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const angVel = 4 * (u < 0.5 ? u : (1 - u));
    const centrifugal = Math.pow(clamp(angVel, 0, 1), 0.85);
    const stretchEnv = Math.sin(u * Math.PI);
    py = hopH * Math.pow(arc, 0.86);
    sy = 1 + airStr * (0.45 + 0.55 * Math.abs(Math.cos(u * Math.PI))) * stretchEnv;
    rx = lerp(0.06, -0.04, u) + (cfg.tiltX ?? 0.04) * 0.4;
    rz = Math.sin(u * Math.PI * 2 * turns) * tiltAmp * 0.85;
    spin = lerp(windupAngle, totalAngle + 0.14, spinEase);
    const lagPitch = baseEarPitch - earLag * 0.95 * centrifugal;
    earPitchL = lagPitch - 0.05 * centrifugal;
    earPitchR = lagPitch + 0.03 * centrifugal;
    earBendL = baseEarBendL + (earCent + earAmp * 0.35) * centrifugal;
    earBendR = baseEarBendR + (earCent + earAmp * 0.35) * centrifugal;
    tailWag = tailAmp * (1.2 + 0.8 * centrifugal) * Math.sin(u * Math.PI * 3 * turns);
    expr = baseExpr;
    if (u < 0.34) {
      stage = "launch_spin";
      stageLabel = `PlaySpin 起跳加速旋轉 (${turns} 圈)`;
    } else if (u < 0.72) {
      stage = "apex_centrifugal";
      stageLabel = `PlaySpin 最高點離心展耳 (${turns} 圈)`;
    } else {
      stage = "descent_spin";
      stageLabel = "PlaySpin 空中收尾準備落地";
    }
  } else if (localT < windupDur + airDur + landDur) {
    const u = (localT - windupDur - airDur) / landDur;
    const damp = Math.exp(-u * 4.2);
    const impact = Math.sin(Math.min(1, u * 2.6) * Math.PI);
    const osc = -Math.cos(u * Math.PI * 2.4) * damp;
    py = 0;
    sy = 1 - landSq * impact + osc * landSq * recoil * 0.55;
    rx = 0.08 * impact + (cfg.tiltX ?? 0.04) * damp;
    rz = Math.sin(u * Math.PI * 2.2) * tiltAmp * 0.7 * damp;
    const overshoot = 0.14 * Math.cos(u * Math.PI * 1.5) * Math.exp(-u * 3.6);
    spin = totalAngle + overshoot;
    earPitchL = lerp(baseEarPitch, 0.14, smooth01(u)) + osc * earAmp * 0.65;
    earPitchR = lerp(baseEarPitch, 0.14, smooth01(u)) + osc * earAmp * 0.65;
    earBendL = baseEarBendL + earCent * 0.6 * damp + Math.max(0, -osc) * 0.16;
    earBendR = baseEarBendR + earCent * 0.6 * damp + Math.max(0, -osc) * 0.16;
    tailWag = Math.sin(u * Math.PI * 3) * tailAmp * 0.9 * damp;
    expr = baseExpr;
    stage = "land_squash";
    stageLabel = "PlaySpin 落地重量感壓扁緩衝";
    sprawlBoost = 0.12 * impact;
  } else {
    const u = (localT - windupDur - airDur - landDur) / pauseDur;
    const damp = Math.exp(-u * 3.0);
    const breath = Math.sin(u * Math.PI * 2) * (cfg.breathAmp ?? 0.032);
    py = 0;
    sy = 1 + breath;
    rx = 0.02 * damp;
    rz = Math.sin(u * Math.PI * 2) * tiltAmp * 0.25 * damp;
    spin = totalAngle;
    earPitchL = lerp(0.14, 0.04, smooth01(u));
    earPitchR = lerp(0.14, 0.04, smooth01(u));
    earBendL = lerp(baseEarBendL + 0.04, 0, smooth01(u));
    earBendR = lerp(baseEarBendR + 0.04, 0, smooth01(u));
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.45;
    const holdRatio = clamp((cfg.exprHoldSec ?? 1.25) / Math.max(0.4, totalDur), 0.18, 0.92);
    expr = u < holdRatio * 0.55 ? baseExpr : (u > 0.62 && u < 0.72 ? "blink" : "watch");
    stage = "settle_afterglow";
    stageLabel = "PlaySpin 餘韻微晃停住";
  }

  sy = clamp(sy, 0.66, 1.38);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py, sx, sy, sz, rx, rz, spin,
    earPitchL, earPitchR, earBendL, earBendR,
    tailWag, expr, stage, stageLabel,
    refHopHeight: Math.max(0.10, hopH),
    sprawlBoost
  };
}

export function evaluateHumCycle(t, cfg, opts = {}) {
  const tempo = clamp(cfg.hopFreq ?? 2.2, 0.6, 5.5);
  const beatDur = 1 / tempo;
  const phraseDur = beatDur * 4;
  const pauseDur = clamp(cfg.pauseSec ?? 0.22, 0.0, 2.5);
  const totalDur = phraseDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const bounceH = clamp((cfg.humBeatBounce ?? 0.065) + (cfg.hopHeight ?? 0.055) * 0.45, 0, 0.24);
  const swayAmp = clamp(cfg.bodyTilt ?? 0.16, -0.35, 0.35);
  const earAlt = clamp(cfg.earAltBounce ?? 0.28, 0, 0.65);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.22, 0, 0.85);
  const earLag = clamp(cfg.earLag ?? 0.14, 0, 0.35);
  const antSq = clamp(cfg.anticipationSquash ?? 0.06, 0, 0.25);
  const airStr = clamp(cfg.airStretch ?? 0.07, 0, 0.25);
  const landSq = clamp(cfg.landingSquash ?? 0.075, 0, 0.25);
  const baseTiltX = clamp(cfg.tiltX ?? -0.04, -0.35, 0.35);
  const baseEarPitch = clamp(cfg.earPitch ?? 0.05, -0.4, 0.4);
  const baseEarBendL = clamp(cfg.earBendL ?? 0.08, -0.4, 0.5);
  const baseEarBendR = clamp(cfg.earBendR ?? 0.08, -0.4, 0.5);
  const tailAmp = clamp(cfg.tailWag ?? 0.24, 0, 0.45);
  const baseExpr = cfg.expr || "hum";

  let py = 0;
  let sy = 1;
  let rx = baseTiltX;
  let rz = 0;
  let spin = 0;
  let earPitchL = baseEarPitch;
  let earPitchR = baseEarPitch;
  let earBendL = baseEarBendL;
  let earBendR = baseEarBendR;
  let tailWag = 0;
  let expr = baseExpr;
  let stage = "sway_left_beat";
  let stageLabel = "Hum 節拍左搖・左耳彈動 ♪";
  let humBeatPulse = 0;
  let sprawlBoost = 0;

  if (localT < phraseDur) {
    const u = localT / phraseDur;
    const beatAngle = u * Math.PI * 2;
    const sway = Math.sin(beatAngle);
    const beatWave = Math.sin(u * Math.PI * 4);
    const bounce = Math.abs(beatWave);
    const downbeat = Math.pow(Math.max(0, -Math.cos(u * Math.PI * 8)), 1.6);
    const earLagRad = earLag * 4.5;
    const leftPulse = Math.max(0, Math.sin(beatAngle - earLagRad));
    const rightPulse = Math.max(0, -Math.sin(beatAngle - earLagRad));
    const doubleBob = Math.sin(u * Math.PI * 8 - earLagRad * 0.8);

    py = bounceH * Math.pow(bounce, 0.85);
    sy = 1 + airStr * bounce - (antSq * 0.5 + landSq * 0.65) * (1 - bounce);
    rx = baseTiltX - 0.035 * bounce + 0.02 * downbeat;
    rz = sway * swayAmp;
    spin = sway * 0.14;
    earPitchL = baseEarPitch + leftPulse * earAlt * 0.85 + doubleBob * earAmp * 0.28;
    earPitchR = baseEarPitch + rightPulse * earAlt * 0.85 - doubleBob * earAmp * 0.28;
    earBendL = baseEarBendL + leftPulse * earAlt * 0.72 - rightPulse * earAlt * 0.25;
    earBendR = baseEarBendR + rightPulse * earAlt * 0.72 - leftPulse * earAlt * 0.25;
    tailWag = Math.sin(u * Math.PI * 4) * tailAmp * 1.35;
    humBeatPulse = bounce;
    expr = baseExpr;

    if (u < 0.25) {
      stage = "sway_left_beat";
      stageLabel = "Hum 節拍左搖・左耳彈動 ♪";
    } else if (u < 0.5) {
      stage = "upbeat_bounce";
      stageLabel = "Hum 上拍律動・音符飄出 ♪♫";
    } else if (u < 0.75) {
      stage = "sway_right_beat";
      stageLabel = "Hum 節拍右搖・右耳彈動 ♫";
    } else {
      stage = "phrase_flourish";
      stageLabel = "Hum 樂句尾音輕晃回韻 ♪";
    }
  } else {
    const u = (localT - phraseDur) / Math.max(0.001, pauseDur);
    const breath = Math.sin(u * Math.PI) * (cfg.breathAmp ?? 0.030);
    py = 0;
    sy = 1 + breath;
    rx = baseTiltX * 0.6;
    rz = Math.sin(u * Math.PI) * swayAmp * 0.2;
    spin = 0;
    earPitchL = baseEarPitch + 0.04 * Math.sin(u * Math.PI);
    earPitchR = baseEarPitch + 0.04 * Math.sin(u * Math.PI);
    earBendL = baseEarBendL * 0.5;
    earBendR = baseEarBendR * 0.5;
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.45;
    humBeatPulse = 0.35;
    expr = baseExpr;
    stage = "phrase_flourish";
    stageLabel = "Hum 樂句換氣微笑 ♪";
  }

  sy = clamp(sy, 0.82, 1.24);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py, sx, sy, sz, rx, rz, spin,
    earPitchL, earPitchR, earBendL, earBendR,
    tailWag, expr, stage, stageLabel,
    refHopHeight: Math.max(0.08, bounceH || 0.08),
    sprawlBoost,
    humBeatPulse
  };
}

export function evaluateStartleCycle(t, cfg, opts = {}) {
  const rateMul = clamp((cfg.hopFreq ?? 1.05) / 1.05, 0.45, 2.4);
  const freezeDur = clamp(cfg.startleFreezeSec ?? 0.14, 0.05, 0.45) / rateMul;
  const launchDur = 0.24 / rateMul;
  const apexDur = 0.26 / rateMul;
  const dropLandDur = 0.42 / rateMul;
  const lookDur = 1.15 / rateMul;
  const pauseDur = clamp(cfg.pauseSec ?? 0.75, 0.15, 3.5);
  const totalDur = freezeDur + launchDur + apexDur + dropLandDur + lookDur + pauseDur;

  const localT = opts.phase !== undefined
    ? (((opts.phase % 1) + 1) % 1) * totalDur
    : (((t - (opts.replayOrigin || 0)) % totalDur) + totalDur) % totalDur;

  const hopH = clamp(cfg.hopHeight ?? 0.44, 0.12, 0.75);
  const antSq = clamp(cfg.anticipationSquash ?? 0.14, 0, 0.38);
  const airStr = clamp(cfg.airStretch ?? 0.28, 0, 0.45);
  const landSq = clamp(cfg.landingSquash ?? 0.25, 0, 0.45);
  const recoil = clamp(cfg.landingRecoil ?? 0.48, 0, 1.0);
  const tremble = clamp(cfg.trembleAmp ?? 0.068, 0, 0.15);
  const lookAmp = clamp(cfg.startleLookAmp ?? 0.48, 0.10, 0.85);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.36, 0, 0.85);
  const earStraight = clamp(cfg.earPitch ?? 0.24, -0.2, 0.40);
  const earBendStraightL = clamp(cfg.earBendL ?? -0.14, -0.4, 0.3);
  const earBendStraightR = clamp(cfg.earBendR ?? -0.14, -0.4, 0.3);
  const tiltAmp = clamp(cfg.bodyTilt ?? 0.06, -0.35, 0.35);
  const baseTiltX = clamp(cfg.tiltX ?? -0.09, -0.35, 0.35);
  const tailAmp = clamp(cfg.tailWag ?? 0.26, 0, 0.45);
  const baseExpr = cfg.expr || "startle";

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let earPitchL = 0;
  let earPitchR = 0;
  let earBendL = 0;
  let earBendR = 0;
  let tailWag = 0;
  let expr = baseExpr;
  let stage = "shock_freeze";
  let stageLabel = "Startle 突發驚訝極短定格 !";
  let sprawlBoost = 0;
  let startleBurst = false;

  if (localT < freezeDur) {
    const u = localT / freezeDur;
    const sq = smooth01(u);
    const jolt = Math.sin(u * Math.PI * 6) * tremble * 0.65;
    py = 0;
    sy = 1 - antSq * sq;
    rx = 0.06 * sq;
    rz = jolt;
    spin = jolt * 0.6;
    earPitchL = lerp(0.04, earStraight, sq);
    earPitchR = lerp(0.04, earStraight, sq);
    earBendL = lerp(0, earBendStraightL, sq);
    earBendR = lerp(0, earBendStraightR, sq);
    tailWag = jolt * 2.2;
    expr = baseExpr;
    stage = "shock_freeze";
    stageLabel = "Startle 突發驚訝極短定格 !";
    sprawlBoost = 0.08 * sq;
    startleBurst = true;
  } else if (localT < freezeDur + launchDur) {
    const u = (localT - freezeDur) / launchDur;
    const rise = 1 - Math.pow(1 - u, 2.4);
    const strEnv = Math.sin(u * Math.PI * 0.75 + 0.15);
    py = hopH * rise;
    sy = 1 + airStr * strEnv;
    rx = baseTiltX * (1.25 * rise);
    rz = Math.sin(u * Math.PI * 8) * tremble * 0.5;
    spin = 0;
    earPitchL = earStraight + 0.10 * strEnv;
    earPitchR = earStraight + 0.10 * strEnv;
    earBendL = earBendStraightL - 0.04 * strEnv;
    earBendR = earBendStraightR - 0.04 * strEnv;
    tailWag = Math.sin(u * Math.PI * 6) * tailAmp * 1.4;
    expr = baseExpr;
    stage = "skyrocket_stretch";
    stageLabel = "Startle 高高彈起・大幅拉長＋雙耳炸直 !";
    startleBurst = true;
  } else if (localT < freezeDur + launchDur + apexDur) {
    const u = (localT - freezeDur - launchDur) / apexDur;
    const hang = Math.cos((u - 0.5) * Math.PI);
    const vib = Math.sin(u * Math.PI * 14);
    py = hopH * (0.94 + 0.06 * hang);
    sy = 1 + airStr * 0.72 + vib * tremble * 0.45;
    rx = baseTiltX * 1.1 + vib * tremble * 0.65;
    rz = vib * tremble * 1.85;
    spin = Math.sin(u * Math.PI * 10) * tremble * 1.4;
    earPitchL = earStraight + 0.12 + vib * tremble * 2.2;
    earPitchR = earStraight + 0.12 - vib * tremble * 2.2;
    earBendL = earBendStraightL - 0.05 + vib * tremble * 1.6;
    earBendR = earBendStraightR - 0.05 - vib * tremble * 1.6;
    tailWag = vib * tailAmp * 1.8;
    expr = baseExpr;
    stage = "apex_shiver";
    stageLabel = "Startle 最高點騰空微抖 !";
    startleBurst = true;
  } else if (localT < freezeDur + launchDur + apexDur + dropLandDur) {
    const u = (localT - freezeDur - launchDur - apexDur) / dropLandDur;
    if (u < 0.36) {
      const du = u / 0.36;
      const fall = 1 - du * du;
      py = hopH * 0.94 * fall;
      sy = lerp(1 + airStr * 0.55, 1.04, du);
      rx = lerp(baseTiltX, 0.10, du);
      rz = 0;
      spin = 0;
      earPitchL = lerp(earStraight + 0.08, -0.10, du);
      earPitchR = lerp(earStraight + 0.08, -0.10, du);
      earBendL = lerp(earBendStraightL, 0.06, du);
      earBendR = lerp(earBendStraightR, 0.06, du);
      tailWag = tailAmp * 0.9 * Math.sin(du * Math.PI * 3);
      expr = baseExpr;
      stage = "heavy_impact";
      stageLabel = "Startle 急速下墜準備著地";
    } else {
      const lu = (u - 0.36) / 0.64;
      const damp = Math.exp(-lu * 3.9);
      const impact = Math.sin(Math.min(1, lu * 2.5) * Math.PI);
      const osc = -Math.cos(lu * Math.PI * 2.6) * damp;
      py = 0;
      sy = 1 - landSq * impact + osc * landSq * recoil * 0.6;
      rx = 0.12 * impact + 0.04 * damp;
      rz = Math.sin(lu * Math.PI * 3) * tiltAmp * 0.6 * damp;
      spin = 0;
      earPitchL = lerp(-0.22, 0.14, smooth01(lu)) + osc * earAmp * 0.55;
      earPitchR = lerp(-0.22, 0.14, smooth01(lu)) + osc * earAmp * 0.55;
      earBendL = lerp(0.16, earBendStraightL * 0.5, smooth01(lu));
      earBendR = lerp(0.16, earBendStraightR * 0.5, smooth01(lu));
      tailWag = Math.sin(lu * Math.PI * 4) * tailAmp * 1.1 * damp;
      expr = baseExpr;
      stage = "heavy_impact";
      stageLabel = "Startle 重重落地壓扁緩衝";
      sprawlBoost = 0.15 * impact;
    }
  } else if (localT < freezeDur + launchDur + apexDur + dropLandDur + lookDur) {
    const u = (localT - freezeDur - launchDur - apexDur - dropLandDur) / lookDur;
    let lookYaw = 0;
    let lookSide = 0;
    if (u < 0.20) {
      lookYaw = lerp(0, lookAmp, smooth01(u / 0.20));
      lookSide = 1;
    } else if (u < 0.44) {
      lookYaw = lookAmp + Math.sin((u - 0.20) / 0.24 * Math.PI * 4) * 0.03;
      lookSide = 1;
    } else if (u < 0.64) {
      lookYaw = lerp(lookAmp, -lookAmp, smooth01((u - 0.44) / 0.20));
      lookSide = -1;
    } else if (u < 0.86) {
      lookYaw = -lookAmp + Math.sin((u - 0.64) / 0.22 * Math.PI * 4) * 0.03;
      lookSide = -1;
    } else {
      lookYaw = lerp(-lookAmp, 0, smooth01((u - 0.86) / 0.14));
      lookSide = 0;
    }
    const nervousPulse = Math.sin(u * Math.PI * 10) * 0.015;
    py = 0;
    sy = 0.96 + nervousPulse;
    rx = 0.05 + Math.abs(lookYaw) * 0.06;
    rz = lookYaw * 0.16;
    spin = lookYaw;
    earPitchL = 0.18 + (lookSide > 0 ? earAmp * 0.35 : -earAmp * 0.12);
    earPitchR = 0.18 + (lookSide < 0 ? earAmp * 0.35 : -earAmp * 0.12);
    earBendL = earBendStraightL * 0.4 + lookSide * 0.06;
    earBendR = earBendStraightR * 0.4 - lookSide * 0.06;
    tailWag = Math.sin(u * Math.PI * 6) * tailAmp * 0.55;
    const holdRatio = clamp((cfg.exprHoldSec ?? 1.35) / Math.max(0.5, totalDur), 0.18, 0.92);
    const elapsedFrac = localT / totalDur;
    expr = elapsedFrac < holdRatio ? baseExpr : (u > 0.72 && u < 0.80 ? "blink" : "watch");
    stage = "nervous_look";
    stageLabel = u < 0.5 ? "Startle 驚魂未定左看警戒" : "Startle 驚魂未定右看警戒";
    sprawlBoost = 0.04;
  } else {
    const u = (localT - freezeDur - launchDur - apexDur - dropLandDur - lookDur) / pauseDur;
    const exhale = Math.sin(u * Math.PI) * 0.035;
    py = 0;
    sy = lerp(0.96, 1.0, smooth01(Math.min(1, u * 1.5))) - exhale * 0.6;
    rx = lerp(0.05, 0.01, smooth01(u));
    rz = 0;
    spin = 0;
    earPitchL = lerp(0.18, 0.04, smooth01(u));
    earPitchR = lerp(0.18, 0.04, smooth01(u));
    earBendL = lerp(earBendStraightL * 0.4, 0, smooth01(u));
    earBendR = lerp(earBendStraightR * 0.4, 0, smooth01(u));
    tailWag = Math.sin(u * Math.PI * 2) * tailAmp * 0.25;
    expr = u > 0.25 && u < 0.35 ? "blink" : "watch";
    stage = "relief_settle";
    stageLabel = "Startle 鬆口氣平復待機";
  }

  sy = clamp(sy, 0.66, 1.44);
  const radial = 1 / Math.sqrt(sy);
  const sx = radial;
  const sz = radial;

  return {
    py, sx, sy, sz, rx, rz, spin,
    earPitchL, earPitchR, earBendL, earBendR,
    tailWag, expr, stage, stageLabel,
    refHopHeight: Math.max(0.14, hopH),
    sprawlBoost,
    startleBurst
  };
}

export function evaluatePetLv1Cycle(t, cfg, opts = {}) {
  const freq = clamp(cfg.hopFreq ?? 1.85, 0.5, 6.0);
  const cycleDur = clamp(2.6 / Math.max(0.45, freq * 0.6), 1.4, 4.6);
  const phase = opts.phase !== undefined
    ? ((opts.phase % 1) + 1) % 1
    : (((t - (opts.replayOrigin || 0)) % cycleDur + cycleDur) % cycleDur) / cycleDur;

  const squash = clamp(cfg.landingSquash ?? 0.11, 0.03, 0.28);
  const breath = clamp(cfg.breathAmp ?? 0.036, 0, 0.10);
  const tilt = clamp(cfg.bodyTilt ?? 0.055, -0.25, 0.25);
  const leanX = clamp(cfg.tiltX ?? 0.075, -0.25, 0.25);
  const flop = clamp(cfg.petEarFlop ?? 0.22, 0.04, 0.65);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.18, 0, 0.65);
  const lag = clamp(cfg.earLag ?? 0.15, 0, 0.35);

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let earPitchL = cfg.earPitch ?? -0.18;
  let earPitchR = cfg.earPitch ?? -0.18;
  let earBendL = cfg.earBendL ?? 0.18;
  let earBendR = cfg.earBendR ?? 0.18;
  let tailWag = Math.sin(phase * Math.PI * 4) * (cfg.tailWag ?? 0.14);
  let stageLabel = "PetLv1 輕微壓低迎合";
  let sprawlBoost = 0.08;

  if (phase < 0.26) {
    const u = smooth01(phase / 0.26);
    sy = 1 - squash * u;
    rx = leanX * u;
    rz = Math.sin(u * Math.PI) * tilt * 0.65;
    earPitchL = lerp(0, (cfg.earPitch ?? -0.18) - flop * 0.22, u);
    earPitchR = earPitchL;
    earBendL = lerp(0.02, (cfg.earBendL ?? 0.18) + flop * 0.36, u);
    earBendR = earBendL;
    sprawlBoost = 0.04 + 0.10 * u;
    stageLabel = "PetLv1 輕壓迎合・瞇眼開心";
  } else if (phase < 0.78) {
    const u = (phase - 0.26) / 0.52;
    const pulse = Math.sin(u * Math.PI * 2);
    const lagPulse = Math.sin((u - lag * 0.5) * Math.PI * 2);
    sy = 1 - squash - breath * 0.65 * (0.5 + 0.5 * pulse);
    rx = leanX + Math.sin(u * Math.PI * 2) * 0.024;
    rz = Math.sin(u * Math.PI * 2) * tilt;
    earPitchL = (cfg.earPitch ?? -0.18) - flop * 0.22 + lagPulse * earAmp * 0.18;
    earPitchR = (cfg.earPitch ?? -0.18) - flop * 0.22 - lagPulse * earAmp * 0.18;
    earBendL = (cfg.earBendL ?? 0.18) + flop * 0.42 + Math.abs(lagPulse) * 0.06;
    earBendR = (cfg.earBendR ?? 0.18) + flop * 0.42 + Math.abs(lagPulse) * 0.06;
    sprawlBoost = 0.14 + 0.04 * (0.5 + 0.5 * pulse);
    stageLabel = "PetLv1 雙耳放鬆・溫柔蹭手";
  } else {
    const u = smooth01((phase - 0.78) / 0.22);
    sy = lerp(1 - squash, 1 - squash * 0.72, u);
    rx = lerp(leanX, leanX * 0.75, u);
    rz = Math.sin(u * Math.PI) * tilt * 0.45;
    earPitchL = (cfg.earPitch ?? -0.18) - flop * 0.18;
    earPitchR = earPitchL;
    earBendL = (cfg.earBendL ?? 0.18) + flop * 0.34;
    earBendR = earBendL;
    sprawlBoost = lerp(0.14, 0.10, u);
    stageLabel = "PetLv1 舒服停留待續摸";
  }

  sy = clamp(sy, 0.74, 1.08);
  const radial = 1 / Math.sqrt(sy);
  return {
    py,
    sx: radial,
    sy,
    sz: radial,
    rx,
    rz,
    spin: 0,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr: cfg.expr || "pet_lv1",
    stageLabel,
    refHopHeight: 0.14,
    sprawlBoost
  };
}

export function evaluatePetLv2Cycle(t, cfg, opts = {}) {
  const freq = clamp(cfg.hopFreq ?? 2.85, 0.6, 8.0);
  const cycleDur = clamp(2.4 / Math.max(0.5, freq * 0.42), 1.1, 3.6);
  const phase = opts.phase !== undefined
    ? ((opts.phase % 1) + 1) % 1
    : (((t - (opts.replayOrigin || 0)) % cycleDur + cycleDur) % cycleDur) / cycleDur;

  const squash = clamp(cfg.landingSquash ?? 0.16, 0.04, 0.34);
  const bounceH = clamp(cfg.hopHeight ?? 0.035, 0, 0.16);
  const tilt = clamp(cfg.bodyTilt ?? 0.145, -0.32, 0.32);
  const leanX = clamp(cfg.tiltX ?? -0.04, -0.25, 0.25);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.34, 0, 0.78);
  const flop = clamp(cfg.petEarFlop ?? 0.28, 0.04, 0.68);
  const lag = clamp(cfg.earLag ?? 0.16, 0, 0.35);

  const beat = Math.sin(phase * Math.PI * 2);
  const doubleBeat = Math.abs(Math.sin(phase * Math.PI * 2));
  const lagBeat = Math.sin((phase - lag * 0.45) * Math.PI * 2);

  let py = bounceH * Math.pow(doubleBeat, 1.4);
  let sy = 1 - squash * (0.55 + 0.45 * Math.cos(phase * Math.PI * 4));
  let rx = leanX + Math.sin(phase * Math.PI * 4) * 0.038;
  let rz = beat * tilt;
  let earPitchL = (cfg.earPitch ?? -0.24) + lagBeat * earAmp * 0.52;
  let earPitchR = (cfg.earPitch ?? -0.24) - lagBeat * earAmp * 0.52;
  let earBendL = (cfg.earBendL ?? 0.20) + flop * 0.32 + Math.max(0, lagBeat) * earAmp * 0.45;
  let earBendR = (cfg.earBendR ?? 0.20) + flop * 0.32 + Math.max(0, -lagBeat) * earAmp * 0.45;
  let tailWag = Math.sin(phase * Math.PI * 6) * (cfg.tailWag ?? 0.28);
  let petHeartPulse = Math.max(0, Math.sin(phase * Math.PI * 4));
  let sprawlBoost = 0.16 * (1 - clamp(py / Math.max(0.05, bounceH + 0.02), 0, 1));
  let stageLabel = "PetLv2 > < 開心左搖・愛心 ♥";

  if (phase < 0.35) {
    stageLabel = "PetLv2 > < 開心左搖・輕快搖耳";
  } else if (phase < 0.55) {
    py += bounceH * 0.35 * Math.sin(((phase - 0.35) / 0.20) * Math.PI);
    stageLabel = "PetLv2 幸福彈跳・愛心粒子 ♥";
  } else if (phase < 0.85) {
    stageLabel = "PetLv2 > < 開心右搖・腮紅加深";
  } else {
    stageLabel = "PetLv2 節奏回彈・幸福晃動 ♥";
  }

  sy = clamp(sy, 0.72, 1.12);
  const radial = 1 / Math.sqrt(sy);
  return {
    py,
    sx: radial,
    sy,
    sz: radial,
    rx,
    rz,
    spin: 0,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr: cfg.expr || "pet_lv2",
    stageLabel,
    refHopHeight: Math.max(0.10, bounceH + 0.04),
    sprawlBoost,
    petHeartPulse
  };
}

export function evaluatePetLv3Cycle(t, cfg, opts = {}) {
  const freq = clamp(cfg.hopFreq ?? 1.55, 0.4, 5.0);
  const pauseSec = clamp(cfg.pauseSec ?? 0.55, 0.1, 2.5);
  const cycleDur = clamp(3.2 / Math.max(0.45, freq * 0.52) + pauseSec, 2.2, 6.2);
  const phase = opts.phase !== undefined
    ? ((opts.phase % 1) + 1) % 1
    : (((t - (opts.replayOrigin || 0)) % cycleDur + cycleDur) % cycleDur) / cycleDur;

  const meltDepth = clamp(cfg.petMeltDepth ?? cfg.landingSquash ?? 0.35, 0.14, 0.46);
  const flop = clamp(cfg.petEarFlop ?? 0.44, 0.10, 0.75);
  const tremble = clamp(cfg.trembleAmp ?? 0.045, 0, 0.14);
  const recoil = clamp(cfg.landingRecoil ?? 0.52, 0.10, 1.0);
  const tilt = clamp(cfg.bodyTilt ?? 0.045, -0.20, 0.20);
  const isLiveHold = Boolean(opts.liveHold);
  const isLiveRecover = Boolean(opts.liveRecover);

  let py = 0;
  let sx = 1;
  let sy = 1;
  let sz = 1;
  let rx = cfg.tiltX ?? 0.04;
  let rz = 0;
  let earPitchL = cfg.earPitch ?? -0.68;
  let earPitchR = cfg.earPitch ?? -0.68;
  let earBendL = (cfg.earBendL ?? 0.38) + flop * 0.35;
  let earBendR = (cfg.earBendR ?? 0.38) + flop * 0.35;
  let tailWag = Math.sin(t * 5.2) * (cfg.tailWag ?? 0.22);
  let sprawlBoost = 0.38;
  let petHeartPulse = 0.85;
  let expr = cfg.expr || "pet_lv3";
  let stageLabel = "PetLv3 超軟麻糬融化・幸福微顫";

  if (isLiveRecover) {
    const ru = clamp(opts.recoverProgress ?? 0.5, 0, 1);
    const damp = Math.exp(-ru * 3.8);
    const overshoot = Math.sin(ru * Math.PI * 2.2) * damp * (0.14 * recoil);
    sy = lerp(1 - meltDepth, 1.0, smooth01(ru * 1.25)) + overshoot;
    const rad = 1 / Math.sqrt(clamp(sy, 0.56, 1.24));
    sx = rad;
    sz = rad;
    py = Math.max(0, Math.sin(ru * Math.PI) * 0.055 * recoil * damp);
    earPitchL = lerp((cfg.earPitch ?? -0.68) - flop * 0.25, 0.04, smooth01(ru));
    earPitchR = earPitchL;
    earBendL = lerp((cfg.earBendL ?? 0.38) + flop * 0.42, 0.0, smooth01(ru));
    earBendR = earBendL;
    sprawlBoost = lerp(0.42, 0.0, smooth01(ru));
    expr = ru > 0.65 ? "pet_lv1" : (cfg.expr || "pet_lv3");
    stageLabel = "PetLv3 移開游標・平滑彈性復原";
    return {
      py,
      sx,
      sy: clamp(sy, 0.56, 1.24),
      sz,
      rx: lerp(cfg.tiltX ?? 0.04, 0, smooth01(ru)),
      rz: Math.sin(ru * Math.PI * 3) * 0.04 * damp,
      spin: 0,
      earPitchL,
      earPitchR,
      earBendL,
      earBendR,
      tailWag: tailWag * (1 - ru * 0.5),
      expr,
      stageLabel,
      refHopHeight: 0.14,
      sprawlBoost,
      petHeartPulse: 1 - ru
    };
  }

  if (isLiveHold || (phase >= 0.20 && phase < 0.78)) {
    const u = isLiveHold ? (t % 2.4) / 2.4 : (phase - 0.20) / 0.58;
    const shiver = Math.sin(u * Math.PI * 16) * tremble * 0.36;
    const breathe = Math.sin(u * Math.PI * 2) * (cfg.breathAmp ?? 0.038) * 0.55;
    sy = clamp(1 - meltDepth - breathe, 0.54, 0.86);
    const mochiWide = 1 + (1 - sy) * 0.86 + Math.abs(shiver) * 0.35;
    sx = mochiWide;
    sz = mochiWide * 0.98;
    rx = (cfg.tiltX ?? 0.04) + Math.sin(u * Math.PI * 2) * 0.025;
    rz = Math.sin(u * Math.PI * 2) * tilt + shiver * 0.85;
    earPitchL = (cfg.earPitch ?? -0.68) - flop * 0.24 + shiver * 0.6;
    earPitchR = (cfg.earPitch ?? -0.68) - flop * 0.24 - shiver * 0.6;
    earBendL = (cfg.earBendL ?? 0.38) + flop * 0.44 + Math.abs(shiver) * 0.4;
    earBendR = (cfg.earBendR ?? 0.38) + flop * 0.44 + Math.abs(shiver) * 0.4;
    sprawlBoost = clamp(0.28 + meltDepth * 0.48, 0.20, 0.45);
    petHeartPulse = 0.75 + 0.25 * Math.sin(u * Math.PI * 4);
    stageLabel = "PetLv3 超軟麻糬融化・雙耳軟攤微顫 ♥✦♪";
  } else if (phase < 0.20) {
    const u = smooth01(phase / 0.20);
    sy = lerp(0.94, 1 - meltDepth, u);
    const mochiWide = 1 + (1 - sy) * 0.84;
    sx = mochiWide;
    sz = mochiWide * 0.98;
    rx = lerp(0.0, cfg.tiltX ?? 0.04, u);
    rz = Math.sin(u * Math.PI) * tilt * 0.6;
    earPitchL = lerp(-0.18, (cfg.earPitch ?? -0.68) - flop * 0.24, u);
    earPitchR = earPitchL;
    earBendL = lerp(0.14, (cfg.earBendL ?? 0.38) + flop * 0.44, u);
    earBendR = earBendL;
    sprawlBoost = lerp(0.10, clamp(0.28 + meltDepth * 0.48, 0.20, 0.45), u);
    petHeartPulse = u;
    stageLabel = "PetLv3 幸福壓扁・融化展開";
  } else {
    const ru = (phase - 0.78) / 0.22;
    const damp = Math.exp(-ru * 3.4);
    const overshoot = Math.sin(ru * Math.PI * 2.2) * damp * (0.14 * recoil);
    sy = clamp(lerp(1 - meltDepth, 1.0, smooth01(ru * 1.25)) + overshoot, 0.56, 1.22);
    const rad = 1 / Math.sqrt(sy);
    sx = rad;
    sz = rad;
    py = Math.max(0, Math.sin(ru * Math.PI) * 0.055 * recoil * damp);
    rx = lerp(cfg.tiltX ?? 0.04, 0, smooth01(ru));
    rz = Math.sin(ru * Math.PI * 3) * 0.05 * damp;
    earPitchL = lerp((cfg.earPitch ?? -0.68) - flop * 0.24, 0.02, smooth01(ru));
    earPitchR = earPitchL;
    earBendL = lerp((cfg.earBendL ?? 0.38) + flop * 0.44, 0.02, smooth01(ru));
    earBendR = earBendL;
    sprawlBoost = lerp(clamp(0.28 + meltDepth * 0.48, 0.20, 0.45), 0.02, smooth01(ru));
    petHeartPulse = Math.max(0, 1 - ru * 1.4);
    expr = ru > 0.68 ? "pet_lv1" : (cfg.expr || "pet_lv3");
    stageLabel = "PetLv3 彈性回彈・平滑復原";
  }

  return {
    py,
    sx,
    sy,
    sz,
    rx,
    rz,
    spin: 0,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr,
    stageLabel,
    refHopHeight: 0.14,
    sprawlBoost,
    petHeartPulse
  };
}

export function evaluateDizzyCycle(t, cfg, opts = {}) {
  const freq = clamp(cfg.hopFreq ?? 3.8, 0.8, 9.0);
  const pauseSec = clamp(cfg.pauseSec ?? 0.42, 0.1, 2.0);
  const cycleDur = clamp(2.4 + pauseSec, 2.2, 5.2);
  const phase = opts.phase !== undefined
    ? ((opts.phase % 1) + 1) % 1
    : (((t - (opts.replayOrigin || 0)) % cycleDur + cycleDur) % cycleDur) / cycleDur;

  const wobble = clamp(cfg.dizzyWobble ?? cfg.tiltX ?? 0.17, 0.04, 0.38);
  const bodyTilt = clamp(cfg.bodyTilt ?? 0.19, -0.35, 0.35);
  const shakeAmp = clamp(cfg.dizzyShakeAmp ?? 0.46, 0.10, 0.78);
  const earAmp = clamp(cfg.earSwingAmp ?? 0.36, 0, 0.85);
  const lag = clamp(cfg.earLag ?? 0.20, 0, 0.35);
  const squash = clamp(cfg.landingSquash ?? 0.08, 0, 0.28);

  let py = 0;
  let sy = 1;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let earPitchL = cfg.earPitch ?? -0.18;
  let earPitchR = cfg.earPitch ?? -0.18;
  let earBendL = cfg.earBendL ?? 0.22;
  let earBendR = cfg.earBendR ?? -0.14;
  let tailWag = Math.sin(phase * Math.PI * 8) * (cfg.tailWag ?? 0.14);
  let expr = cfg.expr || "dizzy";
  let stageLabel = "Dizzy 正面畫圓搖晃・旋轉星星環 ★";
  let sprawlBoost = 0.06;
  let starsVisible = true;
  let starsFade = 1.0;

  if (phase < 0.64) {
    const u = phase / 0.64;
    const ang = u * Math.PI * 2 * Math.max(1.5, freq * 0.65);
    const lagAng = ang - lag * Math.PI * 2;
    rz = Math.sin(ang) * bodyTilt;
    rx = Math.cos(ang) * wobble;
    sy = 1 - squash * 0.55 + Math.sin(ang * 2) * 0.025;
    earPitchL = (cfg.earPitch ?? -0.18) + Math.cos(lagAng) * earAmp * 0.55;
    earPitchR = (cfg.earPitch ?? -0.18) - Math.cos(lagAng) * earAmp * 0.55;
    earBendL = (cfg.earBendL ?? 0.22) + Math.sin(lagAng) * earAmp * 0.48;
    earBendR = (cfg.earBendR ?? -0.14) - Math.sin(lagAng) * earAmp * 0.48;
    sprawlBoost = 0.08;
    stageLabel = "Dizzy 正面暈眩・畫圓搖晃＋星星環 ★";
  } else if (phase < 0.76) {
    const u = (phase - 0.64) / 0.12;
    const slump = Math.sin(u * Math.PI);
    sy = 1 - (squash + 0.06) * slump;
    rx = wobble * 0.55 * (1 - u * 0.4);
    rz = bodyTilt * 0.45 * Math.cos(u * Math.PI);
    earPitchL = (cfg.earPitch ?? -0.18) - 0.24 * slump;
    earPitchR = (cfg.earPitch ?? -0.18) - 0.24 * slump;
    earBendL = 0.26 * slump;
    earBendR = 0.26 * slump;
    sprawlBoost = 0.14 * slump;
    starsFade = lerp(1.0, 0.75, u);
    stageLabel = "Dizzy 暈乎停頓・準備搖頭清醒";
  } else if (phase < 0.92) {
    const u = (phase - 0.76) / 0.16;
    const env = Math.sin(u * Math.PI);
    const osc = Math.sin(u * Math.PI * 5.5);
    const lagOsc = Math.sin((u - lag * 0.35) * Math.PI * 5.5);
    spin = osc * shakeAmp * env;
    rz = osc * bodyTilt * 0.48 * env;
    rx = 0.04 * env;
    sy = 1 - 0.06 * env + Math.abs(osc) * 0.03;
    py = Math.max(0, Math.sin(u * Math.PI) * 0.035);
    earPitchL = 0.08 + lagOsc * earAmp * 0.45 * env;
    earPitchR = 0.08 - lagOsc * earAmp * 0.45 * env;
    earBendL = lagOsc * earAmp * 0.72 * env;
    earBendR = -lagOsc * earAmp * 0.72 * env;
    tailWag = osc * 0.32 * env;
    starsFade = clamp(1 - u * 1.4, 0, 1);
    starsVisible = starsFade > 0.05;
    expr = u > 0.55 ? "blink" : (cfg.expr || "dizzy");
    stageLabel = "Dizzy 恢復前快速搖頭清醒";
  } else {
    const u = smooth01((phase - 0.92) / 0.08);
    sy = lerp(0.96, 1.0, u);
    rx = 0;
    rz = 0;
    spin = 0;
    earPitchL = lerp(0.06, 0.0, u);
    earPitchR = earPitchL;
    earBendL = 0;
    earBendR = 0;
    starsVisible = false;
    starsFade = 0;
    expr = u > 0.35 ? "watch" : "blink";
    stageLabel = "Dizzy 清醒眨眼・恢復待機";
  }

  sy = clamp(sy, 0.78, 1.12);
  const radial = 1 / Math.sqrt(sy);
  return {
    py,
    sx: radial,
    sy,
    sz: radial,
    rx,
    rz,
    spin,
    earPitchL,
    earPitchR,
    earBendL,
    earBendR,
    tailWag,
    expr,
    stageLabel,
    refHopHeight: 0.14,
    sprawlBoost,
    starsVisible,
    starsFade
  };
}

function clonePresets(src) {
  return JSON.parse(JSON.stringify(src));
}

function loadSavedState() {
  if (typeof window === "undefined") return null;
  try {
    if (!window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

const activeModelParams = { ...NOUSAGI_MODEL_DEFAULTS };
const activeMotionPresets = clonePresets(NOUSAGI_MOTION_PRESETS);
const savedActionsSet = new Set();

function applyPresetPayload(payload) {
  if (!payload || typeof payload !== "object") return false;
  let applied = false;
  if (payload.model && typeof payload.model === "object") {
    Object.keys(activeModelParams).forEach((k) => {
      if (k === "innerEarColor") {
        if (payload.model[k] === "gray" || payload.model[k] === "pink") {
          activeModelParams[k] = payload.model[k];
          applied = true;
        }
      } else if (typeof payload.model[k] === "number" && Number.isFinite(payload.model[k])) {
        activeModelParams[k] = payload.model[k];
        applied = true;
      }
    });
  }
  if (payload.motions && typeof payload.motions === "object") {
    Object.entries(payload.motions).forEach(([rawKey, val]) => {
      if (!val || typeof val !== "object") return;
      const key = resolveActionKey(rawKey);
      if (!activeMotionPresets[key]) return;
      Object.keys(DEFAULT_MOTION_BASE).forEach((field) => {
        if (field === "expr") {
          if (typeof val.expr === "string" && EXPRESSIONS.includes(val.expr)) {
            activeMotionPresets[key].expr = val.expr;
            applied = true;
          }
        } else if (typeof val[field] === "number" && Number.isFinite(val[field])) {
          activeMotionPresets[key][field] = val[field];
          applied = true;
        }
      });
      if (typeof val.freq === "number" && Number.isFinite(val.freq) && typeof val.hopFreq !== "number") {
        activeMotionPresets[key].hopFreq = val.freq;
        applied = true;
      }
      if (typeof val.squash === "number" && Number.isFinite(val.squash) && typeof val.landingSquash !== "number") {
        activeMotionPresets[key].landingSquash = val.squash;
        activeMotionPresets[key].anticipationSquash = val.squash;
        applied = true;
      }
      if (typeof val.tiltZ === "number" && Number.isFinite(val.tiltZ) && typeof val.bodyTilt !== "number") {
        activeMotionPresets[key].bodyTilt = val.tiltZ;
        applied = true;
      }
    });
  }
  if (Array.isArray(payload.savedActions)) {
    savedActionsSet.clear();
    payload.savedActions.forEach((a) => {
      const key = resolveActionKey(a);
      if (activeMotionPresets[key]) savedActionsSet.add(key);
    });
  }
  return applied;
}

const initialSaved = loadSavedState();
if (initialSaved) {
  applyPresetPayload(initialSaved);
}

function createNousagiFaceTexture(expr) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 512, 512);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ink = "#1c181d";
  const eyeLx = 168;
  const eyeRx = 344;
  const eyeY = 220;

  function drawOfficialUSmile(widthHalf, topY, depthY, strokeW) {
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.moveTo(256 - widthHalf, topY);
    ctx.bezierCurveTo(
      256 - widthHalf,
      topY + depthY,
      256 + widthHalf,
      topY + depthY,
      256 + widthHalf,
      topY
    );
    ctx.stroke();
  }

  function drawBlush(alpha, rx = 40, ry = 28) {
    ctx.fillStyle = `rgba(255, 126, 162, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(106, 294, rx, ry, 0, 0, Math.PI * 2);
    ctx.ellipse(406, 294, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSpiralEye(cx, cy) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    const turns = 1.95;
    const steps = 72;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const ang = frac * Math.PI * 2 * turns;
      const rX = 4 + frac * 31;
      const rY = (4 + frac * 31) * 1.43;
      const px = cx + Math.cos(ang) * rX;
      const py = cy + Math.sin(ang) * rY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 22;

  if (expr === "pet_lv3" || expr === "pet_lv2") {
    drawBlush(expr === "pet_lv3" ? 0.64 : 0.54, expr === "pet_lv3" ? 48 : 44, expr === "pet_lv3" ? 32 : 28);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 36, eyeY - 40);
    ctx.lineTo(eyeLx + 26, eyeY);
    ctx.lineTo(eyeLx - 36, eyeY + 40);
    ctx.moveTo(eyeRx + 36, eyeY - 40);
    ctx.lineTo(eyeRx - 26, eyeY);
    ctx.lineTo(eyeRx + 36, eyeY + 40);
    ctx.stroke();

    const mouthW = expr === "pet_lv3" ? 72 : 68;
    const mouthTop = 294;
    const mouthBot = expr === "pet_lv3" ? 418 : 410;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(256 - mouthW, mouthTop);
    ctx.quadraticCurveTo(256, mouthTop + 18, 256 + mouthW, mouthTop);
    ctx.bezierCurveTo(256 + mouthW + 6, mouthBot - 22, 256 + 44, mouthBot, 256, mouthBot);
    ctx.bezierCurveTo(256 - 44, mouthBot, 256 - mouthW - 6, mouthBot - 22, 256 - mouthW, mouthTop);
    ctx.closePath();
    ctx.fillStyle = "#c4384e";
    ctx.fill();
    ctx.clip();
    ctx.beginPath();
    ctx.ellipse(256, mouthBot - 36, 58, 48, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f47da0";
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(256 - mouthW, mouthTop);
    ctx.quadraticCurveTo(256, mouthTop + 18, 256 + mouthW, mouthTop);
    ctx.bezierCurveTo(256 + mouthW + 6, mouthBot - 22, 256 + 44, mouthBot, 256, mouthBot);
    ctx.bezierCurveTo(256 - 44, mouthBot, 256 - mouthW - 6, mouthBot - 22, 256 - mouthW, mouthTop);
    ctx.closePath();
    ctx.lineWidth = 13;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expr === "pet_lv1") {
    drawBlush(0.36, 38, 24);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 30, eyeY + 12);
    ctx.quadraticCurveTo(eyeLx, eyeY - 34, eyeLx + 30, eyeY + 12);
    ctx.moveTo(eyeRx - 30, eyeY + 12);
    ctx.quadraticCurveTo(eyeRx, eyeY - 34, eyeRx + 30, eyeY + 12);
    ctx.stroke();
    drawOfficialUSmile(62, 296, 76, 20);
  } else if (expr === "dizzy") {
    drawBlush(0.24, 34, 22);
    drawSpiralEye(eyeLx, eyeY);
    drawSpiralEye(eyeRx, eyeY);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 19;
    ctx.beginPath();
    ctx.moveTo(192, 330);
    ctx.quadraticCurveTo(214, 300, 236, 330);
    ctx.quadraticCurveTo(256, 358, 276, 330);
    ctx.quadraticCurveTo(298, 300, 320, 330);
    ctx.stroke();
  } else if (expr === "sad") {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(eyeLx, eyeY + 6, 19, 48, 0.06, 0, Math.PI * 2);
    ctx.ellipse(eyeRx, eyeY + 6, 19, 48, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(eyeLx + 6, eyeY - 10, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeRx - 6, eyeY - 10, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 30, eyeY - 48);
    ctx.quadraticCurveTo(eyeLx, eyeY - 56, eyeLx + 28, eyeY - 68);
    ctx.moveTo(eyeRx + 30, eyeY - 48);
    ctx.quadraticCurveTo(eyeRx, eyeY - 56, eyeRx - 28, eyeY - 68);
    ctx.stroke();
    ctx.lineWidth = 19;
    ctx.beginPath();
    ctx.moveTo(206, 356);
    ctx.quadraticCurveTo(256, 310, 306, 356);
    ctx.stroke();
  } else if (expr === "nap") {
    drawBlush(0.28, 36, 22);
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    [eyeLx, eyeRx].forEach((cx) => {
      ctx.beginPath();
      ctx.ellipse(cx, eyeY + 12, 18, 16, 0, 0, Math.PI);
      ctx.fill();
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(cx - 32, eyeY + 6);
      ctx.quadraticCurveTo(cx, eyeY + 26, cx + 32, eyeY + 6);
      ctx.stroke();
    });
    drawOfficialUSmile(38, 312, 42, 17);
  } else if (expr === "snore") {
    drawBlush(0.36, 40, 25);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 32, eyeY + 4);
    ctx.quadraticCurveTo(eyeLx, eyeY + 42, eyeLx + 32, eyeY + 4);
    ctx.moveTo(eyeRx - 32, eyeY + 4);
    ctx.quadraticCurveTo(eyeRx, eyeY + 42, eyeRx + 32, eyeY + 4);
    ctx.stroke();
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(256, 330, 23, 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f28ca6";
    ctx.fill();
    ctx.stroke();
  } else if (expr === "sniff") {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(eyeLx, eyeY, 20, 50, 0.03, 0, Math.PI * 2);
    ctx.ellipse(eyeRx, eyeY, 20, 50, -0.03, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(eyeLx + 7, eyeY - 18, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeRx - 7, eyeY - 18, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f28ca6";
    ctx.beginPath();
    ctx.ellipse(256, 286, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(206, 322);
    ctx.quadraticCurveTo(231, 348, 256, 320);
    ctx.quadraticCurveTo(281, 348, 306, 322);
    ctx.stroke();
  } else if (expr === "blink") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 28, eyeY + 8);
    ctx.quadraticCurveTo(eyeLx, eyeY + 22, eyeLx + 28, eyeY + 8);
    ctx.moveTo(eyeRx - 28, eyeY + 8);
    ctx.quadraticCurveTo(eyeRx, eyeY + 22, eyeRx + 28, eyeY + 8);
    ctx.stroke();
    drawOfficialUSmile(72, 298, 86, 21);
  } else if (expr === "cute_pose") {
    drawBlush(0.38, 38, 24);
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 32, eyeY - 34);
    ctx.lineTo(eyeLx + 26, eyeY);
    ctx.lineTo(eyeLx - 32, eyeY + 34);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(eyeRx, eyeY, 20, 53, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(eyeRx + 6, eyeY - 20, 6.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(196, 298);
    ctx.quadraticCurveTo(256, 314, 316, 298);
    ctx.bezierCurveTo(320, 376, 292, 404, 256, 404);
    ctx.bezierCurveTo(220, 404, 192, 376, 196, 298);
    ctx.closePath();
    ctx.fillStyle = "#c4384e";
    ctx.fill();
    ctx.clip();
    ctx.beginPath();
    ctx.ellipse(256, 370, 50, 40, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f47da0";
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(196, 298);
    ctx.quadraticCurveTo(256, 314, 316, 298);
    ctx.bezierCurveTo(320, 376, 292, 404, 256, 404);
    ctx.bezierCurveTo(220, 404, 192, 376, 196, 298);
    ctx.closePath();
    ctx.lineWidth = 13;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expr === "startle") {
    [eyeLx, eyeRx].forEach((cx) => {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, 26, 46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(cx - 7, eyeY - 14, 9, 13, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.beginPath();
    ctx.ellipse(256, 340, 30, 44, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#e0677b";
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expr === "hum") {
    drawBlush(0.44, 42, 26);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 32, eyeY + 14);
    ctx.quadraticCurveTo(eyeLx, eyeY - 38, eyeLx + 32, eyeY + 14);
    ctx.moveTo(eyeRx - 32, eyeY + 14);
    ctx.quadraticCurveTo(eyeRx, eyeY - 38, eyeRx + 32, eyeY + 14);
    ctx.stroke();
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(256, 330, 24, 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f0859c";
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(eyeLx, eyeY, 20, 53, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeRx, eyeY, 20, 53, 0, 0, Math.PI * 2);
    ctx.fill();
    drawOfficialUSmile(72, 298, 86, 21);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createToonGradientMap() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 1;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0.0, "#eceef5");
  g.addColorStop(0.22, "#eceef5");
  g.addColorStop(0.26, "#fafafd");
  g.addColorStop(0.46, "#fafafd");
  g.addColorStop(0.50, "#ffffff");
  g.addColorStop(1.0, "#ffffff");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

let cachedToonGradient = null;
function getToonGradient() {
  if (!cachedToonGradient && typeof document !== "undefined") {
    cachedToonGradient = createToonGradientMap();
  }
  return cachedToonGradient;
}

function createSmoothOutlineMaterial(thickness, colorHex = 0x282028) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(colorHex) }
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 n = normalize(normal);
        vec3 displaced = position + n * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `
  });
}

function applyToonCelStyle(root, outlineThickness = 0.025, skipNames = new Set()) {
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh && !obj.userData.isOutline && !obj.userData.noToon) {
      meshes.push(obj);
    }
  });
  const outlineMat = createSmoothOutlineMaterial(outlineThickness, 0x282028);
  const gradMap = getToonGradient();
  meshes.forEach((mesh) => {
    const src = mesh.material;
    if (src && !Array.isArray(src) && src.type !== "MeshBasicMaterial") {
      const matName = String(src.name || "").toLowerCase();
      const baseColor = src.color ? src.color.clone() : new THREE.Color(0xffffff);
      if (matName.includes("bell") && !matName.includes("inside")) {
        baseColor.setHex(0xffd23f);
      }
      const toon = new THREE.MeshToonMaterial({
        color: baseColor,
        map: src.map || null,
        gradientMap: gradMap,
        transparent: Boolean(src.transparent),
        opacity: src.opacity ?? 1
      });
      mesh.material = toon;
    }
    const parentName = mesh.parent ? mesh.parent.name : "";
    if (!skipNames.has(mesh.name) && !skipNames.has(parentName) && mesh.geometry) {
      if (!mesh.geometry.attributes.normal) {
        mesh.geometry.computeVertexNormals();
      }
      const outline = new THREE.Mesh(mesh.geometry, outlineMat);
      outline.userData.isOutline = true;
      outline.renderOrder = -1;
      mesh.add(outline);
    }
  });
  return outlineMat;
}

const BODY_RX = 0.88;
const BODY_RY = 0.72;
const BODY_RZ = 0.817;
const BODY_CENTER_Y = 0.665;

function deformNousagiBodyPoint(nx, ny, nz) {
  let y = ny;
  if (y < -0.84) {
    y = -0.84 + (y + 0.84) * 0.48;
  }
  const lower = clamp(-ny, 0, 1);
  const upper = clamp(ny, 0, 1);
  const cheekBulge = 1.0 + Math.sin(lower * Math.PI) * 0.045;
  const crownSoft = 1.0 - upper * upper * 0.035;
  const radialScale = cheekBulge * crownSoft;
  return [
    nx * BODY_RX * radialScale,
    y * BODY_RY,
    nz * BODY_RZ * radialScale
  ];
}

function createNousagiBodyGeometry() {
  const geo = new THREE.SphereGeometry(1, 64, 48);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const [x, y, z] = deformNousagiBodyPoint(nx, ny, nz);
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createNousagiFacePatchGeometry() {
  const segU = 32;
  const segV = 24;
  const phiMin = -0.82;
  const phiMax = 0.82;
  const thetaMin = 0.76;
  const thetaMax = 2.16;
  const offset = 0.009;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const vFrac = iv / segV;
    const theta = lerp(thetaMin, thetaMax, vFrac);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let iu = 0; iu <= segU; iu++) {
      const uFrac = iu / segU;
      const phi = lerp(phiMin, phiMax, uFrac);
      const nx = Math.sin(phi) * sinT;
      const ny = cosT;
      const nz = Math.cos(phi) * sinT;
      const [bx, by, bz] = deformNousagiBodyPoint(nx, ny, nz);
      positions.push(bx + nx * offset, by + ny * offset, bz + nz * offset);
      uvs.push(uFrac, 1 - vFrac);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedEarGeometry() {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const u = clamp((ny + 1) * 0.5, 0, 1);
    const widthProfile = 0.84 + Math.sin(u * Math.PI) * 0.22 - Math.pow(u, 3.0) * 0.06;
    const thickProfile = 0.85 + Math.sin(u * Math.PI) * 0.15 - Math.pow(u, 2.2) * 0.22;
    let zScaled = nz * 0.105 * thickProfile;
    if (nz > 0) {
      zScaled *= 0.82;
    }
    const x = nx * 0.215 * widthProfile;
    const y = (ny + 1) * 0.455 - 0.08;
    pos.setXYZ(i, x, y, zScaled);
  }
  geo.computeVertexNormals();
  return geo;
}

function createInnerEarGeometry() {
  const geo = new THREE.SphereGeometry(1, 28, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const u = clamp((ny + 1) * 0.5, 0, 1);
    const widthProfile = 0.82 + Math.sin(u * Math.PI) * 0.22 - Math.pow(u, 3.0) * 0.06;
    const x = nx * 0.125 * widthProfile;
    const y = (ny + 1) * 0.305 + 0.06;
    const z = nz * 0.022 + 0.072;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPlumpCarrotGeometry(side) {
  const geo = new THREE.SphereGeometry(1, 36, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const t = clamp((side * nx + 1) * 0.5, 0, 1);
    const rScale = 0.42 + 0.58 * Math.pow(Math.sin(Math.pow(t, 0.78) * Math.PI * 0.82 + 0.18), 0.75);
    const radius = 0.156 * rScale;
    const x = nx * 0.32;
    const y = ny * radius;
    const z = nz * radius * 0.96;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildNousagi3D(modelParams = activeModelParams) {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const bodyRig = new THREE.Group();
  pivot.add(bodyRig);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.0 });
  const initInnerHex = modelParams.innerEarColor === "pink" ? INNER_EAR_PALETTE.pink : INNER_EAR_PALETTE.gray;
  const innerEarMat = new THREE.MeshStandardMaterial({ color: initInnerHex, roughness: 0.6, metalness: 0.0 });
  const carrotMat = new THREE.MeshStandardMaterial({ color: 0xff8c2e, roughness: 0.45, metalness: 0.0 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.5, metalness: 0.0 });

  const bodyGeo = createNousagiBodyGeometry();
  const body = new THREE.Mesh(bodyGeo, whiteMat);
  body.name = "nousagiBody";
  body.position.set(0, BODY_CENTER_Y, 0);
  bodyRig.add(body);

  const faceCache = {};
  const faceMat = new THREE.MeshBasicMaterial({
    map: createNousagiFaceTexture("watch"),
    transparent: true,
    depthWrite: false
  });
  faceCache.watch = faceMat.map;

  const faceGeo = createNousagiFacePatchGeometry();
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.name = "nousagiFace";
  faceMesh.userData.noToon = true;
  faceMesh.position.set(0, BODY_CENTER_Y, 0);
  bodyRig.add(faceMesh);

  const tailPivot = new THREE.Group();
  tailPivot.name = "tailPivot";
  tailPivot.position.set(0, 0.50, -0.745);
  const tailGeo = new THREE.SphereGeometry(0.24, 28, 20);
  tailGeo.scale(1.06, 0.98, 0.94);
  const tailMesh = new THREE.Mesh(tailGeo, whiteMat);
  tailMesh.name = "nousagiTail";
  tailMesh.position.set(0, 0, -0.10);
  tailPivot.add(tailMesh);
  bodyRig.add(tailPivot);

  const earGeo = createSculptedEarGeometry();
  const innerEarGeo = createInnerEarGeometry();
  const ears = [];
  [-1, 1].forEach((side) => {
    const earPivot = new THREE.Group();
    earPivot.name = side < 0 ? "earPivotL" : "earPivotR";
    earPivot.position.set(side * modelParams.earSpread, 1.24, -0.02);
    earPivot.rotation.set(-0.03, 0, -side * modelParams.earTilt);

    const earMesh = new THREE.Mesh(earGeo, whiteMat);
    earMesh.name = side < 0 ? "earL" : "earR";
    earPivot.add(earMesh);

    const innerMesh = new THREE.Mesh(innerEarGeo, innerEarMat);
    innerMesh.name = "innerEar";
    earPivot.add(innerMesh);

    bodyRig.add(earPivot);
    ears.push(earPivot);
  });

  const carrots = [];
  const leafGeo = new THREE.SphereGeometry(0.072, 18, 14);
  leafGeo.scale(1.45, 0.68, 0.62);
  [-1, 1].forEach((side) => {
    const carrotGroup = new THREE.Group();
    carrotGroup.name = side < 0 ? "carrotL" : "carrotR";
    carrotGroup.position.set(side * 0.51, 1.275, 0.255);
    carrotGroup.rotation.set(0.05, -side * 0.24, -side * modelParams.carrotTilt);

    const cMesh = new THREE.Mesh(createPlumpCarrotGeometry(side), carrotMat);
    cMesh.name = side < 0 ? "carrotBodyL" : "carrotBodyR";
    carrotGroup.add(cMesh);

    const leafSpecs = [
      { dy: 0.065, dz: 0.015, rz: 0.48 },
      { dy: 0.0, dz: 0.02, rz: 0.0 },
      { dy: -0.065, dz: 0.015, rz: -0.48 }
    ];
    leafSpecs.forEach((spec, idx) => {
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.name = `carrotLeaf_${side < 0 ? "L" : "R"}_${idx}`;
      leaf.position.set(side * 0.33, spec.dy, spec.dz);
      leaf.rotation.z = side * spec.rz;
      carrotGroup.add(leaf);
    });

    bodyRig.add(carrotGroup);
    carrots.push(carrotGroup);
  });

  const outlineMat = applyToonCelStyle(pivot, modelParams.outlineThickness, new Set(["innerEar"]));

  let currentExpr = "watch";
  function setExpression(expr) {
    if (expr === currentExpr) return;
    currentExpr = expr;
    if (!faceCache[expr]) {
      faceCache[expr] = createNousagiFaceTexture(expr);
    }
    faceMat.map = faceCache[expr];
    faceMat.needsUpdate = true;
  }

  const innerEarToonMats = [];
  ears.forEach((ep) => {
    ep.traverse((child) => {
      if (child.isMesh && child.name === "innerEar" && child.material && child.material.color) {
        innerEarToonMats.push(child.material);
      }
    });
  });

  function applyModelParams(params) {
    outlineMat.uniforms.uThickness.value = params.outlineThickness;
    const ms = clamp(params.modelScale ?? 1.0, 0.6, 1.6);
    bodyRig.scale.set(params.bodyScaleX * ms, params.bodyScaleY * ms, params.bodyScaleX * ms);
    ears[0].position.x = -params.earSpread;
    ears[1].position.x = params.earSpread;
    ears[0].scale.setScalar(params.earScale);
    ears[1].scale.setScalar(params.earScale);
    carrots[0].rotation.z = params.carrotTilt;
    carrots[1].rotation.z = -params.carrotTilt;
    carrots[0].scale.setScalar(params.carrotScale);
    carrots[1].scale.setScalar(params.carrotScale);
    tailPivot.scale.setScalar(params.tailScale);
    const targetHex = params.innerEarColor === "pink" ? INNER_EAR_PALETTE.pink : INNER_EAR_PALETTE.gray;
    innerEarToonMats.forEach((m) => {
      m.color.setHex(targetHex);
    });
  }

  applyModelParams(modelParams);

  return {
    root,
    pivot,
    kind: "nousagi",
    parts: { ears, tail: tailPivot, body, carrots, bodyRig },
    setExpression,
    applyModelParams
  };
}


const PARTICLE_TEXTURE_CACHE = {};

function getActionParticleTexture(symbol, color, strokeColor) {
  const key = `${symbol}|${color}|${strokeColor}`;
  if (PARTICLE_TEXTURE_CACHE[key]) return PARTICLE_TEXTURE_CACHE[key];
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = "900 74px -apple-system, BlinkMacSystemFont, 'PingFang TC', 'Noto Sans TC', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 14;
  ctx.strokeStyle = strokeColor;
  ctx.strokeText(symbol, 64, 68);
  ctx.fillStyle = color;
  ctx.fillText(symbol, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  PARTICLE_TEXTURE_CACHE[key] = tex;
  return tex;
}

function createActionParticleSystem() {
  const group = new THREE.Group();
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.SpriteMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      opacity: 0
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 10;
    group.add(sprite);
    slots.push({ sprite, mat, texKey: "" });
  }
  return { group, slots };
}

function updateActionParticles(particleSys, action, t, cfg, actionScale, opts = {}) {
  if (!particleSys) return;
  const pSpeed = clamp(cfg.particleSpeed ?? 1.0, 0.25, 2.5);
  const pSize = clamp(cfg.particleSize ?? 1.0, 0.4, 2.2);
  const pRate = clamp(cfg.particleRate ?? 1.0, 0.25, 2.5);

  let mode = null;
  if (action === "snore") {
    mode = { symbols: ["Z", "z", "Z", "z"], color: "#6859b8", stroke: "#ffffff", baseScale: 0.42, rise: 1.05, driftX: 0.44, baseY: 1.56, baseX: 0.34 };
  } else if (action === "nap" && opts.napSleeping) {
    mode = { symbols: ["z", "z"], color: "#7f72c4", stroke: "#ffffff", baseScale: 0.30, rise: 0.72, driftX: 0.28, baseY: 1.52, baseX: 0.30 };
  } else if (action === "hum") {
    const beatBoost = 1 + (opts.humBeatPulse ?? 0) * 0.14;
    mode = { symbols: ["♪", "♫", "♪", "♫"], color: "#2b88c9", stroke: "#ffffff", baseScale: 0.44 * beatBoost, rise: 1.02, driftX: 0.42, baseY: 1.56, baseX: 0.0 };
  } else if (action === "startle" && opts.startleBurst) {
    mode = { symbols: ["!", "!"], color: "#e5484d", stroke: "#ffffff", baseScale: 0.46, rise: 0.36, driftX: 0.22, baseY: 1.62, baseX: 0.62 };
  } else if (action === "pet_lv2") {
    const heartBoost = 1 + (opts.petHeartPulse ?? 0) * 0.16;
    mode = { symbols: ["♥", "♥", "♥"], color: "#e85d8a", stroke: "#ffffff", baseScale: 0.40 * heartBoost, rise: 0.94, driftX: 0.36, baseY: 1.64, baseX: 0.0 };
  } else if (action === "pet_lv3") {
    const heartBoost = 1 + (opts.petHeartPulse ?? 0) * 0.14;
    mode = { symbols: ["♥", "✦", "♥", "♪"], color: "#e85d8a", stroke: "#ffffff", baseScale: 0.44 * heartBoost, rise: 1.02, driftX: 0.48, baseY: 1.48, baseX: 0.0 };
  } else if (action === "dizzy" && (opts.dizzyStarsFade ?? 1) > 0.05) {
    mode = { symbols: ["★", "★", "★", "★"], color: "#f2b918", stroke: "#241f24", baseScale: 0.36 * (opts.dizzyStarsFade ?? 1), rise: 0.0, driftX: 0.70, baseY: 2.06, baseX: 0.0, orbit: true, fade: opts.dizzyStarsFade ?? 1 };
  }

  if (!mode) {
    particleSys.slots.forEach((slot) => {
      slot.sprite.visible = false;
    });
    return;
  }

  const activeCount = clamp(Math.round(mode.symbols.length * clamp(pRate, 0.5, 1.4)), 1, particleSys.slots.length);
  const baseTime = opts.phase !== undefined ? opts.phase * 2.6 + 0.55 : t;

  particleSys.slots.forEach((slot, idx) => {
    if (idx >= activeCount) {
      slot.sprite.visible = false;
      return;
    }
    const sym = mode.symbols[idx % mode.symbols.length];
    const texKey = `${sym}|${mode.color}|${mode.stroke}`;
    if (slot.texKey !== texKey) {
      slot.mat.map = getActionParticleTexture(sym, mode.color, mode.stroke);
      slot.mat.needsUpdate = true;
      slot.texKey = texKey;
    }
    slot.sprite.visible = true;

    if (mode.orbit) {
      const ang = baseTime * 2.8 * pSpeed + (idx / activeCount) * Math.PI * 2;
      const rad = mode.driftX * actionScale;
      slot.sprite.position.set(
        Math.cos(ang) * rad,
        (mode.baseY + Math.sin(baseTime * 3.2 + idx) * 0.08) * actionScale,
        Math.sin(ang) * rad
      );
      const sc = mode.baseScale * pSize * actionScale;
      slot.sprite.scale.set(sc, sc, 1);
      slot.mat.opacity = 0.96 * (mode.fade ?? 1);
      return;
    }

    const cycleLen = 2.2 / pSpeed;
    const rawU = (baseTime / cycleLen + idx / activeCount) % 1;
    const u = rawU < 0 ? rawU + 1 : rawU;
    const fadeIn = smooth01(u / 0.18);
    const fadeOut = smooth01((1 - u) / 0.24);
    const alpha = Math.min(fadeIn, fadeOut) * 0.96;

    const sideBias = mode.baseX === 0 ? ((idx % 2 === 0 ? -1 : 1) * (0.24 + 0.14 * u)) : (mode.baseX + u * mode.driftX);
    const sway = Math.sin(u * Math.PI * 2.4 + idx * 1.3) * 0.11;
    const yPos = (mode.baseY + u * mode.rise) * actionScale;
    const xPos = (sideBias + sway) * actionScale;
    const zPos = (0.34 + idx * 0.04) * actionScale;

    slot.sprite.position.set(xPos, yPos, zPos);
    const grow = lerp(0.58, 1.18, smooth01(u));
    const sc = mode.baseScale * pSize * grow * actionScale;
    slot.sprite.scale.set(sc, sc, 1);
    slot.mat.opacity = alpha;
  });
}

function createStarRing() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    emissive: 0xffb703,
    emissiveIntensity: 0.55,
    roughness: 0.25
  });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), mat);
    star.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62);
    g.add(star);
  }
  g.position.set(0, 2.02, 0);
  g.visible = false;
  return g;
}

function createContactShadow() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(0x281e26) },
      uOpacity: { value: 0.32 },
      uBlur: { value: 0.18 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uBlur;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        p.y *= 1.08;
        float d = length(p);
        float inner = clamp(0.76 - uBlur * 0.72, 0.0, 0.74);
        float edge = clamp(0.86 + uBlur * 0.14, 0.86, 1.0);
        float alpha = smoothstep(edge, inner, d) * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.008;
  return mesh;
}

function setupStage(canvas, width, height, camY = 1.98, camZ = 7.45, lookY = 1.58) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  camera.position.set(0, camY, camZ);
  camera.lookAt(0, lookY, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xf8f8fc, 1.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.45);
  key.position.set(3.2, 5.5, 4.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe6deff, 0.6);
  rim.position.set(-3.4, 2.8, -3.2);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff4de, 0.8);
  fill.position.set(0.4, -1.0, 4.6);
  scene.add(fill);

  const holder = new THREE.Group();
  const shadow = createContactShadow();
  const stars = createStarRing();
  const particles = createActionParticleSystem();
  holder.add(shadow);
  holder.add(stars);
  holder.add(particles.group);
  scene.add(holder);

  return { renderer, scene, camera, holder, shadow, stars, particles };
}

function loadPoyoyoModel() {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.load("./poyoyo.glb", (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 1.85 / maxDim;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      const root = new THREE.Group();
      const pivot = new THREE.Group();
      pivot.add(model);
      root.add(pivot);

      applyToonCelStyle(
        model,
        0.022,
        new Set(["eyes_5", "fang_6", "bandage_2", "hairsides_7", "Object_15", "Object_17", "Object_7", "Object_19"])
      );

      const parts = {
        tail: model.getObjectByName("ribbonBack.004_9"),
        bellL: model.getObjectByName("bellL_3"),
        bellR: model.getObjectByName("bellR_4"),
        eyes: model.getObjectByName("eyes_5"),
        horns: model.getObjectByName("horns_8"),
        stripsL: model.getObjectByName("stripsL_13"),
        stripsR: model.getObjectByName("stripsR_14"),
        stripsF: model.getObjectByName("stripsFront_11")
      };

      const base = {};
      Object.entries(parts).forEach(([k, obj]) => {
        if (obj) {
          base[k] = {
            pos: obj.position.clone(),
            rot: obj.rotation.clone(),
            scale: obj.scale.clone()
          };
        }
      });

      resolve({ root, pivot, kind: "poyoyo", parts, base });
    }, undefined, reject);
  });
}

function animateRig(rig, shadow, stars, rawAction, t, yaw, dt, opts = {}, particleSys = null) {
  if (!rig) return null;
  const action = resolveActionKey(rawAction);
  const p = rig.pivot;
  const cfg = activeMotionPresets[action] || activeMotionPresets.watch;
  const f = Math.max(0.2, cfg.hopFreq || 1.6);
  const actionScale = clamp(cfg.modelScale ?? 1.0, 0.6, 1.6);

  let sx = 1;
  let sy = 1;
  let sz = 1;
  let py = 0;
  let rx = 0;
  let rz = 0;
  let spin = 0;
  let blink = Math.sin(t * 0.9) > 0.988 ? 0.14 : 1.0;
  let tailWag = Math.sin(t * Math.max(1.6, f * 1.4)) * cfg.tailWag;
  let bellSwing = 0;
  let earPitch = cfg.earPitch;
  let earPitchL = null;
  let earPitchR = null;
  let earBendL = cfg.earBendL;
  let earBendR = cfg.earBendR;
  let expr = cfg.expr || "watch";
  let stageLabel = "Ground 待機";
  let refHopHeight = Math.max(0.12, cfg.hopHeight || 0.25);
  let sprawlBoost = 0;
  let napSleeping = false;
  let startleBurst = false;
  let humBeatPulse = 0;
  let petHeartPulse = 0;
  let dizzyStarsVisible = action === "dizzy";
  let dizzyStarsFade = 1.0;

  const isHopMotion =
    action === "sneak_hop" ||
    action === "beckon_hop" ||
    action === "return_home";

  if (isHopMotion) {
    const effectiveSpeed = opts.speed !== undefined ? opts.speed : cfg.moveSpeed;
    const speedNorm = action === "beckon_hop" ? clamp((effectiveSpeed - 12) / 38, 0, 1) : 0.5;
    const freqMul = action === "beckon_hop" ? lerp(0.76, 1.32, speedNorm) : 1.0;
    const cycleDur = 1 / Math.max(0.25, f * freqMul);
    const pauseExtra = action === "sneak_hop" ? clamp(cfg.pauseSec || 0, 0, 1.5) : 0;
    const totalDur = cycleDur + pauseExtra;

    let phase = 0;
    if (opts.phase !== undefined) {
      phase = opts.phase;
    } else {
      const localT = ((t - (opts.replayOrigin || 0)) % totalDur + totalDur) % totalDur;
      if (localT >= cycleDur) {
        phase = 0;
      } else {
        phase = localT / cycleDur;
      }
    }

    const evalCfg = action === "beckon_hop" ? { ...cfg, _mode: "beckon_hop" } : cfg;
    const hop = evaluateHopCycle(phase, evalCfg, speedNorm);
    py = rig.kind === "nousagi" ? hop.py : hop.py * 0.55;
    sx = hop.sx;
    sy = hop.sy;
    sz = hop.sz;
    rx = cfg.tiltX + hop.rxOffset;
    rz = Math.sin(phase * Math.PI * 2) * cfg.bodyTilt;
    earPitch = cfg.earPitch + hop.earPitchDelta;
    earBendL = cfg.earBendL + hop.earFlapDelta;
    earBendR = cfg.earBendR + hop.earFlapDelta;
    bellSwing = Math.sin(phase * Math.PI * 2) * 0.14;
    stageLabel = hop.stageLabel;
    refHopHeight = hop.refHopHeight;

    if (action === "beckon_hop" && speedNorm < 0.35 && expr === "pet_lv2") {
      expr = "pet_lv1";
    }
    if (action === "return_home" && opts.isPausing) {
      py = 0;
      sx = 1.03;
      sy = 0.94;
      sz = 1.03;
      rx = cfg.tiltX + 0.06;
      rz = Math.sin(t * 1.4) * 0.04;
      earPitch = cfg.earPitch - 0.14;
      stageLabel = "Pause 失落停頓";
    }
    if (action === "sneak_hop" && pauseExtra > 0 && opts.phase === undefined) {
      const localT = ((t - (opts.replayOrigin || 0)) % totalDur + totalDur) % totalDur;
      if (localT >= cycleDur) {
        py = 0;
        sy = 1 - cfg.anticipationSquash * 0.45;
        sx = 1 / Math.sqrt(sy);
        sz = sx;
        stageLabel = "Pause 偷看停頓";
      }
    }
  } else if (action === "pet_lv1") {
    const p1 = evaluatePetLv1Cycle(t, cfg, opts);
    py = p1.py;
    sx = p1.sx;
    sy = p1.sy;
    sz = p1.sz;
    rx = p1.rx;
    rz = p1.rz;
    earPitchL = p1.earPitchL;
    earPitchR = p1.earPitchR;
    earBendL = p1.earBendL;
    earBendR = p1.earBendR;
    tailWag = p1.tailWag;
    bellSwing = Math.sin(t * f) * 0.10;
    blink = 0.52;
    expr = p1.expr;
    stageLabel = p1.stageLabel;
    refHopHeight = p1.refHopHeight;
    sprawlBoost = p1.sprawlBoost;
  } else if (action === "pet_lv2") {
    const p2 = evaluatePetLv2Cycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? p2.py : p2.py * 0.55;
    sx = p2.sx;
    sy = p2.sy;
    sz = p2.sz;
    rx = p2.rx;
    rz = p2.rz;
    earPitchL = p2.earPitchL;
    earPitchR = p2.earPitchR;
    earBendL = p2.earBendL;
    earBendR = p2.earBendR;
    tailWag = p2.tailWag;
    bellSwing = Math.sin(t * f * 1.2) * 0.16;
    blink = 0.24;
    expr = p2.expr;
    stageLabel = p2.stageLabel;
    refHopHeight = p2.refHopHeight;
    sprawlBoost = p2.sprawlBoost;
    petHeartPulse = p2.petHeartPulse;
  } else if (action === "pet_lv3") {
    const p3 = evaluatePetLv3Cycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? p3.py : p3.py * 0.55;
    sx = p3.sx;
    sy = p3.sy;
    sz = p3.sz;
    rx = p3.rx;
    rz = p3.rz;
    earPitchL = p3.earPitchL;
    earPitchR = p3.earPitchR;
    earBendL = p3.earBendL;
    earBendR = p3.earBendR;
    tailWag = p3.tailWag;
    bellSwing = Math.sin(t * f * 0.9) * 0.12;
    blink = 0.12;
    expr = p3.expr;
    stageLabel = p3.stageLabel;
    refHopHeight = p3.refHopHeight;
    sprawlBoost = p3.sprawlBoost;
    petHeartPulse = p3.petHeartPulse;
  } else if (action === "dizzy") {
    const dz = evaluateDizzyCycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? dz.py : dz.py * 0.55;
    sx = dz.sx;
    sy = dz.sy;
    sz = dz.sz;
    rx = dz.rx;
    rz = dz.rz;
    spin = dz.spin;
    earPitchL = dz.earPitchL;
    earPitchR = dz.earPitchR;
    earBendL = dz.earBendL;
    earBendR = dz.earBendR;
    tailWag = dz.tailWag;
    bellSwing = Math.sin(t * f * 1.1) * 0.18;
    blink = dz.expr === "blink" ? 0.12 : 1.0;
    expr = dz.expr;
    stageLabel = dz.stageLabel;
    refHopHeight = dz.refHopHeight;
    sprawlBoost = dz.sprawlBoost;
    dizzyStarsVisible = dz.starsVisible;
    dizzyStarsFade = dz.starsFade;
  } else if (action === "hop") {
    const joy = evaluateJoyHopBurst(t, cfg, opts);
    py = rig.kind === "nousagi" ? joy.py : joy.py * 0.55;
    sx = joy.sx;
    sy = joy.sy;
    sz = joy.sz;
    rx = joy.rx;
    rz = joy.rz;
    earPitchL = joy.earPitchL;
    earPitchR = joy.earPitchR;
    earBendL = joy.earBendL;
    earBendR = joy.earBendR;
    tailWag = joy.tailWag;
    bellSwing = Math.sin(t * f * 2) * 0.14;
    expr = joy.expr;
    stageLabel = joy.stageLabel;
    refHopHeight = joy.refHopHeight;
  } else if (action === "cute_pose") {
    const cute = evaluateCutePoseCycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? cute.py : cute.py * 0.55;
    sx = cute.sx;
    sy = cute.sy;
    sz = cute.sz;
    rx = cute.rx;
    rz = cute.rz;
    earPitchL = cute.earPitchL;
    earPitchR = cute.earPitchR;
    earBendL = cute.earBendL;
    earBendR = cute.earBendR;
    tailWag = cute.tailWag;
    bellSwing = Math.sin(t * f) * 0.12;
    expr = cute.expr;
    stageLabel = cute.stageLabel;
    refHopHeight = cute.refHopHeight;
  } else if (action === "nap") {
    const nap = evaluateNapCycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? nap.py : nap.py * 0.55;
    sx = nap.sx;
    sy = nap.sy;
    sz = nap.sz;
    rx = nap.rx;
    rz = nap.rz;
    earPitchL = nap.earPitchL;
    earPitchR = nap.earPitchR;
    earBendL = nap.earBendL;
    earBendR = nap.earBendR;
    tailWag = nap.tailWag;
    expr = nap.expr;
    blink = expr === "nap" ? 0.22 : (expr === "blink" ? 0.10 : 1.0);
    stageLabel = nap.stageLabel;
    refHopHeight = nap.refHopHeight;
    sprawlBoost = nap.sprawlBoost;
    napSleeping = nap.isSleepingParticle;
  } else if (action === "snore") {
    const snore = evaluateSnoreCycle(t, cfg, opts);
    py = snore.py;
    sx = snore.sx;
    sy = snore.sy;
    sz = snore.sz;
    rx = snore.rx;
    rz = snore.rz;
    earPitchL = snore.earPitchL;
    earPitchR = snore.earPitchR;
    earBendL = snore.earBendL;
    earBendR = snore.earBendR;
    tailWag = snore.tailWag;
    expr = snore.expr;
    blink = 0.08;
    stageLabel = snore.stageLabel;
    refHopHeight = snore.refHopHeight;
    sprawlBoost = snore.sprawlBoost;
  } else if (action === "stretch") {
    const stPose = evaluateStretchCycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? stPose.py : stPose.py * 0.55;
    sx = stPose.sx;
    sy = stPose.sy;
    sz = stPose.sz;
    rx = stPose.rx;
    rz = stPose.rz;
    earPitchL = stPose.earPitchL;
    earPitchR = stPose.earPitchR;
    earBendL = stPose.earBendL;
    earBendR = stPose.earBendR;
    tailWag = stPose.tailWag;
    expr = stPose.expr;
    blink = expr === "blink" ? 0.12 : (expr === "pet_lv1" ? 0.45 : 1.0);
    stageLabel = stPose.stageLabel;
    refHopHeight = stPose.refHopHeight;
  } else if (action === "wander") {
    if (opts.wanderMoving && opts.phase !== undefined) {
      const hop = evaluateHopCycle(opts.phase, cfg, 0.5);
      py = rig.kind === "nousagi" ? hop.py : hop.py * 0.55;
      sx = hop.sx;
      sy = hop.sy;
      sz = hop.sz;
      rx = (cfg.tiltX ?? 0.06) + hop.rxOffset;
      rz = Math.sin(opts.phase * Math.PI * 2) * cfg.bodyTilt;
      earPitch = (cfg.earPitch ?? -0.06) + hop.earPitchDelta;
      earBendL = (cfg.earBendL ?? 0) + hop.earFlapDelta;
      earBendR = (cfg.earBendR ?? 0) + hop.earFlapDelta;
      bellSwing = Math.sin(opts.phase * Math.PI * 2) * 0.14;
      stageLabel = "Wander 輕快小碎跳前進";
      refHopHeight = hop.refHopHeight;
    } else {
      const wPose = evaluateWanderCycle(t, cfg, opts);
      py = rig.kind === "nousagi" ? wPose.py : wPose.py * 0.55;
      sx = wPose.sx;
      sy = wPose.sy;
      sz = wPose.sz;
      rx = wPose.rx;
      rz = wPose.rz;
      spin = wPose.spin;
      earPitchL = wPose.earPitchL;
      earPitchR = wPose.earPitchR;
      earBendL = wPose.earBendL;
      earBendR = wPose.earBendR;
      tailWag = wPose.tailWag;
      bellSwing = Math.sin(t * f * 2) * 0.12;
      expr = wPose.expr;
      blink = expr === "blink" ? 0.12 : 1.0;
      stageLabel = wPose.stageLabel;
      refHopHeight = wPose.refHopHeight;
      sprawlBoost = wPose.sprawlBoost;
    }
  } else if (action === "shake_body") {
    const sh = evaluateShakeBodyCycle(t, cfg, opts);
    py = rig.kind === "nousagi" ? sh.py : sh.py * 0.55;
    sx = sh.sx;
    sy = sh.sy;
    sz = sh.sz;
    rx = sh.rx;
    rz = sh.rz;
    spin = sh.spin;
    earPitchL = sh.earPitchL;
    earPitchR = sh.earPitchR;
    earBendL = sh.earBendL;
    earBendR = sh.earBendR;
    tailWag = sh.tailWag;
    bellSwing = sh.bellSwing;
    expr = sh.expr;
    blink = expr === "blink" ? 0.12 : (expr === "pet_lv2" ? 0.25 : 1.0);
    stageLabel = sh.stageLabel;
    refHopHeight = sh.refHopHeight;
    sprawlBoost = sh.sprawlBoost;
  } else if (action === "sniff") {
    const sn = evaluateSniffCycle(t, cfg, opts);
    py = sn.py;
    sx = sn.sx;
    sy = sn.sy;
    sz = sn.sz;
    rx = sn.rx;
    rz = sn.rz;
    spin = sn.spin;
    earPitchL = sn.earPitchL;
    earPitchR = sn.earPitchR;
    earBendL = sn.earBendL;
    earBendR = sn.earBendR;
    tailWag = sn.tailWag;
    expr = sn.expr;
    blink = expr === "blink" ? 0.12 : 1.0;
    stageLabel = sn.stageLabel;
    refHopHeight = sn.refHopHeight;
    sprawlBoost = sn.sprawlBoost;
  } else if (action === "play_spin") {
    const ps = evaluatePlaySpinCycle(t, cfg, opts);
    py = ps.py;
    sx = ps.sx;
    sy = ps.sy;
    sz = ps.sz;
    rx = ps.rx;
    rz = ps.rz;
    spin = ps.spin;
    earPitchL = ps.earPitchL;
    earPitchR = ps.earPitchR;
    earBendL = ps.earBendL;
    earBendR = ps.earBendR;
    tailWag = ps.tailWag;
    expr = ps.expr;
    blink = expr === "blink" ? 0.12 : 1.0;
    stageLabel = ps.stageLabel;
    refHopHeight = ps.refHopHeight;
    sprawlBoost = ps.sprawlBoost;
  } else if (action === "hum") {
    const hm = evaluateHumCycle(t, cfg, opts);
    py = hm.py;
    sx = hm.sx;
    sy = hm.sy;
    sz = hm.sz;
    rx = hm.rx;
    rz = hm.rz;
    spin = hm.spin;
    earPitchL = hm.earPitchL;
    earPitchR = hm.earPitchR;
    earBendL = hm.earBendL;
    earBendR = hm.earBendR;
    tailWag = hm.tailWag;
    expr = hm.expr;
    stageLabel = hm.stageLabel;
    refHopHeight = hm.refHopHeight;
    sprawlBoost = hm.sprawlBoost;
    humBeatPulse = hm.humBeatPulse;
  } else if (action === "startle") {
    const stf = evaluateStartleCycle(t, cfg, opts);
    py = stf.py;
    sx = stf.sx;
    sy = stf.sy;
    sz = stf.sz;
    rx = stf.rx;
    rz = stf.rz;
    spin = stf.spin;
    earPitchL = stf.earPitchL;
    earPitchR = stf.earPitchR;
    earBendL = stf.earBendL;
    earBendR = stf.earBendR;
    tailWag = stf.tailWag;
    expr = stf.expr;
    blink = expr === "blink" ? 0.12 : 1.0;
    stageLabel = stf.stageLabel;
    refHopHeight = stf.refHopHeight;
    sprawlBoost = stf.sprawlBoost;
    startleBurst = stf.startleBurst;
  } else {
    const watch = evaluateWatchCycle(t, cfg, yaw, opts);
    py = watch.py;
    sx = watch.sx;
    sy = watch.sy;
    sz = watch.sz;
    rx = watch.rx;
    rz = watch.rz;
    earPitchL = watch.earPitchL;
    earPitchR = watch.earPitchR;
    earBendL = watch.earBendL;
    earBendR = watch.earBendR;
    tailWag = watch.tailWag;
    expr = watch.expr;
    blink = watch.isBlinking ? 0.14 : 1.0;
    stageLabel = watch.stageLabel;
    refHopHeight = watch.refHopHeight;
  }

  const targetEarPitchL = earPitchL !== null ? earPitchL : earPitch;
  const targetEarPitchR = earPitchR !== null ? earPitchR : earPitch;

  const smoothRate = (isHopMotion || action === "hop" || action === "wander" || action === "shake_body" || action === "sniff" || action === "play_spin" || action === "startle" || action === "dizzy") ? 26.0 : ((action === "cute_pose" || action === "nap" || action === "stretch" || action === "hum" || action === "pet_lv1" || action === "pet_lv2" || action === "pet_lv3") ? 18.0 : 10.0);
  const smooth = opts.instant ? 1 : clamp((dt || 0.016) * smoothRate, 0.12, 1);
  if (!rig.pose) {
    rig.pose = {
      sx: 1, sy: 1, sz: 1, py: 0, rx: 0, rz: 0,
      tailWag: 0, bellSwing: 0,
      earPitchL: 0, earPitchR: 0, earBendL: 0, earBendR: 0
    };
  }
  const rp = rig.pose;
  rp.sx = lerp(rp.sx, sx, smooth);
  rp.sy = lerp(rp.sy, sy, smooth);
  rp.sz = lerp(rp.sz, sz, smooth);
  rp.py = lerp(rp.py, py, smooth);
  rp.rx = lerp(rp.rx, rx + (opts.gazePitch || 0), smooth);
  rp.rz = lerp(rp.rz, rz, smooth);
  rp.tailWag = lerp(rp.tailWag, tailWag, smooth);
  rp.bellSwing = lerp(rp.bellSwing, bellSwing, smooth);
  rp.earPitchL = lerp(rp.earPitchL, targetEarPitchL, smooth);
  rp.earPitchR = lerp(rp.earPitchR, targetEarPitchR, smooth);
  rp.earBendL = lerp(rp.earBendL, earBendL, smooth);
  rp.earBendR = lerp(rp.earBendR, earBendR, smooth);

  p.scale.set(rp.sx * actionScale, rp.sy * actionScale, rp.sz * actionScale);
  p.position.y = rp.py * actionScale;
  p.rotation.set(rp.rx, yaw + spin, rp.rz);

  const shadowOpt = evaluateShadowOptics(rp.py, rp.sy, cfg, refHopHeight, sprawlBoost);
  const finalShadowScale = shadowOpt.scale * actionScale * clamp(activeModelParams.modelScale ?? 1.0, 0.6, 1.6);
  shadow.scale.set(finalShadowScale, finalShadowScale, 1);
  if (shadow.material && shadow.material.uniforms) {
    shadow.material.uniforms.uOpacity.value = shadowOpt.opacity;
    shadow.material.uniforms.uBlur.value = shadowOpt.blur;
  }

  const pSpeed = clamp(cfg.particleSpeed ?? 1.0, 0.25, 2.5);
  const pSize = clamp(cfg.particleSize ?? 1.0, 0.4, 2.2);
  stars.visible = action === "dizzy" && dizzyStarsVisible;
  if (stars.visible) {
    const starTime = opts.phase !== undefined ? opts.phase * 2.6 + 0.55 : t;
    stars.rotation.y = starTime * 2.8 * pSpeed;
    stars.position.y = (2.04 + Math.sin(starTime * 3.2 * pSpeed) * 0.06) * actionScale;
    stars.scale.setScalar(pSize * dizzyStarsFade * actionScale);
  }
  updateActionParticles(particleSys, action, t, cfg, actionScale * clamp(activeModelParams.modelScale ?? 1.0, 0.6, 1.6), {
    phase: opts.phase,
    napSleeping,
    startleBurst,
    humBeatPulse,
    petHeartPulse,
    dizzyStarsFade
  });

  if (rig.kind === "poyoyo" && rig.base) {
    const { parts, base } = rig;
    if (parts.tail && base.tail) {
      parts.tail.rotation.z = base.tail.rot.z + rp.tailWag;
    }
    if (parts.bellL && base.bellL) {
      parts.bellL.rotation.z = base.bellL.rot.z + rp.bellSwing;
    }
    if (parts.bellR && base.bellR) {
      parts.bellR.rotation.z = base.bellR.rot.z - rp.bellSwing;
    }
    if (parts.eyes && base.eyes) {
      parts.eyes.scale.y = base.eyes.scale.y * blink;
    }
    if (parts.horns && base.horns) {
      const lift = action === "startle" ? 0.07 : 0;
      parts.horns.position.y = lerp(parts.horns.position.y, base.horns.pos.y + lift, smooth);
    }
  } else if (rig.kind === "nousagi") {
    rig.setExpression(expr);
    const [eL, eR] = rig.parts.ears;
    const baseTilt = activeModelParams.earTilt;
    eL.rotation.x = -0.03 + rp.earPitchL;
    eR.rotation.x = -0.03 + rp.earPitchR;
    eL.rotation.z = baseTilt + rp.earBendL;
    eR.rotation.z = -baseTilt - rp.earBendR;
    rig.parts.tail.rotation.y = rp.tailWag * 1.4;
    rig.parts.tail.rotation.z = rp.tailWag * 0.6;
  }

  return {
    py: rp.py,
    sy: rp.sy,
    stageLabel,
    shadow: shadowOpt
  };
}

const ACTION_FOCUS_META = {
  play_spin: {
    title: "本單焦點：play_spin 原地轉圈玩耍（蓄力反扭・離地 360°/多圈流暢旋轉・雙耳離心外張・落地壓扁與餘韻停住）",
    keys: ["spinTurns", "hopHeight", "hopFreq", "earCentrifugal", "anticipationSquash", "airStretch", "landingSquash", "landingRecoil", "earSwingAmp", "earLag", "bodyTilt", "pauseSec", "shadowPeakScale", "shadowPeakBlur"]
  },
  hum: {
    title: "本單焦點：hum 開心哼歌搖擺（^ ^ 瞇眼腮紅・節拍左右搖擺與上下律動・雙耳交替彈動・♪ 音符粒子微調）",
    keys: ["hopFreq", "bodyTilt", "humBeatBounce", "earAltBounce", "hopHeight", "earLag", "particleSpeed", "particleSize", "particleRate", "tailWag", "tiltX", "pauseSec"]
  },
  startle: {
    title: "本單焦點：startle 受驚嚇彈起（極短定格・高高彈起拉長＋雙耳炸直・最高點微抖・重重落地壓扁＋驚魂左右張望）",
    keys: ["hopHeight", "startleFreezeSec", "airStretch", "trembleAmp", "landingSquash", "landingRecoil", "startleLookAmp", "earPitch", "earBendL", "earBendR", "shadowPeakScale", "shadowPeakBlur", "exprHoldSec", "particleSpeed", "particleSize"]
  },
  wander: {
    title: "精雕包 3 焦點：wander 自由漫步小跳（選點平滑轉身・輕快小碎跳物理與影子・抵達好奇停頓張望）",
    keys: ["hopHeight", "hopFreq", "burstCount", "moveSpeed", "wanderRadius", "wanderLookAmp", "turnSpeed", "pauseSec", "anticipationSquash", "airStretch", "landingSquash", "landingRecoil", "shadowPeakScale", "shadowPeakBlur"]
  },
  shake_body: {
    title: "精雕包 3 焦點：shake_body 甩身體抖毛（蓄力微蹲・縱軸高頻抖動・雙耳與尾巴延遲甩動慣性・豎耳平復）",
    keys: ["hopFreq", "shakeTwist", "bodyTilt", "earSwingAmp", "earLag", "tailWag", "anticipationSquash", "earPitch", "pauseSec", "exprHoldSec"]
  },
  sniff: {
    title: "精雕包 3 焦點：sniff 低頭左右嗅聞探索（前傾壓低・左嗅兩下右嗅兩下抽動・雙耳前傾警戒感）",
    keys: ["tiltX", "sniffYawAmp", "sniffTwitch", "hopFreq", "landingSquash", "earPitch", "earBendL", "earBendR", "earSwingAmp", "pauseSec", "tailWag"]
  },
  nap: {
    title: "精雕包 2 焦點：nap 打盹點頭（半閉眼・前傾點頭深度・驚醒回彈力道・雙耳無力微垂）",
    keys: ["nodDepth", "joltStrength", "hopFreq", "breathAmp", "earPitch", "earSwingAmp", "earLag", "bodyTilt", "pauseSec", "exprHoldSec", "particleSpeed", "particleSize"]
  },
  snore: {
    title: "精雕包 2 焦點：snore 熟睡打呼（攤圓貼地・紮實影子・慢速呼吸・軟塌雙耳・Zzz 漂浮粒子）",
    keys: ["landingSquash", "breathAmp", "hopFreq", "pauseSec", "shadowBaseScale", "shadowPeakScale", "earPitch", "earBendL", "earBendR", "particleSpeed", "particleSize", "particleRate"]
  },
  stretch: {
    title: "精雕包 2 焦點：stretch 伸懶腰（向上前拱拉長・直耳微顫抖・頂點停頓・放鬆回彈小抖）",
    keys: ["airStretch", "stretchArch", "trembleAmp", "anticipationSquash", "landingSquash", "landingRecoil", "hopFreq", "earPitch", "earBendL", "earBendR", "exprHoldSec", "pauseSec"]
  },
  watch: {
    title: "精雕包 1 焦點：watch 好奇張望（呼吸・雙耳獨立聆聽・自然眨眼・歪頭前傾）",
    keys: ["breathAmp", "hopFreq", "blinkInterval", "earSwingAmp", "earLag", "bodyTilt", "tiltX", "exprHoldSec"]
  },
  hop: {
    title: "精雕包 1 焦點：hop 原地開心連跳（2–3 連跳節奏・5 段擠壓回彈・雙耳慣性・影子縮放）",
    keys: ["burstCount", "hopHeight", "hopFreq", "pauseSec", "anticipationSquash", "airStretch", "landingSquash", "landingRecoil", "earSwingAmp", "earLag", "shadowPeakScale", "shadowPeakBlur"]
  },
  cute_pose: {
    title: "精雕包 1 焦點：cute_pose 賣萌眨眼擺 Pose（歪頭・一耳微折一耳直立・踮身小晃動・回正）",
    keys: ["bodyTilt", "tiltX", "tipToeLift", "earBendL", "earBendR", "exprHoldSec", "pauseSec", "hopFreq", "earSwingAmp", "earLag"]
  },
  pet_lv1: {
    title: "本單焦點：pet_lv1 輕摸迎合（0–1.5s 輕微瞇眼開心・身體微壓迎合・雙耳向兩側放鬆）",
    keys: ["landingSquash", "petEarFlop", "hopFreq", "breathAmp", "tiltX", "bodyTilt", "earPitch", "earBendL", "earBendR", "earSwingAmp", "earLag", "shadowBaseScale"]
  },
  pet_lv2: {
    title: "本單焦點：pet_lv2 開心大笑（1.5–4s 經典 > < 大笑＋腮紅加深・輕快搖耳・幸福左右晃動・♥ 愛心粒子）",
    keys: ["hopFreq", "bodyTilt", "landingSquash", "hopHeight", "earSwingAmp", "petEarFlop", "earLag", "particleSpeed", "particleSize", "particleRate", "tailWag", "exprHoldSec"]
  },
  pet_lv3: {
    title: "本單焦點：pet_lv3 超軟麻糬融化（4s+ 低壓扁外擴・影子變寬紮實・雙耳軟攤微顫・移開彈性復原・♥✦♪ 粒子）",
    keys: ["petMeltDepth", "petEarFlop", "trembleAmp", "landingRecoil", "shadowBaseScale", "shadowPeakScale", "earPitch", "earBendL", "earBendR", "particleSpeed", "particleSize", "particleRate", "pauseSec"]
  },
  dizzy: {
    title: "本單焦點：dizzy 快速繞圈暈眩（嚴格轉回正面 yaw=0・螺旋暈眩眼與波浪嘴・畫圓搖晃・頭頂旋轉星星環・搖頭清醒）",
    keys: ["dizzyWobble", "bodyTilt", "dizzyShakeAmp", "hopFreq", "turnSpeed", "earSwingAmp", "earLag", "pauseSec", "particleSpeed", "particleSize", "particleRate", "exprHoldSec"]
  },
  sneak_hop: {
    title: "移動焦點：sneak_hop 靜止 10 秒偷靠小碎跳",
    keys: ["moveSpeed", "hopHeight", "hopFreq", "pauseSec", "anticipationSquash", "earPitch", "shadowPeakScale"]
  },
  beckon_hop: {
    title: "移動焦點：beckon_hop 招手跟隨彈跳（12–50 px/s 聯動）",
    keys: ["moveSpeed", "hopHeight", "hopFreq", "anticipationSquash", "airStretch", "landingSquash", "landingRecoil", "shadowPeakScale"]
  },
  return_home: {
    title: "移動焦點：return_home 失落停頓垂耳跳回家",
    keys: ["pauseSec", "moveSpeed", "hopHeight", "hopFreq", "earPitch", "earBendL", "earBendR", "exprHoldSec"]
  }
};

const ACTION_SLIDER_GROUPS = [
  {
    title: "跳躍、連跳與移動物理（Hop, Burst & Locomotion）",
    items: [
      { key: "hopHeight", label: "跳躍高度 hopHeight", min: 0, max: 0.75, step: 0.005 },
      { key: "hopFreq", label: "跳躍／節奏頻率 hopFreq", min: 0.4, max: 16, step: 0.05 },
      { key: "burstCount", label: "原地連跳次數 burstCount", min: 1, max: 4, step: 1 },
      { key: "moveSpeed", label: "移動速度 moveSpeed (px/s)", min: 0, max: 50, step: 0.5 },
      { key: "modelScale", label: "整體模型縮放 modelScale", min: 0.65, max: 1.5, step: 0.01 },
      { key: "pauseSec", label: "停頓時間 pauseSec (s)", min: 0, max: 3.5, step: 0.05 },
      { key: "turnSpeed", label: "轉身角速度 turnSpeed", min: 0.5, max: 4.5, step: 0.05 }
    ]
  },
  {
    title: "5 段擠壓拉伸與慣性重量感（Squash, Stretch & Ear Lag）",
    items: [
      { key: "anticipationSquash", label: "起跳蓄力壓扁 anticipationSquash", min: 0, max: 0.42, step: 0.005 },
      { key: "airStretch", label: "騰空拉長度 airStretch", min: 0, max: 0.45, step: 0.005 },
      { key: "landingSquash", label: "落地壓扁重量感 landingSquash", min: 0, max: 0.45, step: 0.005 },
      { key: "landingRecoil", label: "落地回彈阻尼 landingRecoil", min: 0, max: 1.0, step: 0.01 },
      { key: "earSwingAmp", label: "雙耳擺動幅度 earSwingAmp", min: 0, max: 0.85, step: 0.01 },
      { key: "earLag", label: "雙耳彈性延遲 earLag", min: 0, max: 0.35, step: 0.005 },
      { key: "bodyTilt", label: "身體搖擺角度 bodyTilt", min: -0.35, max: 0.35, step: 0.005 }
    ]
  },
  {
    title: "地面影子光學（離地高度 vs 縮放／柔焦／透明度）",
    items: [
      { key: "shadowBaseScale", label: "影子基準大小 shadowBaseScale", min: 0.5, max: 1.6, step: 0.01 },
      { key: "shadowPeakScale", label: "最高點影子縮放 shadowPeakScale", min: 0.5, max: 1.8, step: 0.01 },
      { key: "shadowPeakOpacity", label: "最高點影子透明度 shadowPeakOpacity", min: 0.02, max: 0.5, step: 0.005 },
      { key: "shadowPeakBlur", label: "最高點影子柔焦 shadowPeakBlur", min: 0.1, max: 1.0, step: 0.01 }
    ]
  },
  {
    title: "姿態細部與表情時機（Pose & Expression）",
    items: [
      { key: "exprHoldSec", label: "表情持續時間 exprHoldSec (s)", min: 0.2, max: 6.0, step: 0.1 },
      { key: "breathAmp", label: "柔和呼吸幅度 breathAmp", min: 0, max: 0.12, step: 0.002 },
      { key: "blinkInterval", label: "自然眨眼間隔 blinkInterval (s)", min: 1.2, max: 6.0, step: 0.1 },
      { key: "tipToeLift", label: "賣萌踮身微抬 tipToeLift", min: 0, max: 0.15, step: 0.002 },
      { key: "tiltX", label: "前後俯仰 tiltX", min: -0.35, max: 0.35, step: 0.01 },
      { key: "earPitch", label: "雙耳基準俯仰 earPitch", min: -0.9, max: 0.4, step: 0.01 },
      { key: "earBendL", label: "左耳彎折 earBendL", min: -0.4, max: 0.8, step: 0.01 },
      { key: "earBendR", label: "右耳彎折 earBendR", min: -0.4, max: 0.8, step: 0.01 },
      { key: "tailWag", label: "尾巴擺動 tailWag", min: 0, max: 0.45, step: 0.01 },
      { key: "spinSpeed", label: "旋轉強度 spinSpeed", min: 0, max: 4.5, step: 0.05 }
    ]
  },
  {
    title: "互動精雕細節（Pet Lv1–3 撫摸融化・Dizzy 暈眩清醒）",
    items: [
      { key: "petMeltDepth", label: "麻糬融化壓扁深度 petMeltDepth", min: 0.12, max: 0.46, step: 0.01 },
      { key: "petEarFlop", label: "摸頭雙耳軟攤角度 petEarFlop", min: 0.04, max: 0.75, step: 0.01 },
      { key: "dizzyWobble", label: "暈眩畫圓前後搖晃 dizzyWobble", min: 0.04, max: 0.38, step: 0.01 },
      { key: "dizzyShakeAmp", label: "清醒前搖頭幅度 dizzyShakeAmp", min: 0.10, max: 0.78, step: 0.02 }
    ]
  },
  {
    title: "情緒演出細節（Play Spin 轉圈・Hum 哼歌・Startle 受驚）",
    items: [
      { key: "spinTurns", label: "轉圈圈數 spinTurns (360°×N)", min: 1, max: 3, step: 1 },
      { key: "earCentrifugal", label: "轉圈雙耳離心外張 earCentrifugal", min: 0.04, max: 0.65, step: 0.01 },
      { key: "humBeatBounce", label: "哼歌節拍上下律動 humBeatBounce", min: 0, max: 0.18, step: 0.005 },
      { key: "earAltBounce", label: "雙耳交替彈動幅度 earAltBounce", min: 0, max: 0.65, step: 0.01 },
      { key: "startleFreezeSec", label: "受驚極短定格時間 startleFreezeSec (s)", min: 0.05, max: 0.45, step: 0.01 },
      { key: "startleLookAmp", label: "驚魂左右張望幅度 startleLookAmp", min: 0.10, max: 0.85, step: 0.02 }
    ]
  },
  {
    title: "探索系細節（Wander 漫步・Shake 抖毛・Sniff 嗅聞）",
    items: [
      { key: "wanderRadius", label: "角落漫步半徑 wanderRadius (px)", min: 30, max: 160, step: 2 },
      { key: "wanderLookAmp", label: "抵達張望幅度 wanderLookAmp", min: 0.05, max: 0.85, step: 0.01 },
      { key: "shakeTwist", label: "抖毛縱軸扭轉 shakeTwist", min: 0.06, max: 0.85, step: 0.01 },
      { key: "sniffYawAmp", label: "嗅聞左右轉頭 sniffYawAmp", min: 0.06, max: 0.75, step: 0.01 },
      { key: "sniffTwitch", label: "鼻子抽動幅度 sniffTwitch", min: 0.01, max: 0.18, step: 0.005 }
    ]
  },
  {
    title: "休憩細節與漂浮粒子（Nap, Stretch & Zzz / ♪ / ♥ / ★ Particles）",
    items: [
      { key: "nodDepth", label: "打盹點頭深度 nodDepth", min: 0.05, max: 0.55, step: 0.01 },
      { key: "joltStrength", label: "驚醒回彈力道 joltStrength", min: 0.1, max: 1.2, step: 0.02 },
      { key: "stretchArch", label: "伸懶腰前拱幅度 stretchArch", min: -0.3, max: 0.42, step: 0.01 },
      { key: "trembleAmp", label: "頂點耳尖微顫 trembleAmp", min: 0, max: 0.15, step: 0.002 },
      { key: "particleSpeed", label: "粒子飄升／旋轉速度 particleSpeed", min: 0.25, max: 2.5, step: 0.05 },
      { key: "particleSize", label: "粒子大小倍率 particleSize", min: 0.4, max: 2.2, step: 0.05 },
      { key: "particleRate", label: "粒子產生頻率 particleRate", min: 0.25, max: 2.5, step: 0.05 }
    ]
  }
];

const MODEL_SLIDER_DEFS = [
  { key: "modelScale", label: "全域模型縮放 modelScale", min: 0.65, max: 1.5, step: 0.01 },
  { key: "outlineThickness", label: "墨線粗細 outline", min: 0.008, max: 0.045, step: 0.001 },
  { key: "bodyScaleX", label: "身體寬度 bodyScaleX", min: 0.85, max: 1.15, step: 0.01 },
  { key: "bodyScaleY", label: "身體高度 bodyScaleY", min: 0.85, max: 1.15, step: 0.01 },
  { key: "earSpread", label: "雙耳間距 earSpread", min: 0.24, max: 0.46, step: 0.005 },
  { key: "earTilt", label: "雙耳外張 earTilt", min: 0.05, max: 0.38, step: 0.01 },
  { key: "earScale", label: "耳朵大小 earScale", min: 0.8, max: 1.25, step: 0.01 },
  { key: "carrotTilt", label: "紅蘿蔔傾角 carrotTilt", min: 0.05, max: 0.55, step: 0.01 },
  { key: "carrotScale", label: "紅蘿蔔大小 carrotScale", min: 0.75, max: 1.25, step: 0.01 },
  { key: "tailScale", label: "尾巴大小 tailScale", min: 0.7, max: 1.35, step: 0.01 },
  { key: "gazeDelaySec", label: "視角跟隨延遲 gazeDelaySec (s)", min: 0, max: 1.5, step: 0.05 },
  { key: "gazeTurnSpeed", label: "視角轉頭平滑速度 gazeTurnSpeed", min: 0.25, max: 3.5, step: 0.05 },
  { key: "idleSwitchSec", label: "待機切換表情間隔 idleSwitchSec (s)", min: 4, max: 45, step: 1 }
];

async function main() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const turnCanvas = document.getElementById("turntableCanvas");
  const compCanvas = document.getElementById("companionCanvas");
  if (!compCanvas) return;

  const params = new URLSearchParams(window.location.search);
  const initialAngle = params.has("angle") ? clamp(Number(params.get("angle")) || 0, 0, 360) : 0;
  const initialAction = resolveActionKey(params.get("action") || "watch");
  const initialChar = params.get("char") === "poyoyo" ? "poyoyo" : "nousagi";
  const isStaticAudit = params.get("static") === "1";
  if (params.get("innerEar") === "pink" || params.get("innerEar") === "gray") {
    activeModelParams.innerEarColor = params.get("innerEar");
  }
  if (params.get("expr") && EXPRESSIONS.includes(params.get("expr")) && activeMotionPresets[initialAction]) {
    activeMotionPresets[initialAction].expr = params.get("expr");
  }
  const staticPhase = params.has("phase") ? clamp(Number(params.get("phase")), 0, 0.999) : undefined;

  const compStage = document.getElementById("companionStage");
  const compFx = document.getElementById("companionFx");

  const turnStage = turnCanvas ? setupStage(turnCanvas, 360, 360, 1.98, 7.45, 1.58) : null;
  const comp3D = setupStage(compCanvas, 148, 176, 1.98, 7.65, 1.62);

  const auditViews = turnCanvas ? [
    { id: "auditCanvasFront", yaw: 0 },
    { id: "auditCanvasThreeQuarter", yaw: Math.PI / 4 },
    { id: "auditCanvasSide", yaw: Math.PI / 2 },
    { id: "auditCanvasBack", yaw: Math.PI }
  ].map((entry) => {
    const canvas = document.getElementById(entry.id);
    if (!canvas) return null;
    const stage = setupStage(canvas, 280, 280, 1.36, 5.2, 0.86);
    const rig = buildNousagi3D(activeModelParams);
    stage.holder.add(rig.root);
    return { stage, rig, yaw: entry.yaw };
  }).filter(Boolean) : [];

  const hasPoyoyoSwitch = Boolean(document.querySelector('[data-char="poyoyo"]'));
  const poyoyoTurn = (turnCanvas && hasPoyoyoSwitch) ? await loadPoyoyoModel().catch(() => null) : null;
  const poyoyoComp = poyoyoTurn ? await loadPoyoyoModel().catch(() => null) : null;
  const nousagiTurn = turnCanvas ? buildNousagi3D(activeModelParams) : null;
  const nousagiComp = buildNousagi3D(activeModelParams);

  const allNousagiRigs = [nousagiTurn, nousagiComp, ...auditViews.map((v) => v.rig)].filter(Boolean);

  const rigsTurn = nousagiTurn ? { nousagi: nousagiTurn } : {};
  const rigsComp = { nousagi: nousagiComp };
  if (poyoyoTurn && poyoyoComp) {
    rigsTurn.poyoyo = poyoyoTurn;
    rigsComp.poyoyo = poyoyoComp;
  }

  let activeChar = rigsComp[initialChar] ? initialChar : "nousagi";
  let turnAction = initialAction;
  let lockedAction = null;
  let showAllSliders = false;
  let autoSpin = false;
  let turnYaw = (initialAngle * Math.PI) / 180;
  let replayOrigin = performance.now() / 1000;

  function syncModelParamsToRigs() {
    allNousagiRigs.forEach((rig) => rig.applyModelParams(activeModelParams));
  }

  function mountChar(name) {
    const target = rigsComp[name] ? name : "nousagi";
    activeChar = target;
    if (turnStage) {
      Object.values(rigsTurn).forEach((r) => turnStage.holder.remove(r.root));
      if (rigsTurn[target]) turnStage.holder.add(rigsTurn[target].root);
    }
    Object.values(rigsComp).forEach((r) => comp3D.holder.remove(r.root));
    comp3D.holder.add(rigsComp[target].root);
    const stChar = document.getElementById("stChar");
    if (stChar) {
      stChar.textContent = target === "poyoyo" ? "角色：ぽよ余（GLB 3D）" : "角色：野兔 Nousagi（Toon 3D 定案版）";
    }
  }
  mountChar(activeChar);

  const yawSlider = document.getElementById("yawSlider");
  const angleBadge = document.getElementById("angleBadge");
  const poseBadge = document.getElementById("poseBadge");
  const stageBadge = document.getElementById("stageBadge");
  const shadowTelemetry = document.getElementById("shadowTelemetry");
  const btnAutoSpin = document.getElementById("btnAutoSpin");
  const btnFloatStage = document.getElementById("btnFloatStage");
  const stageStickyPane = document.getElementById("stageStickyPane");
  if (btnFloatStage && stageStickyPane) {
    btnFloatStage.addEventListener("click", () => {
      const floating = stageStickyPane.classList.toggle("is-floating");
      btnFloatStage.classList.toggle("is-active", floating);
      btnFloatStage.textContent = floating ? "📌 取消浮動" : "📌 浮動小視窗";
    });
  }
  const actionTunerContainer = document.getElementById("actionTunerGrid");
  const modelTunerGrid = document.getElementById("modelTunerGrid");
  const tunerStatus = document.getElementById("tunerStatus");
  const savedBadge = document.getElementById("savedBadge");
  const tunerJsonOutput = document.getElementById("tunerJsonOutput");
  const importJsonInput = document.getElementById("importJsonInput");

  function buildExportObject() {
    return {
      version: "nousagi-motion-preset-v6",
      updatedAt: new Date().toISOString(),
      savedActions: Array.from(savedActionsSet),
      model: activeModelParams,
      motions: activeMotionPresets
    };
  }

  function refreshJsonOutput() {
    if (!tunerJsonOutput) return;
    tunerJsonOutput.value = JSON.stringify(buildExportObject(), null, 2);
  }

  function updateSavedIndicators() {
    document.querySelectorAll("[data-action]").forEach((btn) => {
      const act = resolveActionKey(btn.dataset.action);
      const isSaved = savedActionsSet.has(act);
      btn.classList.toggle("is-saved", isSaved);
      if (!btn.dataset.baseLabel) {
        btn.dataset.baseLabel = btn.textContent.replace(/\s*✓$/, "");
      }
      btn.textContent = isSaved ? `${btn.dataset.baseLabel} ✓` : btn.dataset.baseLabel;
    });
    if (savedBadge) {
      const isCurrentSaved = savedActionsSet.has(turnAction);
      savedBadge.textContent = isCurrentSaved ? "已儲存 ✓" : "未儲存變更";
      savedBadge.classList.toggle("is-saved", isCurrentSaved);
    }
  }

  function persistToStorage() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(buildExportObject()));
      return true;
    } catch {
      return false;
    }
  }

  function renderActionTuner() {
    if (!actionTunerContainer) return;
    actionTunerContainer.textContent = "";
    const cfg = activeMotionPresets[turnAction];
    if (!cfg) return;
    if (tunerStatus) {
      tunerStatus.textContent = `目前微調動作模板：${turnAction}`;
    }

    const exprBlock = document.createElement("div");
    exprBlock.className = "tuner-group";
    const exprTitle = document.createElement("div");
    exprTitle.className = "tuner-group-title";
    exprTitle.textContent = "表情與快速檢視";
    const exprGrid = document.createElement("div");
    exprGrid.className = "tuner-grid";

    const exprItem = document.createElement("div");
    exprItem.className = "tuner-item";
    const exprHead = document.createElement("div");
    exprHead.className = "tuner-item-head";
    const exprLbl = document.createElement("span");
    exprLbl.textContent = "表情貼圖 expr";
    const exprVal = document.createElement("span");
    exprVal.className = "tuner-val";
    exprVal.textContent = cfg.expr;
    exprHead.append(exprLbl, exprVal);

    const exprSelect = document.createElement("select");
    exprSelect.className = "tuner-select";
    EXPRESSIONS.forEach((ex) => {
      const opt = document.createElement("option");
      opt.value = ex;
      opt.textContent = ex;
      if (ex === cfg.expr) opt.selected = true;
      exprSelect.appendChild(opt);
    });
    exprSelect.addEventListener("change", () => {
      cfg.expr = exprSelect.value;
      exprVal.textContent = cfg.expr;
      replayOrigin = performance.now() / 1000;
      refreshJsonOutput();
    });
    exprItem.append(exprHead, exprSelect);
    exprGrid.appendChild(exprItem);

    const earColorItem = document.createElement("div");
    earColorItem.className = "tuner-item";
    const earColorHead = document.createElement("div");
    earColorHead.className = "tuner-item-head";
    const earColorLbl = document.createElement("span");
    earColorLbl.textContent = "耳內配色 innerEarColor";
    const earColorVal = document.createElement("span");
    earColorVal.className = "tuner-val";
    earColorVal.textContent = activeModelParams.innerEarColor === "pink" ? "淡粉紅 #f7c5d3" : "官方淡灰 #dcdce2";
    earColorHead.append(earColorLbl, earColorVal);

    const earColorSelect = document.createElement("select");
    earColorSelect.className = "tuner-select";
    earColorSelect.id = "innerEarColorSelect";
    [
      { value: "gray", text: "官方淡灰（三視圖預設 #dcdce2）" },
      { value: "pink", text: "淡粉紅（ArtStation 參考 #f7c5d3）" }
    ].forEach((entry) => {
      const opt = document.createElement("option");
      opt.value = entry.value;
      opt.textContent = entry.text;
      if (activeModelParams.innerEarColor === entry.value) opt.selected = true;
      earColorSelect.appendChild(opt);
    });
    earColorSelect.addEventListener("change", () => {
      activeModelParams.innerEarColor = earColorSelect.value === "pink" ? "pink" : "gray";
      earColorVal.textContent = activeModelParams.innerEarColor === "pink" ? "淡粉紅 #f7c5d3" : "官方淡灰 #dcdce2";
      syncModelParamsToRigs();
      renderModelTuner();
      refreshJsonOutput();
    });
    earColorItem.append(earColorHead, earColorSelect);
    exprGrid.appendChild(earColorItem);

    [
      { key: "gazeDelaySec", label: "滑鼠視角跟隨延遲 gazeDelaySec (s)", min: 0, max: 1.5, step: 0.05, unit: "s" },
      { key: "gazeTurnSpeed", label: "視角轉頭平滑速度 gazeTurnSpeed", min: 0.25, max: 3.5, step: 0.05, unit: "" },
      { key: "idleSwitchSec", label: "待機切換表情間隔 idleSwitchSec (s)", min: 4, max: 45, step: 1, unit: "s" }
    ].forEach((gDef) => {
      const gItem = document.createElement("div");
      gItem.className = "tuner-item";
      const gHead = document.createElement("div");
      gHead.className = "tuner-item-head";
      const gLbl = document.createElement("span");
      gLbl.textContent = gDef.label;
      const gVal = document.createElement("span");
      gVal.className = "tuner-val";
      const initV = Number(activeModelParams[gDef.key] ?? NOUSAGI_MODEL_DEFAULTS[gDef.key]);
      gVal.textContent = `${initV.toFixed(2)}${gDef.unit}`;
      gHead.append(gLbl, gVal);
      const gInput = document.createElement("input");
      gInput.type = "range";
      gInput.className = "tuner-range";
      gInput.id = `quick_${gDef.key}`;
      gInput.min = String(gDef.min);
      gInput.max = String(gDef.max);
      gInput.step = String(gDef.step);
      gInput.value = String(initV);
      gInput.addEventListener("input", () => {
        const nextV = Number(gInput.value);
        activeModelParams[gDef.key] = nextV;
        gVal.textContent = `${nextV.toFixed(2)}${gDef.unit}`;
        persistToStorage();
        renderModelTuner();
        refreshJsonOutput();
      });
      gItem.append(gHead, gInput);
      exprGrid.appendChild(gItem);
    });

    exprBlock.append(exprTitle, exprGrid);
    actionTunerContainer.appendChild(exprBlock);

    const allDefsByKey = new Map();
    ACTION_SLIDER_GROUPS.forEach((g) => g.items.forEach((d) => allDefsByKey.set(d.key, d)));
    const syncedInputs = new Map();

    function formatVal(val, step) {
      if (step >= 1) return String(Math.round(val));
      if (step >= 0.1) return Number(val).toFixed(2);
      return Number(val).toFixed(3);
    }

    function createSliderCard(def) {
      const item = document.createElement("div");
      item.className = "tuner-item";
      const head = document.createElement("div");
      head.className = "tuner-item-head";
      const lbl = document.createElement("span");
      lbl.textContent = def.label;
      const valEl = document.createElement("span");
      valEl.className = "tuner-val";
      const curVal = Number(cfg[def.key] ?? 0);
      valEl.textContent = formatVal(curVal, def.step);
      head.append(lbl, valEl);

      const input = document.createElement("input");
      input.type = "range";
      input.className = "tuner-range";
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(curVal);
      if (!syncedInputs.has(def.key)) syncedInputs.set(def.key, []);
      syncedInputs.get(def.key).push({ input, valEl, step: def.step });

      input.addEventListener("input", () => {
        const nextVal = Number(input.value);
        cfg[def.key] = nextVal;
        const peers = syncedInputs.get(def.key) || [];
        peers.forEach((peer) => {
          peer.input.value = String(nextVal);
          peer.valEl.textContent = formatVal(nextVal, peer.step);
        });
        replayOrigin = performance.now() / 1000;
        refreshJsonOutput();
      });

      item.append(head, input);
      return item;
    }

    const focusMeta = ACTION_FOCUS_META[turnAction];
    const focusKeySet = new Set(focusMeta ? focusMeta.keys : []);
    const focusDefs = focusMeta
      ? focusMeta.keys.map((k) => allDefsByKey.get(k)).filter(Boolean)
      : [];

    if (tunerStatus) {
      tunerStatus.textContent = showAllSliders
        ? `目前微調動作：${turnAction}（已展開全部進階參數）`
        : `目前微調動作：${turnAction}（僅顯示本動作使用的 ${focusDefs.length} 項控制項）`;
    }

    if (focusMeta && focusDefs.length > 0) {
      const fSec = document.createElement("div");
      fSec.className = "tuner-group tuner-group-focus";
      const fTitle = document.createElement("div");
      fTitle.className = "tuner-group-title tuner-group-title-focus";
      fTitle.textContent = `${focusMeta.title}（共 ${focusDefs.length} 項）`;
      const fGrid = document.createElement("div");
      fGrid.className = "tuner-grid";
      focusDefs.forEach((def) => {
        fGrid.appendChild(createSliderCard(def));
      });
      fSec.append(fTitle, fGrid);
      actionTunerContainer.appendChild(fSec);
    }

    const remainingCount = Array.from(allDefsByKey.keys()).filter((k) => !focusKeySet.has(k)).length;
    if (focusDefs.length > 0 && remainingCount > 0) {
      const toggleRow = document.createElement("div");
      toggleRow.className = "tuner-group";
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "btn";
      toggleBtn.id = "btnToggleAllSliders";
      toggleBtn.textContent = showAllSliders
        ? `▲ 收合其他參數（僅保留本動作使用的 ${focusDefs.length} 項）`
        : `▼ 展開其餘進階參數（+${remainingCount} 項，多數與本動作無關）`;
      toggleBtn.addEventListener("click", () => {
        showAllSliders = !showAllSliders;
        renderActionTuner();
      });
      toggleRow.appendChild(toggleBtn);
      actionTunerContainer.appendChild(toggleRow);
    }

    if (showAllSliders || focusDefs.length === 0) {
      ACTION_SLIDER_GROUPS.forEach((group) => {
        const filtered = group.items.filter((def) => !focusKeySet.has(def.key));
        if (filtered.length === 0) return;
        const sec = document.createElement("div");
        sec.className = "tuner-group";
        const gTitle = document.createElement("div");
        gTitle.className = "tuner-group-title";
        gTitle.textContent = group.title;
        const grid = document.createElement("div");
        grid.className = "tuner-grid";

        filtered.forEach((def) => {
          grid.appendChild(createSliderCard(def));
        });

        sec.append(gTitle, grid);
        actionTunerContainer.appendChild(sec);
      });
    }

    updateSavedIndicators();
  }

  function renderModelTuner() {
    if (!modelTunerGrid) return;
    modelTunerGrid.textContent = "";
    const colorItem = document.createElement("div");
    colorItem.className = "tuner-item";
    const colorHead = document.createElement("div");
    colorHead.className = "tuner-item-head";
    const colorLbl = document.createElement("span");
    colorLbl.textContent = "耳內配色（官方淡灰 / 淡粉紅）";
    const colorVal = document.createElement("span");
    colorVal.className = "tuner-val";
    colorVal.textContent = activeModelParams.innerEarColor === "pink" ? "淡粉紅" : "官方淡灰";
    colorHead.append(colorLbl, colorVal);
    const colorSelect = document.createElement("select");
    colorSelect.className = "tuner-select";
    colorSelect.id = "modelInnerEarSelect";
    [
      { value: "gray", text: "官方淡灰 (#dcdce2)" },
      { value: "pink", text: "淡粉紅 (#f7c5d3)" }
    ].forEach((entry) => {
      const opt = document.createElement("option");
      opt.value = entry.value;
      opt.textContent = entry.text;
      if (activeModelParams.innerEarColor === entry.value) opt.selected = true;
      colorSelect.appendChild(opt);
    });
    colorSelect.addEventListener("change", () => {
      activeModelParams.innerEarColor = colorSelect.value === "pink" ? "pink" : "gray";
      colorVal.textContent = activeModelParams.innerEarColor === "pink" ? "淡粉紅" : "官方淡灰";
      syncModelParamsToRigs();
      const quickSel = document.getElementById("innerEarColorSelect");
      if (quickSel) quickSel.value = activeModelParams.innerEarColor;
      refreshJsonOutput();
    });
    colorItem.append(colorHead, colorSelect);
    modelTunerGrid.appendChild(colorItem);

    MODEL_SLIDER_DEFS.forEach((def) => {
      const item = document.createElement("div");
      item.className = "tuner-item";
      const head = document.createElement("div");
      head.className = "tuner-item-head";
      const lbl = document.createElement("span");
      lbl.textContent = def.label;
      const valEl = document.createElement("span");
      valEl.className = "tuner-val";
      valEl.textContent = Number(activeModelParams[def.key]).toFixed(3);
      head.append(lbl, valEl);

      const input = document.createElement("input");
      input.type = "range";
      input.className = "tuner-range";
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(activeModelParams[def.key]);
      input.addEventListener("input", () => {
        activeModelParams[def.key] = Number(input.value);
        valEl.textContent = activeModelParams[def.key].toFixed(3);
        syncModelParamsToRigs();
        refreshJsonOutput();
      });

      item.append(head, input);
      modelTunerGrid.appendChild(item);
    });
  }

  if (yawSlider) yawSlider.value = String(Math.round(initialAngle));
  if (angleBadge) angleBadge.textContent = `${Math.round(initialAngle)}°`;
  if (poseBadge) poseBadge.textContent = turnAction;

  document.querySelectorAll("[data-char]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.char === activeChar);
    btn.addEventListener("click", () => {
      if (!rigsTurn[btn.dataset.char]) return;
      document.querySelectorAll("[data-char]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      mountChar(btn.dataset.char);
    });
  });

  document.querySelectorAll("[data-action]").forEach((btn) => {
    const act = resolveActionKey(btn.dataset.action);
    btn.classList.toggle("is-active", act === turnAction);
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-action]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      turnAction = act;
      replayOrigin = performance.now() / 1000;
      if (poseBadge) poseBadge.textContent = turnAction;
      renderActionTuner();
    });
  });

  document.querySelectorAll("[data-angle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const deg = Number(btn.dataset.angle);
      autoSpin = false;
      if (btnAutoSpin) btnAutoSpin.classList.remove("is-active");
      turnYaw = (deg * Math.PI) / 180;
      if (yawSlider) yawSlider.value = String(deg);
      if (angleBadge) angleBadge.textContent = `${deg}°`;
      document.querySelectorAll("[data-angle]").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  const btnReplayAction = document.getElementById("btnReplayAction");
  if (btnReplayAction) {
    btnReplayAction.addEventListener("click", () => {
      replayOrigin = performance.now() / 1000;
    });
  }

  const stSync = document.getElementById("stSync");
  function syncFreeInteractivePreset(reasonText) {
    const latest = loadSavedState();
    if (latest) {
      applyPresetPayload(latest);
      renderActionTuner();
      renderModelTuner();
      refreshJsonOutput();
    }
    syncModelParamsToRigs();
    if (stSync) {
      stSync.textContent = reasonText || `自由互動：已同步定案參數（${savedActionsSet.size} 動作已儲存）`;
    }
  }

  const btnResumeAuto = document.getElementById("btnResumeAuto");
  if (btnResumeAuto) {
    btnResumeAuto.addEventListener("click", () => {
      lockedAction = null;
      syncFreeInteractivePreset(`自由互動已恢復：套用最新參數（${savedActionsSet.size} 動作已定案）`);
      if (tunerStatus) {
        tunerStatus.textContent = "已解除鎖定並將定案參數即時同步至頁面右下角小夥伴";
      }
    });
  }

  if (btnAutoSpin) {
    btnAutoSpin.addEventListener("click", () => {
      autoSpin = !autoSpin;
      btnAutoSpin.classList.toggle("is-active", autoSpin);
    });
  }

  if (yawSlider) {
    yawSlider.addEventListener("input", () => {
      autoSpin = false;
      if (btnAutoSpin) btnAutoSpin.classList.remove("is-active");
      const deg = Number(yawSlider.value);
      turnYaw = (deg * Math.PI) / 180;
      if (angleBadge) angleBadge.textContent = `${Math.round(deg)}°`;
    });
  }

  const btnSavePresets = document.getElementById("btnSavePresets");
  if (btnSavePresets) {
    btnSavePresets.addEventListener("click", () => {
      savedActionsSet.add(turnAction);
      const ok = persistToStorage();
      syncModelParamsToRigs();
      updateSavedIndicators();
      refreshJsonOutput();
      if (stSync) {
        stSync.textContent = `自由互動：已即時同步「${turnAction}」定案參數`;
      }
      if (tunerStatus) {
        tunerStatus.textContent = ok
          ? `已儲存此動作「${turnAction}」✓（${savedActionsSet.size} 個動作已定案）`
          : "本機儲存受限，請改用「匯出定案 JSON」下載保存";
      }
    });
  }

  const btnExportJson = document.getElementById("btnExportJson");
  if (btnExportJson) {
    btnExportJson.addEventListener("click", () => {
      refreshJsonOutput();
      const jsonText = tunerJsonOutput ? tunerJsonOutput.value : JSON.stringify(buildExportObject(), null, 2);
      try {
        const blob = new Blob([jsonText], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = EXPORT_FILENAME;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (tunerStatus) tunerStatus.textContent = `已匯出下載 ${EXPORT_FILENAME}`;
      } catch {
        if (tunerStatus) tunerStatus.textContent = "已更新下方定案 JSON";
      }
    });
  }

  const btnCopyJson = document.getElementById("btnCopyJson");
  if (btnCopyJson) {
    btnCopyJson.addEventListener("click", () => {
      refreshJsonOutput();
      if (navigator.clipboard && tunerJsonOutput) {
        navigator.clipboard.writeText(tunerJsonOutput.value).then(() => {
          if (tunerStatus) tunerStatus.textContent = "已複製完整定案 JSON 至剪貼簿";
        }).catch(() => {
          if (tunerStatus) tunerStatus.textContent = "已更新下方定案 JSON，請手動複製";
        });
      }
    });
  }

  const btnImportJson = document.getElementById("btnImportJson");
  if (btnImportJson && importJsonInput) {
    btnImportJson.addEventListener("click", () => {
      importJsonInput.value = "";
      importJsonInput.click();
    });
    importJsonInput.addEventListener("change", () => {
      const file = importJsonInput.files && importJsonInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          if (applyPresetPayload(parsed)) {
            syncModelParamsToRigs();
            persistToStorage();
            renderActionTuner();
            renderModelTuner();
            refreshJsonOutput();
            replayOrigin = performance.now() / 1000;
            if (tunerStatus) tunerStatus.textContent = `已成功匯入 ${file.name} 並即時套用`;
          } else if (tunerStatus) {
            tunerStatus.textContent = "匯入失敗：JSON 缺少有效 model / motions 欄位";
          }
        } catch {
          if (tunerStatus) tunerStatus.textContent = "匯入失敗：JSON 格式錯誤";
        }
      };
      reader.readAsText(file);
    });
  }

  const btnApplyPastedJson = document.getElementById("btnApplyPastedJson");
  if (btnApplyPastedJson && tunerJsonOutput) {
    btnApplyPastedJson.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(tunerJsonOutput.value);
        if (applyPresetPayload(parsed)) {
          syncModelParamsToRigs();
          persistToStorage();
          renderActionTuner();
          renderModelTuner();
          refreshJsonOutput();
          replayOrigin = performance.now() / 1000;
          if (tunerStatus) tunerStatus.textContent = "已套用編輯區 JSON 並同步至本機儲存";
        } else if (tunerStatus) {
          tunerStatus.textContent = "套用失敗：JSON 缺少有效 model / motions 欄位";
        }
      } catch {
        if (tunerStatus) tunerStatus.textContent = "套用失敗：請檢查 JSON 語法";
      }
    });
  }

  const btnResetAction = document.getElementById("btnResetAction");
  if (btnResetAction) {
    btnResetAction.addEventListener("click", () => {
      if (NOUSAGI_MOTION_PRESETS[turnAction]) {
        activeMotionPresets[turnAction] = { ...NOUSAGI_MOTION_PRESETS[turnAction] };
        savedActionsSet.delete(turnAction);
        persistToStorage();
        renderActionTuner();
        refreshJsonOutput();
        replayOrigin = performance.now() / 1000;
        if (tunerStatus) tunerStatus.textContent = `已還原動作預設值：${turnAction}`;
      }
    });
  }

  const btnResetAll = document.getElementById("btnResetAll");
  if (btnResetAll) {
    btnResetAll.addEventListener("click", () => {
      Object.assign(activeModelParams, NOUSAGI_MODEL_DEFAULTS);
      Object.keys(NOUSAGI_MOTION_PRESETS).forEach((k) => {
        activeMotionPresets[k] = { ...NOUSAGI_MOTION_PRESETS[k] };
      });
      savedActionsSet.clear();
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {}
      syncModelParamsToRigs();
      renderActionTuner();
      renderModelTuner();
      refreshJsonOutput();
      replayOrigin = performance.now() / 1000;
      if (tunerStatus) tunerStatus.textContent = "已全部還原至初始基準參數";
    });
  }

  renderActionTuner();
  renderModelTuner();
  refreshJsonOutput();

  window.HOLODOCCHI_NOUSAGI_TUNER = {
    modelDefaults: NOUSAGI_MODEL_DEFAULTS,
    motionPresets: activeMotionPresets,
    modelParams: activeModelParams,
    savedActions: savedActionsSet,
    evaluateHopCycle,
    evaluateShadowOptics,
    evaluateWatchCycle,
    evaluateJoyHopBurst,
    evaluateCutePoseCycle,
    evaluateNapCycle,
    evaluateSnoreCycle,
    evaluateStretchCycle,
    evaluateWanderCycle,
    evaluateShakeBodyCycle,
    evaluateSniffCycle,
    evaluatePlaySpinCycle,
    evaluateHumCycle,
    evaluateStartleCycle,
    evaluatePetLv1Cycle,
    evaluatePetLv2Cycle,
    evaluatePetLv3Cycle,
    evaluateDizzyCycle,
    setInnerEarColor(mode) {
      activeModelParams.innerEarColor = mode === "pink" ? "pink" : "gray";
      syncModelParamsToRigs();
      renderActionTuner();
      renderModelTuner();
      refreshJsonOutput();
    },
    setAction(act) {
      const resolved = resolveActionKey(act);
      turnAction = resolved;
      replayOrigin = performance.now() / 1000;
      if (poseBadge) poseBadge.textContent = resolved;
      renderActionTuner();
    },
    setAngle(deg) {
      autoSpin = false;
      turnYaw = (deg * Math.PI) / 180;
      if (yawSlider) yawSlider.value = String(Math.round(deg));
      if (angleBadge) angleBadge.textContent = `${Math.round(deg)}°`;
    },
    importPreset(obj) {
      const ok = applyPresetPayload(obj);
      if (ok) {
        syncModelParamsToRigs();
        renderActionTuner();
        renderModelTuner();
        refreshJsonOutput();
      }
      return ok;
    },
    exportPreset: buildExportObject
  };

  const isMobileViewport = () => Boolean(window.matchMedia && window.matchMedia("(max-width: 760px)").matches);
  const getCompSize = () => (isMobileViewport() ? { w: 108, h: 130, footOffset: 42 } : { w: 148, h: 176, footOffset: 58 });
  const getSafeHome = () => {
    const mobile = isMobileViewport();
    const x = Math.max(70, document.documentElement.clientWidth - (mobile ? 64 : 110));
    const y = clamp(
      window.scrollY + window.innerHeight - (mobile ? 128 : 105),
      110,
      Math.max(200, document.documentElement.scrollHeight - 90)
    );
    return { x, y };
  };
  const initialHome = getSafeHome();
  let fixedHomeX = initialHome.x;
  let fixedHomeY = initialHome.y;

  const st = {
    x: fixedHomeX,
    y: fixedHomeY,
    vx: 0,
    vy: 0,
    yaw: 0,
    action: "watch",
    hopPhase: 0,
    hopPauseLeft: 0,
    hopActive: false,
    pointerDocX: fixedHomeX - 200,
    pointerDocY: fixedHomeY - 120,
    pointerHistory: [{ t: performance.now(), x: fixedHomeX - 200, y: fixedHomeY - 120 }],
    gazeDocX: fixedHomeX - 200,
    gazeDocY: fixedHomeY - 120,
    gazePitch: 0,
    pointerInWindow: true,
    lastMoveAt: performance.now(),
    lastScrollAt: performance.now(),
    lastDirX: 0,
    lastDirY: 0,
    reversalTimes: [],
    beckoning: false,
    beckonDuration: 0,
    lastBeckonAt: 0,
    spinAccum: 0,
    lastPointerAngle: null,
    dizzyUntil: 0,
    petElapsed: 0,
    petRecoverUntil: 0,
    petRecoverStart: 0,
    leftWindowAt: 0,
    nextIdleAt: performance.now() + clamp(Number(activeModelParams.idleSwitchSec ?? 14), 4, 45) * 1000,
    idleAction: "watch",
    wanderTarget: null,
    wanderPhase: "turn",
    wanderLookUntil: 0,
    lastFxAt: 0,
    viewportChasing: false,
    viewportTargetX: fixedHomeX,
    viewportTargetY: fixedHomeY,
    touchHoldingOnHead: false,
    touchOnNousagi: false,
    touchStartAt: 0,
    touchStartX: 0,
    touchStartY: 0,
    touchMaxMove: 0,
    touchLastX: 0,
    touchLastDirX: 0,
    touchRubTimes: [],
    lastTapAt: 0,
    tapReactAction: null,
    tapReactUntil: 0,
    touchGlanceUntil: 0,
    grabCandidate: false,
    grabbed: false,
    grabStartAt: 0,
    grabStartX: 0,
    grabStartY: 0,
    grabOffsetX: 0,
    grabOffsetY: 0,
    grabSamples: [],
    grabSwing: 0,
    tossed: false,
    tossVx: 0,
    tossVy: 0,
    tossSpin: 0,
    tossOffscreen: false,
    dismissed: false
  };

  let recallBtn = document.getElementById("companionRecallBtn");
  if (!recallBtn && compStage && !turnCanvas) {
    recallBtn = document.createElement("button");
    recallBtn.id = "companionRecallBtn";
    recallBtn.type = "button";
    recallBtn.className = "companion-recall-btn";
    recallBtn.textContent = "🥕 叫回野兔";
    recallBtn.hidden = true;
    document.body.appendChild(recallBtn);
    recallBtn.addEventListener("click", () => {
      st.dismissed = false;
      st.tossed = false;
      st.tossOffscreen = false;
      recallBtn.hidden = true;
      if (compStage) compStage.hidden = false;
      const home = getSafeHome();
      st.x = home.x;
      st.y = Math.min(document.documentElement.scrollHeight - 84, window.scrollY + window.innerHeight + 30);
      st.viewportTargetX = home.x;
      st.viewportTargetY = home.y;
      st.viewportChasing = true;
      spawnFx("♥", "fx-pop-pink");
    });
  }

  function pushGrabSample(docX, docY, now) {
    st.grabSamples.push({ t: now, x: docX, y: docY });
    const cut = now - 140;
    while (st.grabSamples.length > 2 && st.grabSamples[0].t < cut) {
      st.grabSamples.shift();
    }
  }

  function computeThrowVelocity() {
    const s = st.grabSamples;
    if (s.length < 2) return { vx: 0, vy: 0 };
    const first = s[0];
    const last = s[s.length - 1];
    const dtSec = Math.max(0.016, (last.t - first.t) / 1000);
    return {
      vx: clamp((last.x - first.x) / dtSec, -2200, 2200),
      vy: clamp((last.y - first.y) / dtSec, -2200, 2200)
    };
  }

  function releaseGrab(now) {
    if (!st.grabbed) {
      st.grabCandidate = false;
      return;
    }
    const vel = computeThrowVelocity();
    const speed = Math.hypot(vel.vx, vel.vy);
    st.grabbed = false;
    st.grabCandidate = false;
    st.grabSwing = 0;
    st.petElapsed = 0;

    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const sy = window.scrollY;
    const nearLeft = st.x < 72 && vel.vx < -220;
    const nearRight = st.x > vw - 72 && vel.vx > 220;
    const nearTop = (st.y - sy) < 95 && vel.vy < -220;
    const nearBottom = (st.y - sy) > vh - 85 && vel.vy > 220;

    if (speed > 850 || nearLeft || nearRight || nearTop || nearBottom) {
      st.tossed = true;
      st.tossVx = vel.vx;
      st.tossVy = vel.vy;
      st.tossSpin = clamp(vel.vx * 0.008, -10, 10);
      st.tossOffscreen = speed > 1050 || nearLeft || nearRight || nearTop || nearBottom;
      if (st.tossOffscreen) spawnFx("!", "fx-pop-red");
    } else {
      st.tossed = false;
      st.tossOffscreen = false;
      fixedHomeX = clamp(st.x, 60, vw - 60);
      fixedHomeY = clamp(st.y, 84, document.documentElement.scrollHeight - 84);
      st.tapReactAction = "hop";
      st.tapReactUntil = now + 700;
    }
  }

  function spawnFx(symbol, colorClass) {
    if (!compFx) return;
    const el = document.createElement("span");
    el.className = `fx-pop ${colorClass}`;
    el.textContent = symbol;
    compFx.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  window.addEventListener("scroll", () => {
    st.lastScrollAt = performance.now();
    st.reversalTimes = [];
    st.beckoning = false;
    st.beckonDuration = 0;
    st.viewportChasing = false;
  }, { passive: true });

  const TAP_REACT_POOL = ["hop", "cute_pose", "play_spin", "hum"];
  function recordPointerSample(docX, docY, now) {
    st.pointerDocX = docX;
    st.pointerDocY = docY;
    st.pointerHistory.push({ t: now, x: docX, y: docY });
    const cutoff = now - 2500;
    while (st.pointerHistory.length > 2 && st.pointerHistory[0].t < cutoff) {
      st.pointerHistory.shift();
    }
  }

  if (compStage) {
    compStage.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    compStage.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }

  window.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || st.dismissed || lockedAction) return;
    const now = performance.now();
    const docX = e.clientX + window.scrollX;
    const docY = e.clientY + window.scrollY;
    if (Math.hypot(docX - st.x, docY - st.y) <= 58) {
      st.grabCandidate = true;
      st.grabbed = false;
      st.grabStartAt = now;
      st.grabStartX = docX;
      st.grabStartY = docY;
      st.grabOffsetX = st.x - docX;
      st.grabOffsetY = st.y - docY;
      st.grabSamples = [{ t: now, x: docX, y: docY }];
      st.viewportChasing = false;
      st.tossed = false;
      e.preventDefault();
    }
  });

  window.addEventListener("mouseup", () => {
    if (st.grabbed || st.grabCandidate) {
      releaseGrab(performance.now());
    }
  });

  window.addEventListener("touchstart", (e) => {
    if (!e.touches || e.touches.length !== 1 || st.dismissed) return;
    const touch = e.touches[0];
    const now = performance.now();
    const docX = touch.clientX + window.scrollX;
    const docY = touch.clientY + window.scrollY;
    st.pointerInWindow = true;
    st.leftWindowAt = 0;
    st.lastMoveAt = now;
    recordPointerSample(docX, docY, now);

    const hitDist = Math.hypot(docX - st.x, docY - st.y);
    if (hitDist <= 62) {
      st.touchOnNousagi = true;
      st.touchHoldingOnHead = true;
      st.touchStartAt = now;
      st.touchStartX = touch.clientX;
      st.touchStartY = touch.clientY;
      st.touchMaxMove = 0;
      st.touchLastX = touch.clientX;
      st.touchLastDirX = 0;
      st.touchRubTimes = [];
      st.viewportChasing = false;
      st.tossed = false;
      st.grabCandidate = true;
      st.grabbed = false;
      st.grabStartAt = now;
      st.grabStartX = docX;
      st.grabStartY = docY;
      st.grabOffsetX = st.x - docX;
      st.grabOffsetY = st.y - docY;
      st.grabSamples = [{ t: now, x: docX, y: docY }];
    } else {
      st.touchOnNousagi = false;
      st.touchHoldingOnHead = false;
      st.touchGlanceUntil = now + 3500;
    }
  }, { passive: true });

  window.addEventListener("touchmove", (e) => {
    if (!st.touchOnNousagi || !e.touches || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const now = performance.now();
    const docX = touch.clientX + window.scrollX;
    const docY = touch.clientY + window.scrollY;
    const moveDist = Math.hypot(touch.clientX - st.touchStartX, touch.clientY - st.touchStartY);
    if (moveDist > st.touchMaxMove) st.touchMaxMove = moveDist;

    if (st.grabbed) {
      e.preventDefault();
      const prevX = st.x;
      st.x = docX + st.grabOffsetX;
      st.y = docY + st.grabOffsetY;
      st.grabSwing = clamp((st.x - prevX) * 0.045, -0.55, 0.55);
      pushGrabSample(docX, docY, now);
      return;
    }

    if (st.grabCandidate && (now - st.touchStartAt >= 260) && moveDist >= 16) {
      st.grabbed = true;
      st.touchHoldingOnHead = false;
      st.petElapsed = 0;
      e.preventDefault();
      st.x = docX + st.grabOffsetX;
      st.y = docY + st.grabOffsetY;
      pushGrabSample(docX, docY, now);
      return;
    }

    const dx = touch.clientX - st.touchLastX;
    if (Math.abs(dx) >= 10) {
      const dir = Math.sign(dx);
      if (st.touchLastDirX !== 0 && dir !== st.touchLastDirX) {
        st.touchRubTimes.push(now);
        st.touchRubTimes = st.touchRubTimes.filter((ts) => now - ts <= 1200);
        if (st.touchRubTimes.length >= 3 && now > st.dizzyUntil) {
          st.dizzyUntil = now + 2600;
          st.touchHoldingOnHead = false;
          st.grabCandidate = false;
          st.touchRubTimes = [];
          st.tapReactUntil = 0;
          spawnFx("★", "fx-pop-gold");
        }
      }
      st.touchLastDirX = dir;
      st.touchLastX = touch.clientX;
    }
    if (moveDist > 26 && Math.abs(touch.clientY - st.touchStartY) > Math.abs(touch.clientX - st.touchStartX) * 1.4) {
      st.touchHoldingOnHead = false;
    }
  }, { passive: false });

  window.addEventListener("touchend", () => {
    if (!st.touchOnNousagi) return;
    const now = performance.now();
    if (st.grabbed) {
      releaseGrab(now);
      st.touchOnNousagi = false;
      st.touchHoldingOnHead = false;
      return;
    }
    st.grabCandidate = false;
    const dur = now - st.touchStartAt;
    if (dur < 280 && st.touchMaxMove < 18 && now > st.dizzyUntil) {
      if (now - st.lastTapAt < 340) {
        st.tapReactAction = "startle";
        st.tapReactUntil = now + 2200;
        st.lastTapAt = 0;
        spawnFx("!", "fx-pop-red");
      } else {
        st.lastTapAt = now;
        const pick = TAP_REACT_POOL[Math.floor(Math.random() * TAP_REACT_POOL.length)];
        st.tapReactAction = pick;
        st.tapReactUntil = now + 2600;
        if (pick === "hum") spawnFx("♪", "fx-pop-brand");
      }
    }
    st.touchOnNousagi = false;
    st.touchHoldingOnHead = false;
  }, { passive: true });

  window.addEventListener("touchcancel", () => {
    st.touchOnNousagi = false;
    st.touchHoldingOnHead = false;
    st.grabCandidate = false;
    st.grabbed = false;
  }, { passive: true });

  let prevClientX = null;
  let prevClientY = null;
  let prevMoveTs = null;
  window.addEventListener("mousemove", (e) => {
    const now = performance.now();
    st.pointerInWindow = true;
    st.leftWindowAt = 0;
    st.pointerDocX = e.clientX + window.scrollX;
    st.pointerDocY = e.clientY + window.scrollY;
    st.pointerHistory.push({ t: now, x: st.pointerDocX, y: st.pointerDocY });
    const cutoff = now - 2500;
    while (st.pointerHistory.length > 2 && st.pointerHistory[0].t < cutoff) {
      st.pointerHistory.shift();
    }

    if (st.grabCandidate && !st.grabbed) {
      const mDist = Math.hypot(st.pointerDocX - st.grabStartX, st.pointerDocY - st.grabStartY);
      if (mDist >= 8 || now - st.grabStartAt >= 240) {
        st.grabbed = true;
        st.petElapsed = 0;
      }
    }
    if (st.grabbed) {
      const prevX = st.x;
      st.x = st.pointerDocX + st.grabOffsetX;
      st.y = st.pointerDocY + st.grabOffsetY;
      st.grabSwing = clamp((st.x - prevX) * 0.045, -0.55, 0.55);
      pushGrabSample(st.pointerDocX, st.pointerDocY, now);
      return;
    }

    if (prevClientX !== null && now - st.lastScrollAt > 250) {
      const dx = e.clientX - prevClientX;
      const dy = e.clientY - prevClientY;
      const dist = Math.hypot(dx, dy);
      const dtMove = Math.max(0.008, (now - (prevMoveTs || now)) / 1000);

      if (dist >= 2.5) {
        st.lastMoveAt = now;
      }

      if (dist >= 8) {
        const dirX = Math.abs(dx) >= 6 ? Math.sign(dx) : 0;
        const dirY = Math.abs(dy) >= 6 ? Math.sign(dy) : 0;
        const reversedX = dirX !== 0 && st.lastDirX !== 0 && dirX !== st.lastDirX;
        const reversedY = dirY !== 0 && st.lastDirY !== 0 && dirY !== st.lastDirY;
        if (dirX !== 0) st.lastDirX = dirX;
        if (dirY !== 0) st.lastDirY = dirY;

        if (reversedX || reversedY) {
          st.reversalTimes.push(now);
          st.reversalTimes = st.reversalTimes.filter((ts) => now - ts <= 1100);
          if (st.reversalTimes.length >= 2) {
            st.beckoning = true;
            st.lastBeckonAt = now;
          }
        } else if (st.beckoning && dist >= 10 && now - st.lastBeckonAt <= 600) {
          st.lastBeckonAt = now;
        }
      }

      const dToComp = Math.hypot(st.pointerDocX - st.x, st.pointerDocY - st.y);
      const ang = Math.atan2(st.pointerDocY - st.y, st.pointerDocX - st.x);
      if (st.lastPointerAngle !== null && dToComp < 260 && dToComp > 18) {
        const dAng = Math.abs(wrapAngle(ang - st.lastPointerAngle));
        const angVel = dAng / dtMove;
        if (angVel > 5.5 && dAng < 2.2) {
          st.spinAccum = clamp(st.spinAccum + dAng, 0, 10);
          if (st.spinAccum >= 3.4 && now > st.dizzyUntil) {
            st.dizzyUntil = now + 2400;
            st.spinAccum = 0;
            st.beckoning = false;
            st.beckonDuration = 0;
            st.reversalTimes = [];
            spawnFx("★", "fx-pop-gold");
          }
        }
      }
      st.lastPointerAngle = ang;
    }
    prevClientX = e.clientX;
    prevClientY = e.clientY;
    prevMoveTs = now;
  });

  document.addEventListener("mouseleave", () => {
    st.pointerInWindow = false;
    st.leftWindowAt = performance.now();
    st.beckoning = false;
    st.beckonDuration = 0;
    st.reversalTimes = [];
  });

  let lastTs = performance.now();
  let frameCount = 0;
  function tick(now) {
    const dt = clamp((now - lastTs) / 1000, 0.001, 0.05);
    lastTs = now;
    const t = now / 1000;

    if (autoSpin) {
      turnYaw = (turnYaw + dt * 0.65) % (Math.PI * 2);
      const deg = Math.round(((turnYaw * 180) / Math.PI + 360) % 360);
      if (yawSlider) yawSlider.value = String(deg);
      if (angleBadge) angleBadge.textContent = `${deg}°`;
    }

    if (turnStage && rigsTurn[activeChar]) {
      const turnTelemetry = animateRig(
        rigsTurn[activeChar],
        turnStage.shadow,
        turnStage.stars,
        turnAction,
        t,
        turnYaw,
        dt,
        {
          replayOrigin,
          phase: staticPhase,
          instant: isStaticAudit
        },
        turnStage.particles
      );
      turnStage.renderer.render(turnStage.scene, turnStage.camera);

      if (turnTelemetry) {
        if (stageBadge) stageBadge.textContent = turnTelemetry.stageLabel;
        if (shadowTelemetry) {
          shadowTelemetry.textContent =
            `離地 y: ${turnTelemetry.py.toFixed(2)} | 影子縮放: ${turnTelemetry.shadow.scale.toFixed(2)}x | 柔焦: ${turnTelemetry.shadow.blur.toFixed(2)} | 透明度: ${turnTelemetry.shadow.opacity.toFixed(2)}`;
        }
      }
    }

    auditViews.forEach((v) => {
      animateRig(v.rig, v.stage.shadow, v.stage.stars, turnAction, t, v.yaw, dt, {
        replayOrigin,
        phase: staticPhase,
        instant: isStaticAudit
      }, v.stage.particles);
      v.stage.renderer.render(v.stage.scene, v.stage.camera);
    });

    st.spinAccum = Math.max(0, st.spinAccum - dt * 2.2);
    if (st.beckoning) {
      if (now - st.lastBeckonAt > 520) {
        st.beckoning = false;
        st.beckonDuration = Math.max(0, st.beckonDuration - dt * 2.5);
      } else {
        st.beckonDuration = clamp(st.beckonDuration + dt, 0, 4.5);
      }
    } else {
      st.beckonDuration = Math.max(0, st.beckonDuration - dt * 2.0);
    }

    const dx = st.pointerDocX - st.x;
    const dy = st.pointerDocY - st.y;
    const dist = Math.hypot(dx, dy);
    const mobileNow = isMobileViewport();
    const onHead = st.touchHoldingOnHead || (!mobileNow && st.pointerInWindow && dist < 64 && dy < 14);

    if (st.dismissed) {
      if (compStage) compStage.hidden = true;
      frameCount += 1;
      if (!isStaticAudit || frameCount < 4) requestAnimationFrame(tick);
      return;
    }

    if (st.grabCandidate && !st.grabbed && !mobileNow && (now - st.grabStartAt >= 260)) {
      st.grabbed = true;
      st.petElapsed = 0;
    }

    if (st.tossed) {
      st.tossVy += 1450 * dt;
      st.x += st.tossVx * dt;
      st.y += st.tossVy * dt;
      st.yaw = wrapAngle(st.yaw + st.tossSpin * dt);
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const sy = window.scrollY;
      if (st.tossOffscreen) {
        const gone = st.x < -110 || st.x > vw + 110 || st.y < sy - 140 || st.y > sy + vh + 160;
        if (gone) {
          st.tossed = false;
          st.dismissed = true;
          if (compStage) compStage.hidden = true;
          if (recallBtn) recallBtn.hidden = false;
        }
      } else {
        if (st.x < 56) { st.x = 56; st.tossVx = Math.abs(st.tossVx) * 0.55; }
        if (st.x > vw - 56) { st.x = vw - 56; st.tossVx = -Math.abs(st.tossVx) * 0.55; }
        const floorY = clamp(sy + vh - (mobileNow ? 120 : 100), 110, document.documentElement.scrollHeight - 84);
        if (st.y >= floorY && st.tossVy > 0) {
          st.y = floorY;
          st.tossVy = -st.tossVy * 0.35;
          st.tossVx *= 0.6;
          if (Math.abs(st.tossVy) < 120) {
            st.tossed = false;
            fixedHomeX = clamp(st.x, 60, vw - 60);
            fixedHomeY = floorY;
            st.tapReactAction = "hop";
            st.tapReactUntil = now + 650;
          }
        }
      }
    }

    if (!lockedAction && !st.grabbed && !st.tossed && !st.touchOnNousagi && !st.beckoning && now >= st.dizzyUntil) {
      const viewTop = window.scrollY;
      const viewBottom = viewTop + window.innerHeight;
      const outOfView = (st.y < viewTop + 36) || (st.y > viewBottom - 26);
      if (outOfView && !st.viewportChasing && (now - st.lastScrollAt >= 6000)) {
        const nextHome = getSafeHome();
        st.viewportTargetX = nextHome.x;
        st.viewportTargetY = nextHome.y;
        const fromAbove = st.y < viewTop + 36;
        if (fromAbove && st.y < viewTop - 120) {
          st.x = nextHome.x;
          st.y = Math.max(84, viewTop - 28);
        } else if (!fromAbove && st.y > viewBottom + 120) {
          st.x = nextHome.x;
          st.y = Math.min(document.documentElement.scrollHeight - 84, viewBottom + 32);
        }
        st.viewportChasing = true;
      }
    }

    const gazeDelayMs = clamp(Number(activeModelParams.gazeDelaySec ?? 0.30), 0, 1.5) * 1000;
    if (gazeDelayMs <= 1 || st.pointerHistory.length === 0) {
      st.gazeDocX = st.pointerDocX;
      st.gazeDocY = st.pointerDocY;
    } else {
      const sampleTime = now - gazeDelayMs;
      const hist = st.pointerHistory;
      const lastPt = hist[hist.length - 1];
      if (sampleTime >= lastPt.t) {
        st.gazeDocX = lastPt.x;
        st.gazeDocY = lastPt.y;
      } else if (sampleTime <= hist[0].t) {
        st.gazeDocX = hist[0].x;
        st.gazeDocY = hist[0].y;
      } else {
        for (let i = hist.length - 1; i >= 1; i--) {
          if (hist[i - 1].t <= sampleTime && sampleTime <= hist[i].t) {
            const span = Math.max(1, hist[i].t - hist[i - 1].t);
            const alpha = clamp((sampleTime - hist[i - 1].t) / span, 0, 1);
            st.gazeDocX = lerp(hist[i - 1].x, hist[i].x, alpha);
            st.gazeDocY = lerp(hist[i - 1].y, hist[i].y, alpha);
            break;
          }
        }
      }
    }
    const gdx = st.gazeDocX - st.x;
    const gdy = st.gazeDocY - st.y;

    let targetSpeed = 0;
    let moveAngle = Math.atan2(dy, dx);
    let desiredYaw = (mobileNow && now > st.touchGlanceUntil) ? 0 : Math.atan2(gdx, gdy);
    let isReturnPausing = false;

    if (st.grabbed) {
      st.action = "startle";
      desiredYaw = 0;
      targetSpeed = 0;
      st.grabSwing = lerp(st.grabSwing, 0, clamp(dt * 8, 0, 1));
    } else if (st.tossed) {
      st.action = "startle";
      desiredYaw = st.yaw;
      targetSpeed = 0;
    } else if (lockedAction) {
      st.action = resolveActionKey(lockedAction);
      desiredYaw = 0;
      targetSpeed = 0;
    } else if (now < st.dizzyUntil) {
      st.action = "dizzy";
      desiredYaw = 0;
      targetSpeed = 0;
    } else if (onHead) {
      st.petElapsed += dt;
      desiredYaw = 0;
      targetSpeed = 0;
      if (st.petElapsed >= 4.0) {
        st.action = "pet_lv3";
        if (now - st.lastFxAt > 580) {
          spawnFx(["♥", "✦", "♪"][Math.floor(Math.random() * 3)], "fx-pop-pink");
          st.lastFxAt = now;
        }
      } else if (st.petElapsed >= 1.5) {
        st.action = "pet_lv2";
        if (now - st.lastFxAt > 820) {
          spawnFx("♥", "fx-pop-pink");
          st.lastFxAt = now;
        }
      } else {
        st.action = "pet_lv1";
      }
    } else {
      if (st.petElapsed >= 4.0) {
        st.petRecoverStart = now;
        st.petRecoverUntil = now + 680;
      }
      st.petElapsed = 0;
      if (now < st.petRecoverUntil) {
        st.action = "pet_lv3";
        desiredYaw = 0;
        targetSpeed = 0;
      } else if (now < st.tapReactUntil && st.tapReactAction) {
        st.action = st.tapReactAction;
        desiredYaw = 0;
        targetSpeed = 0;
      } else if (st.viewportChasing) {
        const vdx = st.viewportTargetX - st.x;
        const vdy = st.viewportTargetY - st.y;
        const vdist = Math.hypot(vdx, vdy);
        if (vdist <= 12) {
          st.viewportChasing = false;
          fixedHomeX = st.viewportTargetX;
          fixedHomeY = st.viewportTargetY;
          st.action = "watch";
          targetSpeed = 0;
          desiredYaw = 0;
        } else {
          st.action = "sneak_hop";
          moveAngle = Math.atan2(vdy, vdx);
          desiredYaw = Math.atan2(vdx, vdy);
          targetSpeed = clamp(vdist * 0.45, 16, 42);
        }
      } else
      if (!st.pointerInWindow) {
        const hdx = fixedHomeX - st.x;
        const hdy = fixedHomeY - st.y;
        const hdist = Math.hypot(hdx, hdy);
        const pauseMs = clamp(activeMotionPresets.return_home.pauseSec, 0.2, 3.5) * 1000;
        if (hdist > 10) {
          st.action = "return_home";
          if (now - st.leftWindowAt < pauseMs) {
            targetSpeed = 0;
            isReturnPausing = true;
            desiredYaw = 0;
          } else {
            moveAngle = Math.atan2(hdy, hdx);
            targetSpeed = clamp(activeMotionPresets.return_home.moveSpeed, 8, 36);
            desiredYaw = Math.atan2(hdx, hdy);
          }
        } else {
          st.action = "watch";
          desiredYaw = 0;
        }
      } else if (st.beckoning && dist > 62) {
        const progress = clamp(st.beckonDuration / 3.8, 0, 1);
        targetSpeed = clamp(12 + progress * progress * 38, 12, 50);
        st.action = "beckon_hop";
      } else if (now - st.lastMoveAt >= 10000 && dist > 66 && !mobileNow) {
        st.action = "sneak_hop";
        targetSpeed = clamp(activeMotionPresets.sneak_hop.moveSpeed || 3, 1, 6);
      } else {
        const curSpd = Math.hypot(st.vx, st.vy);
        if (curSpd > 3.5) {
          st.action = "beckon_hop";
        } else {
          if (now >= st.nextIdleAt) {
            const idlePool = mobileNow ? IDLE_POOL.filter((a) => a !== "wander") : IDLE_POOL;
            st.idleAction = idlePool[Math.floor(Math.random() * idlePool.length)];
            const baseIdleMs = clamp(Number(activeModelParams.idleSwitchSec ?? 14), 4, 45) * 1000;
            st.nextIdleAt = now + baseIdleMs + Math.random() * (baseIdleMs * 0.65);
            if (st.idleAction === "wander") {
              const wCfg = activeMotionPresets.wander;
              const maxR = clamp(wCfg.wanderRadius ?? 72, 30, 160);
              const wa = Math.random() * Math.PI * 2;
              const wr = maxR * (0.45 + Math.random() * 0.55);
              st.wanderTarget = {
                x: clamp(fixedHomeX + Math.cos(wa) * wr, 80, document.documentElement.clientWidth - 80),
                y: clamp(fixedHomeY + Math.sin(wa) * wr, 100, document.documentElement.scrollHeight - 100)
              };
              st.wanderPhase = "turn";
              st.wanderLookUntil = 0;
            } else {
              st.wanderTarget = null;
              st.wanderPhase = "turn";
              st.wanderLookUntil = 0;
            }
            if (st.idleAction === "startle") spawnFx("!", "fx-pop-red");
            if (st.idleAction === "hum") spawnFx("♪", "fx-pop-brand");
            if (st.idleAction === "snore" || st.idleAction === "nap") spawnFx("Zzz", "fx-pop-purple");
          }
          st.action = st.idleAction;
          if (st.action === "wander" && st.wanderTarget) {
            const wdx = st.wanderTarget.x - st.x;
            const wdy = st.wanderTarget.y - st.y;
            const wdist = Math.hypot(wdx, wdy);
            if (wdist > 10 && st.wanderPhase !== "look") {
              moveAngle = Math.atan2(wdy, wdx);
              desiredYaw = Math.atan2(wdx, wdy);
              const yawDiff = Math.abs(wrapAngle(desiredYaw - st.yaw));
              if (st.wanderPhase === "turn" && yawDiff > 0.35) {
                targetSpeed = 0;
              } else {
                st.wanderPhase = "hop";
                targetSpeed = clamp(activeMotionPresets.wander.moveSpeed || 16, 6, 30);
              }
            } else {
              if (st.wanderPhase !== "look") {
                st.wanderPhase = "look";
                const lookMs = clamp(activeMotionPresets.wander.pauseSec || 1.15, 0.3, 3.5) * 1000;
                st.wanderLookUntil = now + lookMs;
                st.nextIdleAt = Math.max(st.nextIdleAt, st.wanderLookUntil + 400);
              }
              targetSpeed = 0;
              desiredYaw = 0;
            }
          }
        }
      }
    }

    const tvx = targetSpeed > 0 ? Math.cos(moveAngle) * targetSpeed : 0;
    const tvy = targetSpeed > 0 ? Math.sin(moveAngle) * targetSpeed : 0;
    const accel = targetSpeed > 0 ? 3.2 : 2.6;
    st.vx = lerp(st.vx, tvx, clamp(dt * accel, 0, 1));
    st.vy = lerp(st.vy, tvy, clamp(dt * accel, 0, 1));
    if (targetSpeed === 0 && Math.hypot(st.vx, st.vy) < 0.4) {
      st.vx = 0;
      st.vy = 0;
    }

    const speed = Math.hypot(st.vx, st.vy);
    if (speed > 50) {
      st.vx = (st.vx / speed) * 50;
      st.vy = (st.vy / speed) * 50;
    }

    const isMovingHop =
      st.action === "sneak_hop" ||
      st.action === "beckon_hop" ||
      st.action === "return_home" ||
      st.action === "wander";

    let compPhase = undefined;
    if (isMovingHop && !isReturnPausing && (speed > 0.35 || st.hopActive)) {
      const mCfg = activeMotionPresets[st.action] || activeMotionPresets.beckon_hop;
      const spdNorm = st.action === "beckon_hop" ? clamp((speed - 12) / 38, 0, 1) : 0.5;
      const freqMul = st.action === "beckon_hop" ? lerp(0.76, 1.32, spdNorm) : 1.0;
      const hopFreq = Math.max(0.35, (mCfg.hopFreq || 1.8) * freqMul);

      if (st.hopPauseLeft > 0) {
        st.hopPauseLeft = Math.max(0, st.hopPauseLeft - dt);
        compPhase = 0;
      } else {
        st.hopActive = true;
        st.hopPhase += dt * hopFreq;
        if (st.hopPhase >= 1) {
          st.hopPhase -= 1;
          if (speed <= 0.35) {
            st.hopPhase = 0;
            st.hopActive = false;
          } else if (st.action === "sneak_hop" && mCfg.pauseSec > 0) {
            st.hopPauseLeft = clamp(mCfg.pauseSec, 0, 1.5);
          }
        }
        compPhase = st.hopPhase;
      }

      const evalCfg = st.action === "beckon_hop" ? { ...mCfg, _mode: "beckon_hop" } : mCfg;
      const hopStep = evaluateHopCycle(compPhase, evalCfg, spdNorm);
      const stepWeight = hopStep.airborneSpeedWeight;
      st.x = clamp(st.x + st.vx * stepWeight * dt, 76, document.documentElement.clientWidth - 76);
      st.y = clamp(st.y + st.vy * stepWeight * dt, 84, document.documentElement.scrollHeight - 84);
    } else {
      st.hopPhase = 0;
      st.hopActive = false;
      st.hopPauseLeft = 0;
    }

    const activeCfg = activeMotionPresets[st.action] || activeMotionPresets.watch;
    const isGazeOnly = targetSpeed <= 0.05 && !lockedAction && st.action !== "wander";
    const gazeRate = clamp(Number(activeModelParams.gazeTurnSpeed ?? 2.0), 0.25, 3.5);
    const maxTurnRate = isGazeOnly ? gazeRate : clamp(activeCfg.turnSpeed || 1.75, 0.5, 4.5);
    const dyaw = wrapAngle(desiredYaw - st.yaw);
    if (isGazeOnly) {
      const expStep = dyaw * (1 - Math.exp(-gazeRate * 3.0 * dt));
      const minStep = Math.sign(dyaw) * Math.min(Math.abs(dyaw), gazeRate * 0.55 * dt);
      const step = Math.abs(expStep) >= Math.abs(minStep) ? expStep : minStep;
      st.yaw = wrapAngle(st.yaw + clamp(step, -maxTurnRate * dt, maxTurnRate * dt));
    } else {
      st.yaw = wrapAngle(st.yaw + clamp(dyaw, -maxTurnRate * dt, maxTurnRate * dt));
    }

    st.gazePitch = 0;

    if (compStage) {
      const sz = getCompSize();
      compStage.style.transform = `translate3d(${(st.x - sz.w / 2).toFixed(1)}px, ${(st.y - sz.h + sz.footOffset).toFixed(1)}px, 0)`;
    }
    const isPetRecovering = st.action === "pet_lv3" && now < st.petRecoverUntil;
    const recoverProgress = isPetRecovering ? clamp((now - st.petRecoverStart) / Math.max(1, st.petRecoverUntil - st.petRecoverStart), 0, 1) : 0;
    animateRig(rigsComp[activeChar], comp3D.shadow, comp3D.stars, st.action, t, st.yaw, dt, {
      phase: st.grabbed ? 0.32 : compPhase,
      speed,
      isPausing: isReturnPausing,
      liveHold: st.action === "pet_lv3" && !isPetRecovering && onHead,
      liveRecover: isPetRecovering,
      recoverProgress,
      wanderMoving: st.action === "wander" && st.wanderPhase === "hop" && compPhase !== undefined,
      wanderPhase: st.action === "wander" ? st.wanderPhase : undefined,
      gazePitch: st.gazePitch
    }, comp3D.particles);
    if (st.grabbed && rigsComp[activeChar] && rigsComp[activeChar].pivot) {
      rigsComp[activeChar].pivot.rotation.z += st.grabSwing;
    }
    comp3D.renderer.render(comp3D.scene, comp3D.camera);

    const stAction = document.getElementById("stAction");
    const stSpeed = document.getElementById("stSpeed");
    const stPet = document.getElementById("stPet");
    if (stAction) stAction.textContent = `動作：${st.action}`;
    if (stSpeed) stSpeed.textContent = `速度：${speed.toFixed(1)} px/s`;
    if (stPet) {
      stPet.textContent = st.petElapsed > 0 ? `撫摸：${st.petElapsed.toFixed(1)}s (${st.action})` : "撫摸：無";
    }

    frameCount += 1;
    if (!isStaticAudit || frameCount < 4) {
      requestAnimationFrame(tick);
    }
  }

  requestAnimationFrame(tick);
}

main().catch((err) => {
  console.error("3D companion preview error:", err);
});
