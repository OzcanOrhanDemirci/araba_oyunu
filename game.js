"use strict";

/* ==========================================================================
   Sahil Yarisi - Plain Canvas Pseudo-3D Arcade Racer
   ========================================================================== */

const STORAGE_KEY = "sahil_yarisi_scoreboard_v1";
const SEGMENT_LENGTH = 200;
const FINISH_SEGMENT = 4500;
const RUNOFF_SEGMENTS = 120;
const TOTAL_SEGMENTS = FINISH_SEGMENT + RUNOFF_SEGMENTS;
const DRAW_DISTANCE = 220;
const CAMERA_HEIGHT = 1000;
const CAMERA_DEPTH = 0.84;
const CAMERA_OFFSET_Z = 1150;
const KMH_SCALE = 225 / 12500;

/* Shared physics object used identically by both player and AI opponent */
const CAR_PHYSICS = {
  maxSpeed: 12500,
  accel: 6400,
  brakeDecel: 11500,
  coastDecel: 2600,
  offRoadDecel: 7800,
  offRoadMaxSpeed: 5000,
  dirtSpeedMult: 0.84,
  dirtGripMult: 0.62,
  steerSpeed: 2.3,
  centrifugal: 0.42,
  halfWidth: 0.23,
  lengthZ: 340
};

const CAR_META = {
  red: { id: "red", name: "Kırmızı", color: "#ef4444" },
  blue: { id: "blue", name: "Mavi", color: "#38bdf8" },
  green: { id: "green", name: "Yeşil", color: "#22c55e" }
};

const SURFACE_LABELS = {
  dirt1: "Orman Toprak Yolu",
  concrete: "Beton Yol",
  dirt2: "Dar Orman Yolu",
  asphalt: "Asfalt Yol",
  coastal: "Sahil Asfaltı",
  beach: "Sahil Bitişi"
};

/* DOM Elements */
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const startScreen = document.getElementById("start-screen");
const playerNameInput = document.getElementById("player-name");
const carChoiceButtons = document.querySelectorAll(".car-card");
const previewRedCanvas = document.getElementById("preview-red");
const previewBlueCanvas = document.getElementById("preview-blue");
const previewGreenCanvas = document.getElementById("preview-green");

const hud = document.getElementById("hud");
const hudPos = document.getElementById("hud-pos");
const hudTime = document.getElementById("hud-time");
const hudSpeed = document.getElementById("hud-speed");
const hudSurface = document.getElementById("hud-surface");
const progPlayer = document.getElementById("prog-player");
const progOpponent = document.getElementById("prog-opponent");

const countdownOverlay = document.getElementById("countdown-overlay");
const countdownText = document.getElementById("countdown-text");

const pauseOverlay = document.getElementById("pause-overlay");
const btnResume = document.getElementById("btn-resume");
const btnRestartPause = document.getElementById("btn-restart-pause");

const finishScreen = document.getElementById("finish-screen");
const finishTitle = document.getElementById("finish-title");
const finishSummary = document.getElementById("finish-summary");
const scoreboardBody = document.getElementById("scoreboard-body");
const btnRaceAgain = document.getElementById("btn-race-again");
const btnClearScores = document.getElementById("btn-clear-scores");
const clearDialog = document.getElementById("clear-dialog");

/* Application State */
let viewWidth = window.innerWidth;
let viewHeight = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

let gameState = "start"; // "start" | "countdown" | "racing" | "paused" | "finished"
let playerCarType = "red";
let opponentCarType = "blue";
let playerName = "Yarışçı";

let segments = [];
let particles = [];
let raceTime = 0;
let countdownTimer = 0;
let lastCountdownLabel = "";
let winner = null;
let newestScoreId = null;
let lastFrameTime = 0;
let collisionCooldown = 0;

const keys = {
  up: false,
  down: false,
  left: false,
  right: false
};

let player = createCarState("red", -0.36);
let opponent = createCarState("blue", 0.36);

function createCarState(type, startX) {
  return {
    type,
    x: startX,
    z: CAMERA_OFFSET_Z + 120,
    speed: 0,
    steer: 0,
    braking: false,
    finished: false,
    finishTime: 0,
    aiTargetX: startX,
    aiNoisePhase: Math.random() * Math.PI * 2
  };
}

/* ==========================================================================
   Track Generation (5 Ordered Sections + Sunny Beach Finish)
   ========================================================================== */

function getSectionAt(index) {
  if (index < 900) return "dirt1";
  if (index < 1800) return "concrete";
  if (index < 2700) return "dirt2";
  if (index < 3600) return "asphalt";
  if (index < FINISH_SEGMENT) return "coastal";
  return "beach";
}

function addRoadPiece(enter, hold, leave, curve, hillY) {
  const startY = segments.length > 0 ? segments[segments.length - 1].p2.world.y : 0;
  const endY = startY + hillY;
  const total = enter + hold + leave;

  for (let n = 0; n < total; n++) {
    let c = 0;
    if (n < enter) {
      c = easeIn(0, curve, n / enter);
    } else if (n < enter + hold) {
      c = curve;
    } else {
      c = easeInOut(curve, 0, (n - enter - hold) / leave);
    }

    const prevY = segments.length > 0 ? segments[segments.length - 1].p2.world.y : 0;
    const nextY = easeInOut(startY, endY, (n + 1) / total);
    pushSegment(c, prevY, nextY);
  }
}

function pushSegment(curve, y1, y2) {
  const index = segments.length;
  const section = getSectionAt(index);
  const isDirt = section === "dirt1" || section === "dirt2";
  const roadWidth = section === "dirt2" ? 780 : 1000;

  const seg = {
    index,
    section,
    isDirt,
    roadWidth,
    curve,
    p1: { world: { x: 0, y: y1, z: index * SEGMENT_LENGTH }, camera: {}, screen: {} },
    p2: { world: { x: 0, y: y2, z: (index + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
    sprites: []
  };

  populateRoadsideSprites(seg);
  segments.push(seg);
}

function populateRoadsideSprites(seg) {
  const i = seg.index;
  if (i === FINISH_SEGMENT) {
    seg.sprites.push({ type: "finishArch", offset: 0, scale: 1 });
    return;
  }

  if (seg.section === "beach") {
    if (i % 9 === 0) {
      seg.sprites.push({ type: "umbrella", offset: -1.65, colorIndex: i % 3 });
      seg.sprites.push({ type: "umbrella", offset: 1.65, colorIndex: (i + 1) % 3 });
    }
    if (i % 14 === 3) {
      seg.sprites.push({ type: "palm", offset: -2.4, scale: 1.05 });
    }
    return;
  }

  if (seg.section === "coastal") {
    // Trees thin out and palm trees appear near the coast
    if (i % 12 === 0) {
      seg.sprites.push({ type: "palm", offset: -1.45 - (i % 3) * 0.25, scale: 0.95 + (i % 3) * 0.12 });
    }
    if (i % 18 === 6) {
      seg.sprites.push({ type: "palm", offset: 1.55 + (i % 2) * 0.3, scale: 1.0 });
    }
    if (i < 3950 && i % 22 === 4) {
      seg.sprites.push({ type: "roundTree", offset: -2.2, scale: 0.9, tone: i % 3 });
    }
    return;
  }

  // Dense forest / concrete / narrow dirt roadside trees of varied sizes and greens
  const density = seg.section === "dirt1" || seg.section === "dirt2" ? 4 : 6;
  if (i % density === 0) {
    const leftOffset = -1.35 - ((i * 7) % 10) * 0.16;
    const leftScale = 0.78 + ((i * 13) % 7) * 0.08;
    const leftType = (i % 3 === 0) ? "roundTree" : "pineTree";
    seg.sprites.push({ type: leftType, offset: leftOffset, scale: leftScale, tone: i % 3 });
  }
  if (i % density === 2) {
    const rightOffset = 1.35 + ((i * 11) % 10) * 0.16;
    const rightScale = 0.8 + ((i * 5) % 7) * 0.08;
    const rightType = (i % 4 === 2) ? "roundTree" : "pineTree";
    seg.sprites.push({ type: rightType, offset: rightOffset, scale: rightScale, tone: (i + 1) % 3 });
  }
}

function buildTrack() {
  segments = [];

  // 1. Dirt Forest (0..899)
  addRoadPiece(20, 90, 30, 0, 0);
  addRoadPiece(30, 120, 40, 1.8, 1200);
  addRoadPiece(30, 100, 30, -1.5, -800);
  addRoadPiece(35, 130, 45, 2.2, 1600);
  addRoadPiece(30, 110, 40, -2.0, -1200);
  addRoadPiece(25, 85, 30, 1.1, 600);

  // 2. Concrete Slabs (900..1799)
  addRoadPiece(30, 120, 30, 0, 0);
  addRoadPiece(35, 140, 35, -2.3, 1800);
  addRoadPiece(30, 120, 30, 2.5, -2000);
  addRoadPiece(30, 140, 40, -1.8, 1100);
  addRoadPiece(30, 100, 30, 1.4, -700);

  // 3. Narrower Dirt with Sharper Curves (1800..2699)
  addRoadPiece(25, 75, 25, 0, 0);
  addRoadPiece(30, 100, 35, 3.4, 1500);
  addRoadPiece(30, 95, 35, -3.6, -1800);
  addRoadPiece(25, 90, 30, 3.1, 1300);
  addRoadPiece(30, 100, 35, -3.3, -1400);
  addRoadPiece(25, 85, 30, 2.4, 800);

  // 4. Smooth Asphalt (2700..3599)
  addRoadPiece(30, 130, 30, 0, 0);
  addRoadPiece(40, 150, 40, -2.4, 2200);
  addRoadPiece(40, 150, 40, 2.6, -2400);
  addRoadPiece(30, 130, 30, -1.9, 1000);
  addRoadPiece(30, 110, 30, 1.7, -900);

  // 5. Coastal Asphalt -> Beach (3600..4499)
  addRoadPiece(30, 140, 30, -1.8, -600);
  addRoadPiece(35, 130, 35, 2.2, 900);
  addRoadPiece(30, 140, 30, -1.6, -1200);
  addRoadPiece(30, 150, 30, 1.2, -500);
  addRoadPiece(20, 160, 20, 0, 0);

  // Fill any remaining segments up to TOTAL_SEGMENTS
  while (segments.length < TOTAL_SEGMENTS) {
    const prevY = segments.length > 0 ? segments[segments.length - 1].p2.world.y : 0;
    pushSegment(0, prevY, prevY);
  }
}

/* ==========================================================================
   Math & Utility Helpers
   ========================================================================== */

function easeIn(a, b, percent) {
  return a + (b - a) * Math.pow(percent, 2);
}

function easeInOut(a, b, percent) {
  return a + (b - a) * (-Math.cos(percent * Math.PI) / 2 + 0.5);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function interpolate(a, b, percent) {
  return a + (b - a) * percent;
}

function findSegment(z) {
  const idx = clamp(Math.floor(z / SEGMENT_LENGTH), 0, segments.length - 1);
  return segments[idx];
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds * 100) % 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}

/* ==========================================================================
   Physics & Opponent AI
   ========================================================================== */

function stepCarPhysics(car, controls, dt, seg) {
  const isDirt = seg.isDirt;
  const offRoad = Math.abs(car.x) > 1.02;
  const speedRatio = car.speed / CAR_PHYSICS.maxSpeed;

  // Acceleration / braking
  car.braking = Boolean(controls.down && car.speed > 200);
  if (controls.up) {
    car.speed += CAR_PHYSICS.accel * dt;
  } else if (controls.down) {
    car.speed -= CAR_PHYSICS.brakeDecel * dt;
  } else {
    car.speed -= CAR_PHYSICS.coastDecel * dt;
  }

  // Surface and off-road speed caps
  let effectiveMax = CAR_PHYSICS.maxSpeed;
  if (isDirt) {
    effectiveMax *= CAR_PHYSICS.dirtSpeedMult;
  }
  if (offRoad) {
    car.speed -= CAR_PHYSICS.offRoadDecel * dt;
    effectiveMax = Math.min(effectiveMax, CAR_PHYSICS.offRoadMaxSpeed);
  }

  if (car.speed > effectiveMax) {
    car.speed = Math.max(effectiveMax, car.speed - CAR_PHYSICS.offRoadDecel * 0.65 * dt);
  }
  car.speed = clamp(car.speed, 0, CAR_PHYSICS.maxSpeed);

  // Steering & grip
  const grip = isDirt ? CAR_PHYSICS.dirtGripMult : 1.0;
  let steerInput = 0;
  if (controls.left) steerInput -= 1;
  if (controls.right) steerInput += 1;

  car.steer = steerInput;
  const turnFactor = (0.35 + 0.65 * speedRatio) * grip;
  car.x += steerInput * CAR_PHYSICS.steerSpeed * turnFactor * dt;

  // Centrifugal force in curves
  const curvePull = seg.curve * speedRatio * speedRatio * CAR_PHYSICS.centrifugal * (isDirt ? 1.18 : 1.0);
  car.x -= curvePull * dt;

  // Keep within roadside bounds
  car.x = clamp(car.x, -1.85, 1.85);

  // Advance forward
  car.z += car.speed * dt;
}

function computeAiControls(dt) {
  const seg = findSegment(opponent.z);
  const lookAheadCurve =
    (findSegment(opponent.z + SEGMENT_LENGTH * 8).curve +
      findSegment(opponent.z + SEGMENT_LENGTH * 14).curve +
      findSegment(opponent.z + SEGMENT_LENGTH * 20).curve) /
    3;

  // Small human-like imperfection so the race stays competitive and winnable
  opponent.aiNoisePhase += dt * 0.9;
  const humanMistake = Math.sin(opponent.aiNoisePhase) * 0.14 + Math.sin(opponent.aiNoisePhase * 2.3) * 0.06;

  // Base racing line
  let targetX = clamp(-lookAheadCurve * 0.11 + humanMistake, -0.62, 0.62);

  // Overtaking logic when approaching player from behind
  const zDiff = player.z - opponent.z;
  if (zDiff > 0 && zDiff < 1600 && Math.abs(player.x - opponent.x) < 0.6) {
    targetX = player.x > 0 ? -0.55 : 0.55;
  }

  opponent.aiTargetX = targetX;
  const dx = opponent.aiTargetX - opponent.x;

  const sharpTurn = Math.abs(lookAheadCurve) > 2.4 && opponent.speed > CAR_PHYSICS.maxSpeed * 0.78;
  const mildSlip = Math.abs(seg.curve) > 2.8 && seg.isDirt && opponent.speed > CAR_PHYSICS.maxSpeed * 0.72;

  return {
    up: !sharpTurn && !mildSlip,
    down: sharpTurn && Math.abs(lookAheadCurve) > 3.1,
    left: dx < -0.05,
    right: dx > 0.05
  };
}

function resolveCarCollision() {
  const dz = Math.abs(player.z - opponent.z);
  const dx = player.x - opponent.x;
  const minDx = CAR_PHYSICS.halfWidth * 2;

  if (dz < CAR_PHYSICS.lengthZ && Math.abs(dx) < minDx) {
    // Separate laterally so cars never pass through each other
    const overlap = minDx - Math.abs(dx);
    const pushDir = dx >= 0 ? 1 : -1;
    player.x = clamp(player.x + pushDir * (overlap * 0.52), -1.75, 1.75);
    opponent.x = clamp(opponent.x - pushDir * (overlap * 0.52), -1.75, 1.75);

    // If nearly aligned in X, also separate in Z
    if (Math.abs(dx) < minDx * 0.5) {
      if (player.z < opponent.z) {
        player.z = opponent.z - CAR_PHYSICS.lengthZ;
      } else {
        opponent.z = player.z - CAR_PHYSICS.lengthZ;
      }
    }

    if (collisionCooldown <= 0) {
      player.speed *= 0.88;
      opponent.speed *= 0.88;
      collisionCooldown = 0.25;
    }
  }
}

function spawnDustForCar(car, seg, dt) {
  const offRoad = Math.abs(car.x) > 1.02;
  if ((!seg.isDirt && !offRoad) || car.speed < 1800) return;

  if (Math.random() < dt * 42) {
    particles.push({
      z: car.z - 60,
      x: car.x + (Math.random() - 0.5) * 0.34,
      yOffset: 20 + Math.random() * 25,
      vx: (Math.random() - 0.5) * 0.4,
      vy: 40 + Math.random() * 70,
      life: 0.45 + Math.random() * 0.25,
      maxLife: 0.7,
      size: 16 + Math.random() * 18,
      color: offRoad && !seg.isDirt ? "105, 125, 70" : "166, 124, 82"
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.yOffset += p.vy * dt;
  }
}

/* ==========================================================================
   Pseudo-3D Projection & Rendering
   ========================================================================== */

function projectPoint(point, camX, camY, camZ, curveOffset) {
  const relZ = point.world.z - camZ;
  if (relZ <= 10) {
    point.screen.scale = 0;
    return false;
  }
  const scale = CAMERA_DEPTH / relZ;
  point.camera.x = point.world.x - camX + curveOffset;
  point.camera.y = point.world.y - camY;
  point.camera.z = relZ;

  point.screen.scale = scale;
  point.screen.x = Math.round(viewWidth / 2 + scale * point.camera.x * (viewWidth / 2));
  point.screen.y = Math.round(viewHeight / 2 - scale * point.camera.y * (viewHeight / 2));
  return true;
}

function drawPolygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawSkyAndHorizon(baseSeg, shakeX, shakeY) {
  const isBeachApproach = baseSeg.section === "coastal" || baseSeg.section === "beach";
  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewHeight * 0.56);
  if (isBeachApproach) {
    skyGrad.addColorStop(0, "#1d7ed6");
    skyGrad.addColorStop(0.65, "#67c7f9");
    skyGrad.addColorStop(1, "#fde68a");
  } else {
    skyGrad.addColorStop(0, "#235ea8");
    skyGrad.addColorStop(0.7, "#6bb6e8");
    skyGrad.addColorStop(1, "#cbeafe");
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const horizonY = viewHeight * 0.5 + shakeY;

  // Sun
  const sunX = viewWidth * 0.78 + shakeX * 0.2;
  const sunY = viewHeight * 0.2 + shakeY * 0.2;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 85);
  sunGlow.addColorStop(0, "#fffbeb");
  sunGlow.addColorStop(0.35, "#fde047");
  sunGlow.addColorStop(1, "rgba(253, 224, 71, 0)");
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 85, 0, Math.PI * 2);
  ctx.fill();

  // Distant sea visible in coastal & beach sections
  if (isBeachApproach) {
    ctx.fillStyle = "#0ea5e9";
    ctx.fillRect(0, horizonY - 26, viewWidth, 42);

    // Animated wave sparkles on the distant sea
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    const waveShift = (raceTime * 45) % 80;
    for (let wx = -80; wx < viewWidth + 80; wx += 80) {
      ctx.fillRect(wx + waveShift, horizonY - 14, 34, 3);
      ctx.fillRect(wx + 40 - waveShift * 0.6, horizonY - 5, 26, 2);
    }
  } else {
    // Distant forest hills
    ctx.fillStyle = "#3b6e52";
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 12);
    for (let hx = 0; hx <= viewWidth + 60; hx += 60) {
      const hillH = Math.sin(hx * 0.008 + baseSeg.index * 0.002) * 26 + 34;
      ctx.lineTo(hx, horizonY - hillH);
    }
    ctx.lineTo(viewWidth, horizonY + 12);
    ctx.closePath();
    ctx.fill();
  }
}

function getSegmentPalette(seg) {
  const alt = Math.floor(seg.index / 3) % 2 === 0;
  switch (seg.section) {
    case "dirt1":
    case "dirt2":
      return {
        grass: alt ? "#2d6a3e" : "#265934",
        rumble: alt ? "#6e4726" : "#5c3a1e",
        road: alt ? "#9c6b3f" : "#8e5f36",
        lane: "#7a4e2a"
      };
    case "concrete":
      return {
        grass: alt ? "#387544" : "#30663b",
        rumble: alt ? "#cbd5e1" : "#94a3b8",
        road: alt ? "#b8c0cc" : "#adb6c4",
        joint: "#64748b",
        lane: "#94a3b8"
      };
    case "asphalt":
      return {
        grass: alt ? "#3a7d44" : "#326d3b",
        rumble: alt ? "#ef4444" : "#f8fafc",
        road: alt ? "#334155" : "#2d394b",
        lane: alt ? "#f8fafc" : null
      };
    case "coastal":
      return {
        grass: alt ? "#d9c27e" : "#cbb36f",
        rumble: alt ? "#ef4444" : "#f8fafc",
        road: alt ? "#334155" : "#2d394b",
        lane: alt ? "#f8fafc" : null
      };
    case "beach":
    default:
      return {
        grass: alt ? "#f5d782" : "#ecc86c",
        rumble: alt ? "#fbbf24" : "#f8fafc",
        road: alt ? "#e7c16b" : "#dfb75e",
        lane: null
      };
  }
}

function drawRoadSegment(seg, x1, y1, w1, x2, y2, w2) {
  const pal = getSegmentPalette(seg);

  // Off-road ground
  ctx.fillStyle = pal.grass;
  ctx.fillRect(0, y2, viewWidth, y1 - y2 + 1);

  // In coastal & beach sections, draw turquoise sea on the right side
  if (seg.section === "coastal" || seg.section === "beach") {
    const seaStartX1 = x1 + w1 * 1.65;
    const seaStartX2 = x2 + w2 * 1.65;
    drawPolygon(seaStartX1, y1, viewWidth, y1, viewWidth, y2, seaStartX2, y2, "#0284c7");

    // Animated white foam along shoreline
    const foamShift = Math.sin(raceTime * 4 + seg.index * 0.2) * (w1 * 0.06);
    drawPolygon(
      seaStartX1 - w1 * 0.12 + foamShift,
      y1,
      seaStartX1 + w1 * 0.06 + foamShift,
      y1,
      seaStartX2 + w2 * 0.06 + foamShift,
      y2,
      seaStartX2 - w2 * 0.12 + foamShift,
      y2,
      "#e0f2fe"
    );
  }

  // Shoulders / rumble strips
  const r1 = w1 * 1.14;
  const r2 = w2 * 1.14;
  drawPolygon(x1 - r1, y1, x1 + r1, y1, x2 + r2, y2, x2 - r2, y2, pal.rumble);

  // Main road surface
  drawPolygon(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, pal.road);

  // Concrete slab joints
  if (seg.section === "concrete") {
    if (seg.index % 4 === 0) {
      const jointH = Math.max(1, (y1 - y2) * 0.18);
      drawPolygon(x1 - w1, y1, x1 + w1, y1, x2 + w2, y1 - jointH, x2 - w2, y1 - jointH, pal.joint);
    }
    const cw1 = w1 * 0.018;
    const cw2 = w2 * 0.018;
    drawPolygon(x1 - cw1, y1, x1 + cw1, y1, x2 + cw2, y2, x2 - cw2, y2, pal.lane);
  }

  // Asphalt dashed white lane lines
  if ((seg.section === "asphalt" || seg.section === "coastal") && pal.lane) {
    const lw1 = w1 * 0.03;
    const lw2 = w2 * 0.03;
    drawPolygon(x1 - lw1, y1, x1 + lw1, y1, x2 + lw2, y2, x2 - lw2, y2, pal.lane);
  }

  // Checkered finish line on road at FINISH_SEGMENT
  if (seg.index === FINISH_SEGMENT) {
    const cols = 10;
    const colW1 = (w1 * 2) / cols;
    const colW2 = (w2 * 2) / cols;
    for (let c = 0; c < cols; c++) {
      const color = c % 2 === 0 ? "#ffffff" : "#0f172a";
      drawPolygon(
        x1 - w1 + c * colW1,
        y1,
        x1 - w1 + (c + 1) * colW1,
        y1,
        x2 - w2 + (c + 1) * colW2,
        y2,
        x2 - w2 + c * colW2,
        y2,
        color
      );
    }
  }
}

function drawRoadsideSprite(sprite, screenX, screenY, scale, roadWidth) {
  if (sprite.type === "finishArch") {
    const archW = roadWidth * 2.25 * scale * (viewWidth / 2);
    const pillarW = Math.max(6, archW * 0.07);
    const archH = archW * 0.48;
    const bannerH = archH * 0.28;
    const leftX = screenX - archW / 2;
    const rightX = screenX + archW / 2 - pillarW;

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(leftX, screenY - archH, pillarW, archH);
    ctx.fillRect(rightX, screenY - archH, pillarW, archH);

    ctx.fillStyle = "#ef4444";
    ctx.fillRect(leftX, screenY - archH, archW, bannerH);

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.max(10, Math.round(bannerH * 0.62))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("BİTİŞ", screenX, screenY - archH + bannerH / 2);
    return;
  }

  const size = (sprite.scale || 1) * scale * (viewWidth / 2) * 340;
  if (size < 4) return;

  if (sprite.type === "pineTree") {
    const greens = ["#1b4332", "#2d6a4f", "#1e5631"];
    const trunkW = size * 0.14;
    const trunkH = size * 0.34;
    ctx.fillStyle = "#5c3d2e";
    ctx.fillRect(screenX - trunkW / 2, screenY - trunkH, trunkW, trunkH);

    ctx.fillStyle = greens[sprite.tone || 0];
    for (let layer = 0; layer < 3; layer++) {
      const topY = screenY - trunkH - size * (0.45 + layer * 0.24);
      const baseY = screenY - trunkH - size * (layer * 0.22);
      const halfW = size * (0.42 - layer * 0.08);
      ctx.beginPath();
      ctx.moveTo(screenX, topY);
      ctx.lineTo(screenX + halfW, baseY);
      ctx.lineTo(screenX - halfW, baseY);
      ctx.closePath();
      ctx.fill();
    }
  } else if (sprite.type === "roundTree") {
    const greens = ["#2f855a", "#38a169", "#276749"];
    const trunkW = size * 0.15;
    const trunkH = size * 0.4;
    ctx.fillStyle = "#6b4423";
    ctx.fillRect(screenX - trunkW / 2, screenY - trunkH, trunkW, trunkH);

    ctx.fillStyle = greens[sprite.tone || 0];
    ctx.beginPath();
    ctx.arc(screenX, screenY - trunkH - size * 0.28, size * 0.36, 0, Math.PI * 2);
    ctx.arc(screenX - size * 0.2, screenY - trunkH - size * 0.18, size * 0.25, 0, Math.PI * 2);
    ctx.arc(screenX + size * 0.2, screenY - trunkH - size * 0.18, size * 0.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (sprite.type === "palm") {
    const trunkH = size * 0.92;
    ctx.strokeStyle = "#8d6e63";
    ctx.lineWidth = Math.max(2, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(screenX, screenY);
    ctx.quadraticCurveTo(screenX + size * 0.08, screenY - trunkH * 0.5, screenX + size * 0.04, screenY - trunkH);
    ctx.stroke();

    const topX = screenX + size * 0.04;
    const topY = screenY - trunkH;
    ctx.fillStyle = "#22c55e";
    for (let a = 0; a < 5; a++) {
      const angle = -Math.PI + (a * Math.PI) / 4;
      ctx.beginPath();
      ctx.ellipse(
        topX + Math.cos(angle) * size * 0.28,
        topY + Math.sin(angle) * size * 0.14 + size * 0.06,
        size * 0.32,
        size * 0.09,
        angle * 0.5,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  } else if (sprite.type === "umbrella") {
    const colors = ["#ef4444", "#3b82f6", "#f59e0b"];
    const poleH = size * 0.55;
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = Math.max(2, size * 0.04);
    ctx.beginPath();
    ctx.moveTo(screenX, screenY);
    ctx.lineTo(screenX, screenY - poleH);
    ctx.stroke();

    ctx.fillStyle = colors[sprite.colorIndex || 0];
    ctx.beginPath();
    ctx.arc(screenX, screenY - poleH, size * 0.34, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
  }
}

/* ==========================================================================
   Procedural Car Drawing (Red Supercar & Blue 1960s Classic)
   ========================================================================== */

function drawCar(targetCtx, type, cx, bottomY, width, steer, braking) {
  const height = width * 0.56;
  targetCtx.save();
  targetCtx.translate(cx, bottomY);
  targetCtx.rotate((steer || 0) * 0.045);

  if (type === "red") {
    drawRedSupercar(targetCtx, width, height, braking);
  } else if (type === "blue") {
    drawBlueClassic(targetCtx, width, height, braking);
  } else {
    drawGreenRally(targetCtx, width, height, braking);
  }
  targetCtx.restore();
}

function drawRedSupercar(c, w, h, braking) {
  // Ground shadow
  c.fillStyle = "rgba(0, 0, 0, 0.42)";
  c.beginPath();
  c.ellipse(0, -h * 0.02, w * 0.52, h * 0.11, 0, 0, Math.PI * 2);
  c.fill();

  // Wide rear tires
  c.fillStyle = "#111827";
  c.fillRect(-w * 0.48, -h * 0.34, w * 0.17, h * 0.34);
  c.fillRect(w * 0.31, -h * 0.34, w * 0.17, h * 0.34);

  // Lower aggressive diffuser
  c.fillStyle = "#1e293b";
  c.beginPath();
  c.moveTo(-w * 0.42, -h * 0.08);
  c.lineTo(w * 0.42, -h * 0.08);
  c.lineTo(w * 0.38, -h * 0.25);
  c.lineTo(-w * 0.38, -h * 0.25);
  c.closePath();
  c.fill();

  // Twin exhaust pipes
  c.fillStyle = "#94a3b8";
  c.beginPath();
  c.arc(-w * 0.15, -h * 0.15, w * 0.032, 0, Math.PI * 2);
  c.arc(w * 0.15, -h * 0.15, w * 0.032, 0, Math.PI * 2);
  c.fill();

  // Sharp angular main body
  c.fillStyle = "#dc2626";
  c.beginPath();
  c.moveTo(-w * 0.49, -h * 0.22);
  c.lineTo(-w * 0.44, -h * 0.54);
  c.lineTo(-w * 0.24, -h * 0.62);
  c.lineTo(w * 0.24, -h * 0.62);
  c.lineTo(w * 0.44, -h * 0.54);
  c.lineTo(w * 0.49, -h * 0.22);
  c.closePath();
  c.fill();

  // Sleek low-slung cabin
  c.fillStyle = "#0f172a";
  c.beginPath();
  c.moveTo(-w * 0.27, -h * 0.6);
  c.lineTo(-w * 0.19, -h * 0.88);
  c.lineTo(w * 0.19, -h * 0.88);
  c.lineTo(w * 0.27, -h * 0.6);
  c.closePath();
  c.fill();

  // Cabin highlight
  c.fillStyle = "rgba(148, 163, 184, 0.35)";
  c.beginPath();
  c.moveTo(-w * 0.16, -h * 0.84);
  c.lineTo(w * 0.16, -h * 0.84);
  c.lineTo(w * 0.21, -h * 0.64);
  c.lineTo(-w * 0.21, -h * 0.64);
  c.closePath();
  c.fill();

  // Big rear wing + struts
  c.fillStyle = "#111827";
  c.fillRect(-w * 0.22, -h * 0.94, w * 0.04, h * 0.34);
  c.fillRect(w * 0.18, -h * 0.94, w * 0.04, h * 0.34);
  c.fillStyle = "#b91c1c";
  c.beginPath();
  c.moveTo(-w * 0.5, -h * 0.96);
  c.lineTo(w * 0.5, -h * 0.96);
  c.lineTo(w * 0.46, -h * 0.86);
  c.lineTo(-w * 0.46, -h * 0.86);
  c.closePath();
  c.fill();

  // Glowing tail lights
  c.save();
  c.shadowColor = "#ff2e2e";
  c.shadowBlur = braking ? 18 : 10;
  c.fillStyle = braking ? "#ff9999" : "#ff3b3b";
  c.fillRect(-w * 0.41, -h * 0.45, w * 0.17, h * 0.09);
  c.fillRect(w * 0.24, -h * 0.45, w * 0.17, h * 0.09);
  c.restore();
}

function drawBlueClassic(c, w, h, braking) {
  // Ground shadow
  c.fillStyle = "rgba(0, 0, 0, 0.38)";
  c.beginPath();
  c.ellipse(0, -h * 0.02, w * 0.48, h * 0.11, 0, 0, Math.PI * 2);
  c.fill();

  // Classic tires with whitewall/hubcap hint
  c.fillStyle = "#1f2937";
  c.fillRect(-w * 0.43, -h * 0.3, w * 0.14, h * 0.3);
  c.fillRect(w * 0.29, -h * 0.3, w * 0.14, h * 0.3);

  // Rounded 1960s body
  c.fillStyle = "#1d7ed6";
  c.beginPath();
  c.moveTo(-w * 0.44, -h * 0.18);
  c.quadraticCurveTo(-w * 0.46, -h * 0.58, -w * 0.3, -h * 0.62);
  c.lineTo(w * 0.3, -h * 0.62);
  c.quadraticCurveTo(w * 0.46, -h * 0.58, w * 0.44, -h * 0.18);
  c.closePath();
  c.fill();

  // Cream roof & pillars
  c.fillStyle = "#fef3c7";
  c.beginPath();
  c.moveTo(-w * 0.29, -h * 0.61);
  c.quadraticCurveTo(-w * 0.24, -h * 0.98, 0, -h * 0.98);
  c.quadraticCurveTo(w * 0.24, -h * 0.98, w * 0.29, -h * 0.61);
  c.closePath();
  c.fill();

  // Rear windshield
  c.fillStyle = "#334155";
  c.beginPath();
  c.moveTo(-w * 0.22, -h * 0.64);
  c.quadraticCurveTo(-w * 0.18, -h * 0.89, 0, -h * 0.89);
  c.quadraticCurveTo(w * 0.18, -h * 0.89, w * 0.22, -h * 0.64);
  c.closePath();
  c.fill();

  // Chrome rear bumper
  c.fillStyle = "#e2e8f0";
  c.fillRect(-w * 0.45, -h * 0.24, w * 0.9, h * 0.09);
  c.fillStyle = "#f8fafc";
  c.fillRect(-w * 0.45, -h * 0.24, w * 0.9, h * 0.03);

  // Classic round tail lights
  const lightRadius = w * 0.055;
  c.fillStyle = braking ? "#ff8080" : "#ef4444";
  c.strokeStyle = "#e2e8f0";
  c.lineWidth = Math.max(1.5, w * 0.015);

  c.beginPath();
  c.arc(-w * 0.31, -h * 0.42, lightRadius, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  c.beginPath();
  c.arc(w * 0.31, -h * 0.42, lightRadius, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  // License plate
  c.fillStyle = "#f8fafc";
  c.fillRect(-w * 0.09, -h * 0.42, w * 0.18, h * 0.12);
}

function drawGreenRally(c, w, h, braking) {
  // Ground shadow
  c.fillStyle = "rgba(0, 0, 0, 0.4)";
  c.beginPath();
  c.ellipse(0, -h * 0.02, w * 0.5, h * 0.11, 0, 0, Math.PI * 2);
  c.fill();

  // Wide rally tires + mudflaps
  c.fillStyle = "#111827";
  c.fillRect(-w * 0.47, -h * 0.34, w * 0.16, h * 0.34);
  c.fillRect(w * 0.31, -h * 0.34, w * 0.16, h * 0.34);
  c.fillStyle = "#dc2626";
  c.fillRect(-w * 0.46, -h * 0.14, w * 0.14, h * 0.08);
  c.fillRect(w * 0.32, -h * 0.14, w * 0.14, h * 0.08);

  // Muscular rally coupe body
  c.fillStyle = "#16a34a";
  c.beginPath();
  c.moveTo(-w * 0.46, -h * 0.18);
  c.lineTo(-w * 0.42, -h * 0.56);
  c.lineTo(-w * 0.27, -h * 0.62);
  c.lineTo(w * 0.27, -h * 0.62);
  c.lineTo(w * 0.42, -h * 0.56);
  c.lineTo(w * 0.46, -h * 0.18);
  c.closePath();
  c.fill();

  // Twin white racing stripes on trunk
  c.fillStyle = "#f8fafc";
  c.fillRect(-w * 0.09, -h * 0.61, w * 0.06, h * 0.41);
  c.fillRect(w * 0.03, -h * 0.61, w * 0.06, h * 0.41);

  // Cabin + rear window
  c.fillStyle = "#14532d";
  c.beginPath();
  c.moveTo(-w * 0.3, -h * 0.61);
  c.lineTo(-w * 0.22, -h * 0.9);
  c.lineTo(w * 0.22, -h * 0.9);
  c.lineTo(w * 0.3, -h * 0.61);
  c.closePath();
  c.fill();

  c.fillStyle = "#1e293b";
  c.beginPath();
  c.moveTo(-w * 0.22, -h * 0.64);
  c.lineTo(-w * 0.16, -h * 0.85);
  c.lineTo(w * 0.16, -h * 0.85);
  c.lineTo(w * 0.22, -h * 0.64);
  c.closePath();
  c.fill();

  // Rally roof scoop
  c.fillStyle = "#4ade80";
  c.fillRect(-w * 0.06, -h * 0.95, w * 0.12, h * 0.06);

  // Rear rally wing
  c.fillStyle = "#0f172a";
  c.fillRect(-w * 0.32, -h * 0.72, w * 0.04, h * 0.14);
  c.fillRect(w * 0.28, -h * 0.72, w * 0.04, h * 0.14);
  c.fillStyle = "#22c55e";
  c.fillRect(-w * 0.38, -h * 0.76, w * 0.76, h * 0.07);

  // Rear bumper + exhaust
  c.fillStyle = "#1e293b";
  c.fillRect(-w * 0.44, -h * 0.22, w * 0.88, h * 0.09);
  c.fillStyle = "#cbd5e1";
  c.beginPath();
  c.arc(w * 0.26, -h * 0.14, w * 0.036, 0, Math.PI * 2);
  c.fill();

  // Glowing rally tail lights
  c.save();
  c.shadowColor = "#ef4444";
  c.shadowBlur = braking ? 16 : 8;
  c.fillStyle = braking ? "#fca5a5" : "#ef4444";
  c.fillRect(-w * 0.4, -h * 0.46, w * 0.15, h * 0.11);
  c.fillRect(w * 0.25, -h * 0.46, w * 0.15, h * 0.11);
  c.restore();
}

function renderCarPreviews() {
  const redCtx = previewRedCanvas.getContext("2d");
  redCtx.clearRect(0, 0, previewRedCanvas.width, previewRedCanvas.height);
  drawCar(redCtx, "red", previewRedCanvas.width / 2, previewRedCanvas.height * 0.86, 220, 0, false);

  const blueCtx = previewBlueCanvas.getContext("2d");
  blueCtx.clearRect(0, 0, previewBlueCanvas.width, previewBlueCanvas.height);
  drawCar(blueCtx, "blue", previewBlueCanvas.width / 2, previewBlueCanvas.height * 0.86, 220, 0, false);

  const greenCtx = previewGreenCanvas.getContext("2d");
  greenCtx.clearRect(0, 0, previewGreenCanvas.width, previewGreenCanvas.height);
  drawCar(greenCtx, "green", previewGreenCanvas.width / 2, previewGreenCanvas.height * 0.86, 220, 0, false);
}

function renderScene() {
  const playerSeg = findSegment(player.z);
  const cameraZ = Math.max(0, player.z - CAMERA_OFFSET_Z);
  const baseSeg = findSegment(cameraZ);
  const basePercent = (cameraZ % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const cameraY = interpolate(baseSeg.p1.world.y, baseSeg.p2.world.y, basePercent) + CAMERA_HEIGHT;
  const cameraX = player.x * baseSeg.roadWidth;

  // Subtle camera shake on dirt when moving
  let shakeX = 0;
  let shakeY = 0;
  if (gameState === "racing" && playerSeg.isDirt && player.speed > 1500) {
    const intensity = (player.speed / CAR_PHYSICS.maxSpeed) * 4.2;
    shakeX = (Math.random() - 0.5) * intensity;
    shakeY = (Math.random() - 0.5) * intensity;
  }

  drawSkyAndHorizon(baseSeg, shakeX, shakeY);

  let dx = -(baseSeg.curve * basePercent);
  let x = 0;
  let maxY = viewHeight;
  const visibleSegments = [];

  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const segIdx = baseSeg.index + n;
    if (segIdx >= segments.length) break;

    const seg = segments[segIdx];
    const ok1 = projectPoint(seg.p1, cameraX - x, cameraY, cameraZ, 0);
    const ok2 = projectPoint(seg.p2, cameraX - x - dx, cameraY, cameraZ, 0);

    x += dx;
    dx += seg.curve;

    if (!ok1 || !ok2) continue;
    if (seg.p2.screen.y >= maxY) continue;

    const w1 = seg.p1.screen.scale * seg.roadWidth * (viewWidth / 2);
    const w2 = seg.p2.screen.scale * seg.roadWidth * (viewWidth / 2);

    drawRoadSegment(
      seg,
      seg.p1.screen.x + shakeX,
      seg.p1.screen.y + shakeY,
      w1,
      seg.p2.screen.x + shakeX,
      seg.p2.screen.y + shakeY,
      w2
    );

    seg.clipY = maxY;
    maxY = seg.p2.screen.y;
    visibleSegments.push(seg);
  }

  // Draw sprites, particles, and opponent back-to-front
  const oppSeg = findSegment(opponent.z);
  const playerScale = CAMERA_DEPTH / CAMERA_OFFSET_Z;
  const playerDrawY = viewHeight / 2 + playerScale * CAMERA_HEIGHT * (viewHeight / 2) + shakeY;
  const playerDrawW = Math.min(playerScale * (viewWidth / 2) * 430, viewWidth * 0.24);
  let playerDrawn = false;

  for (let n = visibleSegments.length - 1; n >= 0; n--) {
    const seg = visibleSegments[n];

    for (const sprite of seg.sprites) {
      const spriteX = seg.p1.screen.x + shakeX + sprite.offset * seg.p1.screen.scale * seg.roadWidth * (viewWidth / 2);
      drawRoadsideSprite(sprite, spriteX, seg.p1.screen.y + shakeY, seg.p1.screen.scale, seg.roadWidth);
    }

    // Draw dust particles belonging to this segment
    for (const p of particles) {
      if (Math.floor(p.z / SEGMENT_LENGTH) === seg.index) {
        const px = seg.p1.screen.x + shakeX + p.x * seg.p1.screen.scale * seg.roadWidth * (viewWidth / 2);
        const py = seg.p1.screen.y + shakeY - p.yOffset * seg.p1.screen.scale * (viewHeight / 2);
        const pr = Math.max(2, p.size * seg.p1.screen.scale * (viewWidth / 2));
        ctx.fillStyle = `rgba(${p.color}, ${(p.life / p.maxLife) * 0.55})`;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw opponent car if in this segment and ahead of camera
    if (seg.index === oppSeg.index && opponent.z > cameraZ + 50) {
      const oppPercent = (opponent.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const oppScale = interpolate(seg.p1.screen.scale, seg.p2.screen.scale, oppPercent);
      const oppScreenY = interpolate(seg.p1.screen.y, seg.p2.screen.y, oppPercent) + shakeY;
      const oppScreenX =
        interpolate(seg.p1.screen.x, seg.p2.screen.x, oppPercent) +
        shakeX +
        opponent.x * oppScale * seg.roadWidth * (viewWidth / 2);
      const oppW = oppScale * (viewWidth / 2) * 430;

      if (opponent.z <= player.z && !playerDrawn) {
        drawCar(ctx, player.type, viewWidth / 2 + shakeX, playerDrawY, playerDrawW, player.steer, player.braking);
        playerDrawn = true;
      }

      if (oppW > 6) {
        drawCar(ctx, opponent.type, oppScreenX, oppScreenY, oppW, opponent.steer, opponent.braking);
      }
    }

    if (seg.index === playerSeg.index && !playerDrawn) {
      drawCar(ctx, player.type, viewWidth / 2 + shakeX, playerDrawY, playerDrawW, player.steer, player.braking);
      playerDrawn = true;
    }
  }

  if (!playerDrawn) {
    drawCar(ctx, player.type, viewWidth / 2 + shakeX, playerDrawY, playerDrawW, player.steer, player.braking);
  }
}

/* ==========================================================================
   Scoreboard (localStorage)
   ========================================================================== */

function loadScoreboard() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveScoreEntry(entry) {
  const list = loadScoreboard();
  list.push(entry);
  list.sort((a, b) => a.time - b.time);
  const top10 = list.slice(0, 10);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(top10));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return top10;
}

function renderScoreboard(entries) {
  scoreboardBody.innerHTML = "";
  if (entries.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = "Henüz kayıtlı süre yok.";
    td.style.textAlign = "center";
    td.style.color = "#94a3b8";
    tr.appendChild(td);
    scoreboardBody.appendChild(tr);
    return;
  }

  entries.forEach((entry, index) => {
    const tr = document.createElement("tr");
    if (entry.id === newestScoreId) {
      tr.className = "newest-row";
    }

    const rankTd = document.createElement("td");
    rankTd.textContent = `${index + 1}.`;

    const nameTd = document.createElement("td");
    nameTd.textContent = entry.name;

    const carTd = document.createElement("td");
    carTd.textContent = entry.carName;

    const timeTd = document.createElement("td");
    timeTd.textContent = formatTime(entry.time);

    const resTd = document.createElement("td");
    resTd.textContent = entry.won ? "Kazandı" : "Kaybetti";
    resTd.className = entry.won ? "badge-win" : "badge-lose";

    tr.append(rankTd, nameTd, carTd, timeTd, resTd);
    scoreboardBody.appendChild(tr);
  });
}

/* ==========================================================================
   Game Flow & HUD Updates
   ========================================================================== */

function startRace(chosenCar) {
  playerCarType = chosenCar;
  const remainingCars = Object.keys(CAR_META).filter((id) => id !== chosenCar);
  opponentCarType = remainingCars[Math.floor(Math.random() * remainingCars.length)];
  playerName = (playerNameInput.value || "").trim() || "Yarışçı";

  buildTrack();
  particles = [];
  raceTime = 0;
  winner = null;
  collisionCooldown = 0;

  player = createCarState(playerCarType, -0.36);
  opponent = createCarState(opponentCarType, 0.36);

  progPlayer.className = `prog-car prog-${playerCarType}`;
  progOpponent.className = `prog-car prog-${opponentCarType}`;

  startScreen.classList.add("hidden");
  finishScreen.classList.add("hidden");
  pauseOverlay.classList.add("hidden");
  hud.classList.remove("hidden");
  countdownOverlay.classList.remove("hidden");

  gameState = "countdown";
  countdownTimer = 3.5;
  lastCountdownLabel = "";
  updateHud();
}

function restartRace() {
  startRace(playerCarType);
}

function togglePause() {
  if (gameState === "racing") {
    gameState = "paused";
    pauseOverlay.classList.remove("hidden");
  } else if (gameState === "paused") {
    gameState = "racing";
    pauseOverlay.classList.add("hidden");
    lastFrameTime = performance.now();
  }
}

function finishRace() {
  gameState = "finished";
  const playerWon = winner === "player";

  finishTitle.textContent = playerWon ? "KAZANDIN!" : "BİLGİSAYAR KAZANDI!";
  finishTitle.className = `finish-title ${playerWon ? "win" : "lose"}`;

  const carLabel = CAR_META[playerCarType].name;
  finishSummary.textContent = `${playerName} (${carLabel}) — Süren: ${formatTime(player.finishTime)}`;

  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: playerName,
    carName: carLabel,
    time: player.finishTime,
    won: playerWon
  };
  newestScoreId = entry.id;

  const updated = saveScoreEntry(entry);
  renderScoreboard(updated);

  hud.classList.add("hidden");
  finishScreen.classList.remove("hidden");
}

function updateHud() {
  const finishZ = FINISH_SEGMENT * SEGMENT_LENGTH;
  const playerPct = clamp((player.z / finishZ) * 100, 0, 100);
  const oppPct = clamp((opponent.z / finishZ) * 100, 0, 100);

  progPlayer.style.left = `${playerPct}%`;
  progOpponent.style.left = `${oppPct}%`;

  const position = player.z >= opponent.z ? "1." : "2.";
  hudPos.textContent = position;
  hudTime.textContent = formatTime(raceTime);
  hudSpeed.textContent = String(Math.round(player.speed * KMH_SCALE));

  const seg = findSegment(player.z);
  hudSurface.textContent = SURFACE_LABELS[seg.section] || "Yol";
}

function updateCountdown(dt) {
  countdownTimer -= dt;
  let label = "BAŞLA!";
  if (countdownTimer > 2.5) label = "3";
  else if (countdownTimer > 1.5) label = "2";
  else if (countdownTimer > 0.5) label = "1";

  if (label !== lastCountdownLabel) {
    lastCountdownLabel = label;
    countdownText.textContent = label;
  }

  if (countdownTimer <= 0) {
    countdownOverlay.classList.add("hidden");
    gameState = "racing";
  }
}

function updateRace(dt) {
  raceTime += dt;
  if (collisionCooldown > 0) collisionCooldown -= dt;

  const finishZ = FINISH_SEGMENT * SEGMENT_LENGTH;
  const playerSeg = findSegment(player.z);
  const oppSeg = findSegment(opponent.z);

  if (!player.finished) {
    stepCarPhysics(player, keys, dt, playerSeg);
    spawnDustForCar(player, playerSeg, dt);
    if (player.z >= finishZ) {
      player.finished = true;
      player.finishTime = raceTime;
      if (!winner) winner = "player";
    }
  } else {
    // Gentle coast after crossing finish arch
    player.speed = Math.max(0, player.speed - CAR_PHYSICS.coastDecel * 1.4 * dt);
    player.z = Math.min(player.z + player.speed * dt, (TOTAL_SEGMENTS - 20) * SEGMENT_LENGTH);
  }

  if (!opponent.finished) {
    const aiControls = computeAiControls(dt);
    stepCarPhysics(opponent, aiControls, dt, oppSeg);
    spawnDustForCar(opponent, oppSeg, dt);
    if (opponent.z >= finishZ) {
      opponent.finished = true;
      opponent.finishTime = raceTime;
      if (!winner) winner = "opponent";
    }
  } else {
    opponent.speed = Math.max(0, opponent.speed - CAR_PHYSICS.coastDecel * 1.4 * dt);
    opponent.z = Math.min(opponent.z + opponent.speed * dt, (TOTAL_SEGMENTS - 20) * SEGMENT_LENGTH);
  }

  if (!player.finished && !opponent.finished) {
    resolveCarCollision();
  }

  updateParticles(dt);
  updateHud();

  if (player.finished) {
    finishRace();
  }
}

/* ==========================================================================
   Main Loop & Events
   ========================================================================== */

function resizeCanvas() {
  viewWidth = window.innerWidth;
  viewHeight = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewWidth * dpr);
  canvas.height = Math.floor(viewHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function gameLoop(now) {
  if (!lastFrameTime) lastFrameTime = now;
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  if (gameState === "countdown") {
    updateCountdown(dt);
  } else if (gameState === "racing") {
    updateRace(dt);
  }

  renderScene();
  requestAnimationFrame(gameLoop);
}

function handleKeyChange(e, isDown) {
  const isTyping = document.activeElement === playerNameInput;

  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
    if (!isTyping) e.preventDefault();
  }

  if (isTyping) return;

  const code = e.code;
  if (code === "ArrowUp" || code === "KeyW") keys.up = isDown;
  if (code === "ArrowDown" || code === "KeyS") keys.down = isDown;
  if (code === "ArrowLeft" || code === "KeyA") keys.left = isDown;
  if (code === "ArrowRight" || code === "KeyD") keys.right = isDown;

  if (isDown && !e.repeat) {
    if (code === "KeyP" && (gameState === "racing" || gameState === "paused")) {
      togglePause();
    } else if (code === "KeyR" && (gameState === "racing" || gameState === "paused" || gameState === "countdown")) {
      restartRace();
    }
  }
}

window.addEventListener("resize", resizeCanvas);
window.addEventListener("keydown", (e) => handleKeyChange(e, true), { passive: false });
window.addEventListener("keyup", (e) => handleKeyChange(e, false));

carChoiceButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const chosen = btn.dataset.car;
    if (chosen === "red" || chosen === "blue" || chosen === "green") {
      startRace(chosen);
    }
  });
});

btnResume.addEventListener("click", togglePause);
btnRestartPause.addEventListener("click", restartRace);
btnRaceAgain.addEventListener("click", () => {
  finishScreen.classList.add("hidden");
  startScreen.classList.remove("hidden");
  gameState = "start";
});

btnClearScores.addEventListener("click", () => {
  clearDialog.showModal();
});

clearDialog.addEventListener("close", () => {
  if (clearDialog.returnValue === "confirm") {
    localStorage.removeItem(STORAGE_KEY);
    newestScoreId = null;
    renderScoreboard([]);
  }
  clearDialog.returnValue = "";
});

/* Initial Boot */
buildTrack();
resizeCanvas();
renderCarPreviews();
requestAnimationFrame(gameLoop);
