const STORAGE_KEY = "forgelab_state_v1";

const state = {
  design: {
    problem: "",
  },
  tests: [],
};

const refs = {
  loginView: document.getElementById("loginView"),
  homeView: document.getElementById("homeView"),
  loginForm: document.getElementById("loginForm"),
  goHomeButton: document.getElementById("goHomeButton"),
  lineZoneButton: document.getElementById("lineZoneButton"),
  imagePortalButton: document.getElementById("imagePortalButton"),
  lineZonePanel: document.getElementById("lineZonePanel"),
  imagePortalPanel: document.getElementById("imagePortalPanel"),
  solidModeButton: document.getElementById("solidModeButton"),
  surfaceModeButton: document.getElementById("surfaceModeButton"),
  meshModeButton: document.getElementById("meshModeButton"),
  fullscreenLineButton: document.getElementById("fullscreenLineButton"),
  clearLineButton: document.getElementById("clearLineButton"),
  lineCanvas: document.getElementById("lineCanvas"),
  designForm: document.getElementById("designForm"),
  testCaseForm: document.getElementById("testCaseForm"),
  list: document.getElementById("testCaseList"),
  template: document.getElementById("testCaseTemplate"),
  statusFilter: document.getElementById("statusFilter"),
  casesCount: document.getElementById("casesCount"),
  passCount: document.getElementById("passCount"),
  failCount: document.getElementById("failCount"),
  completionRate: document.getElementById("completionRate"),
};

function uid() {
  return Math.random().toString(16).slice(2, 10);
}

let isDrawing = false;
let isPointerDown = false;
let lastPointer = null;
let isSketchKeyDown = false;
let yaw = 0;
let pitch = -0.18;
let zoom = 1;
let strokes = [];
let currentStroke = null;
let activePointerId = null;
let pinchStartDistance = null;
let pinchStartZoom = 1;
const activePointers = new Map();
let orbitVelocity = 0;
let cadMode = "solid";

function getCanvasContext() {
  return refs.lineCanvas.getContext("2d");
}

function resizeLineCanvas() {
  const rect = refs.lineCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  refs.lineCanvas.width = Math.floor(rect.width);
  refs.lineCanvas.height = Math.floor(rect.height);
}

function getCanvasPoint(event) {
  const rect = refs.lineCanvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function distanceBetweenPointers() {
  const points = [...activePointers.values()];
  if (points.length < 2) return 0;
  const dx = points[0].x - points[1].x;
  const dy = points[0].y - points[1].y;
  return Math.hypot(dx, dy);
}

function clampZoom(value) {
  return Math.max(0.4, Math.min(3, value));
}

function startPointer(event) {
  refs.lineCanvas.setPointerCapture(event.pointerId);
  const point = getCanvasPoint(event);
  activePointers.set(event.pointerId, point);

  if (activePointers.size === 2) {
    pinchStartDistance = distanceBetweenPointers();
    pinchStartZoom = zoom;
    isDrawing = false;
    currentStroke = null;
    activePointerId = null;
    return;
  }

  isPointerDown = true;
  activePointerId = event.pointerId;
  lastPointer = point;

  if (isSketchKeyDown) {
    isDrawing = true;
    currentStroke = [lastPointer];
    strokes.push(currentStroke);
  }
}

function movePointer(event) {
  const point = getCanvasPoint(event);
  if (activePointers.has(event.pointerId)) {
    activePointers.set(event.pointerId, point);
  }

  if (activePointers.size === 2 && pinchStartDistance) {
    const currentDistance = distanceBetweenPointers();
    if (currentDistance > 0) {
      zoom = clampZoom((currentDistance / pinchStartDistance) * pinchStartZoom);
    }
    return;
  }

  if (!isPointerDown || event.pointerId !== activePointerId) return;

  const dx = point.x - lastPointer.x;
  const dy = point.y - lastPointer.y;

  if (isSketchKeyDown) {
    if (!isDrawing) {
      isDrawing = true;
      currentStroke = [point];
      strokes.push(currentStroke);
    } else if (currentStroke) {
      currentStroke.push(point);
    }
  } else {
    yaw += dx * 0.01;
    pitch += dy * 0.01;
    pitch = Math.max(-1.2, Math.min(1.2, pitch));
    orbitVelocity = Math.min(1, Math.hypot(dx, dy) / 16);
  }

  lastPointer = point;
}

function stopPointer(event) {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) {
    pinchStartDistance = null;
  }

  if (event.pointerId !== activePointerId) return;

  isPointerDown = false;
  isDrawing = false;
  currentStroke = null;
  lastPointer = null;
  activePointerId = null;
}

function rotatePoint(point) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);

  const x1 = point.x * cy - point.z * sy;
  const z1 = point.x * sy + point.z * cy;
  const y2 = point.y * cx - z1 * sx;
  const z2 = point.y * sx + z1 * cx;

  return { x: x1, y: y2, z: z2 };
}

function projectPoint(point) {
  const rotated = rotatePoint(point);
  const cameraDistance = 580;
  const depth = rotated.z + cameraDistance;
  const scale = (350 * zoom) / Math.max(1, depth);

  return {
    x: refs.lineCanvas.width / 2 + rotated.x * scale,
    y: refs.lineCanvas.height / 2 - rotated.y * scale,
  };
}

function drawSegment(ctx, a, b) {
  const pa = projectPoint(a);
  const pb = projectPoint(b);
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.lineTo(pb.x, pb.y);
  ctx.stroke();
}

function drawPolyline(ctx, points) {
  if (points.length < 2) return;
  ctx.beginPath();
  const first = projectPoint(points[0]);
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i += 1) {
    const p = projectPoint(points[i]);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

function drawCylinder(ctx, center, radius, length, segments = 18, connectorStep = 3) {
  const front = [];
  const back = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = (i / segments) * Math.PI * 2;
    const y = center.y + Math.cos(t) * radius;
    const z = center.z + Math.sin(t) * radius;
    front.push({ x: center.x, y, z });
    back.push({ x: center.x + length, y, z });
  }
  drawPolyline(ctx, front);
  drawPolyline(ctx, back);

  for (let i = 0; i < segments; i += connectorStep) {
    drawSegment(ctx, front[i], back[i]);
  }
}

function drawBox(ctx, min, max) {
  const p = [
    { x: min.x, y: min.y, z: min.z },
    { x: max.x, y: min.y, z: min.z },
    { x: max.x, y: max.y, z: min.z },
    { x: min.x, y: max.y, z: min.z },
    { x: min.x, y: min.y, z: max.z },
    { x: max.x, y: min.y, z: max.z },
    { x: max.x, y: max.y, z: max.z },
    { x: min.x, y: max.y, z: max.z },
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  edges.forEach(([a, b]) => drawSegment(ctx, p[a], p[b]));
}

function renderGrid(ctx) {
  const w = 420;
  const h = 260;
  const nearZ = 80;
  const farZ = 620;
  const step = 40;

  ctx.strokeStyle = "#c8d2df";
  ctx.lineWidth = 1;

  for (let x = -w / 2; x <= w / 2; x += step) {
    drawSegment(ctx, { x, y: -h / 2, z: nearZ }, { x, y: -h / 2, z: farZ });
    drawSegment(ctx, { x, y: h / 2, z: nearZ }, { x, y: h / 2, z: farZ });
  }

  for (let z = nearZ; z <= farZ; z += step) {
    drawSegment(ctx, { x: -w / 2, y: -h / 2, z }, { x: w / 2, y: -h / 2, z });
    drawSegment(ctx, { x: -w / 2, y: h / 2, z }, { x: w / 2, y: h / 2, z });
  }

  for (let y = -h / 2; y <= h / 2; y += step) {
    drawSegment(ctx, { x: -w / 2, y, z: nearZ }, { x: -w / 2, y, z: farZ });
    drawSegment(ctx, { x: w / 2, y, z: nearZ }, { x: w / 2, y, z: farZ });
  }

  ctx.lineWidth = 1.6;
  drawSegment(ctx, { x: -w / 2, y: -h / 2, z: nearZ }, { x: w / 2, y: -h / 2, z: nearZ });
  drawSegment(ctx, { x: w / 2, y: -h / 2, z: nearZ }, { x: w / 2, y: h / 2, z: nearZ });
  drawSegment(ctx, { x: w / 2, y: h / 2, z: nearZ }, { x: -w / 2, y: h / 2, z: nearZ });
  drawSegment(ctx, { x: -w / 2, y: h / 2, z: nearZ }, { x: -w / 2, y: -h / 2, z: nearZ });
  drawSegment(ctx, { x: -w / 2, y: -h / 2, z: farZ }, { x: w / 2, y: -h / 2, z: farZ });
  drawSegment(ctx, { x: w / 2, y: -h / 2, z: farZ }, { x: w / 2, y: h / 2, z: farZ });
  drawSegment(ctx, { x: w / 2, y: h / 2, z: farZ }, { x: -w / 2, y: h / 2, z: farZ });
  drawSegment(ctx, { x: -w / 2, y: h / 2, z: farZ }, { x: -w / 2, y: -h / 2, z: farZ });

  const axisZ = (nearZ + farZ) / 2;
  ctx.lineWidth = 2.1;
  ctx.strokeStyle = "#d75050";
  drawSegment(ctx, { x: -w / 2, y: 0, z: axisZ }, { x: w / 2, y: 0, z: axisZ });

  ctx.strokeStyle = "#4dbf67";
  drawSegment(ctx, { x: 0, y: -h / 2, z: axisZ }, { x: 0, y: h / 2, z: axisZ });

  const xLabel = projectPoint({ x: w / 2 + 18, y: 0, z: axisZ });
  const yLabel = projectPoint({ x: 0, y: h / 2 + 18, z: axisZ });
  ctx.fillStyle = "#d75050";
  ctx.font = "600 14px IBM Plex Mono, monospace";
  ctx.fillText("X", xLabel.x, xLabel.y);
  ctx.fillStyle = "#4dbf67";
  ctx.fillText("Y", yLabel.x, yLabel.y);
}

function renderDrillDemo(ctx, mode) {
  if (mode === "mesh") {
    ctx.strokeStyle = "#87a5d3";
    ctx.lineWidth = 1.1;
  } else if (mode === "surface") {
    ctx.strokeStyle = "#8aa6c0";
    ctx.lineWidth = 1.4;
  } else {
    ctx.strokeStyle = "#c8d5e8";
    ctx.lineWidth = 2.2;
  }

  // Main motor body
  drawCylinder(ctx, { x: -150, y: -25, z: 320 }, 52, 230, 20, mode === "mesh" ? 2 : 6);
  drawCylinder(ctx, { x: 56, y: -25, z: 320 }, 38, 70, 18, mode === "mesh" ? 2 : 6);

  // Front chuck
  drawCylinder(ctx, { x: 128, y: -25, z: 320 }, 22, 52, 14, mode === "mesh" ? 2 : 5);

  // Drill bit
  drawSegment(
    ctx,
    { x: 176, y: -25, z: 320 },
    { x: 320, y: -25, z: 320 }
  );
  drawSegment(
    ctx,
    { x: 176, y: -18, z: 320 },
    { x: 320, y: -18, z: 320 }
  );

  // Handle + grip block
  drawBox(
    ctx,
    { x: -38, y: 8, z: 286 },
    { x: 74, y: 165, z: 352 }
  );
  drawBox(
    ctx,
    { x: -70, y: 148, z: 274 },
    { x: 108, y: 218, z: 362 }
  );
}

function setCadMode(mode) {
  cadMode = mode;
  refs.solidModeButton.classList.toggle("active", mode === "solid");
  refs.surfaceModeButton.classList.toggle("active", mode === "surface");
  refs.meshModeButton.classList.toggle("active", mode === "mesh");
}

function renderStrokes(ctx) {
  ctx.strokeStyle = "#45ffe7";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  strokes.forEach((stroke) => {
    if (stroke.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length; i += 1) {
      ctx.lineTo(stroke[i].x, stroke[i].y);
    }
    ctx.stroke();
  });
}

function renderLineZone() {
  const ctx = getCanvasContext();
  const fadeAlpha = 0.15 + (1 - orbitVelocity) * 0.55;
  ctx.fillStyle = `rgba(10, 15, 23, ${fadeAlpha})`;
  ctx.fillRect(0, 0, refs.lineCanvas.width, refs.lineCanvas.height);
  if (cadMode !== "solid") renderGrid(ctx);
  renderDrillDemo(ctx, cadMode);
  renderStrokes(ctx);
  orbitVelocity *= 0.9;
  requestAnimationFrame(renderLineZone);
}

function showHomeView() {
  refs.loginView.classList.add("hidden");
  refs.homeView.classList.remove("hidden");
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.design = { ...state.design, ...parsed.design };
      state.tests = Array.isArray(parsed.tests) ? parsed.tests : [];
    }
  } catch {
    // Ignore malformed local data and continue with default state.
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function setDesignFormValues() {
  document.getElementById("problem").value = state.design.problem;
}

function updateMetrics() {
  const total = state.tests.length;
  const pass = state.tests.filter((item) => item.status === "Pass").length;
  const fail = state.tests.filter((item) => item.status === "Fail").length;
  const completed = pass + fail;
  const completion = total ? Math.round((completed / total) * 100) : 0;

  refs.casesCount.textContent = String(total);
  refs.passCount.textContent = String(pass);
  refs.failCount.textContent = String(fail);
  refs.completionRate.textContent = `${completion}%`;
}

function renderCases() {
  refs.list.innerHTML = "";
  const filter = refs.statusFilter.value;
  const visible =
    filter === "All"
      ? state.tests
      : state.tests.filter((item) => item.status === filter);

  if (!visible.length) {
    const li = document.createElement("li");
    li.className = "test-case";
    li.innerHTML = `<p class="notes">No test cases for this filter.</p>`;
    refs.list.append(li);
    updateMetrics();
    return;
  }

  visible.forEach((item) => {
    const node = refs.template.content.firstElementChild.cloneNode(true);
    const title = node.querySelector("h5");
    const chip = node.querySelector(".chip");
    const statusEditor = node.querySelector(".status-editor");
    const removeButton = node.querySelector(".btn-danger");

    title.textContent = `Test Case ${item.id.slice(0, 4).toUpperCase()}`;
    chip.textContent = `${item.priority} • ${item.status}`;
    chip.classList.toggle("pass", item.status === "Pass");
    chip.classList.toggle("fail", item.status === "Fail");
    statusEditor.value = item.status;

    statusEditor.addEventListener("change", (event) => {
      const index = state.tests.findIndex((test) => test.id === item.id);
      if (index === -1) return;
      state.tests[index].status = event.target.value;
      saveState();
      renderCases();
    });

    removeButton.addEventListener("click", () => {
      state.tests = state.tests.filter((test) => test.id !== item.id);
      saveState();
      renderCases();
    });

    refs.list.append(node);
  });

  updateMetrics();
}

function addListeners() {
  refs.goHomeButton.addEventListener("click", showHomeView);
  refs.lineZoneButton.addEventListener("click", () => {
    refs.lineZonePanel.classList.toggle("hidden");
    requestAnimationFrame(resizeLineCanvas);
  });
  refs.imagePortalButton.addEventListener("click", () => {
    refs.imagePortalPanel.classList.toggle("hidden");
  });
  refs.solidModeButton.addEventListener("click", () => setCadMode("solid"));
  refs.surfaceModeButton.addEventListener("click", () => setCadMode("surface"));
  refs.meshModeButton.addEventListener("click", () => setCadMode("mesh"));
  refs.lineCanvas.addEventListener("pointerdown", startPointer);
  refs.lineCanvas.addEventListener("pointermove", movePointer);
  refs.lineCanvas.addEventListener("pointerup", stopPointer);
  refs.lineCanvas.addEventListener("pointercancel", stopPointer);
  refs.lineCanvas.addEventListener("pointerleave", stopPointer);
  refs.lineCanvas.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const delta = -event.deltaY * 0.001;
      zoom = clampZoom(zoom + delta);
    },
    { passive: false }
  );
  refs.fullscreenLineButton.addEventListener("click", async () => {
    if (!document.fullscreenElement) {
      await refs.lineZonePanel.requestFullscreen();
      refs.fullscreenLineButton.textContent = "Exit Fullscreen";
    } else {
      await document.exitFullscreen();
      refs.fullscreenLineButton.textContent = "Fullscreen";
    }
  });
  document.addEventListener("fullscreenchange", () => {
    refs.fullscreenLineButton.textContent = document.fullscreenElement
      ? "Exit Fullscreen"
      : "Fullscreen";
    requestAnimationFrame(resizeLineCanvas);
  });
  refs.clearLineButton.addEventListener("click", () => {
    strokes = [];
  });
  window.addEventListener("resize", resizeLineCanvas);
  window.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() === "s") isSketchKeyDown = true;
  });
  window.addEventListener("keyup", (event) => {
    if (event.key.toLowerCase() === "s") {
      isSketchKeyDown = false;
      isDrawing = false;
      currentStroke = null;
    }
  });

  refs.loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    showHomeView();
  });

  refs.designForm.addEventListener("submit", (event) => {
    event.preventDefault();

    state.design.problem = document.getElementById("problem").value.trim();

    saveState();
  });

  refs.testCaseForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const test = {
      id: uid(),
      priority: document.getElementById("testPriority").value,
      status: document.getElementById("testStatus").value,
    };

    state.tests.unshift(test);
    refs.testCaseForm.reset();
    document.getElementById("testPriority").value = "Medium";
    document.getElementById("testStatus").value = "Not Run";

    saveState();
    renderCases();
  });

  refs.statusFilter.addEventListener("change", renderCases);
}

function init() {
  loadState();
  resizeLineCanvas();
  renderLineZone();
  setDesignFormValues();
  addListeners();
  renderCases();
}

init();
