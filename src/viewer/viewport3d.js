/**
 * High-DPI touch-friendly 3D structural viewport (Z-up, Autodesk Robot convention).
 * Supports 1-finger orbit, 2-finger pinch-zoom + pan, tap-to-inspect, view presets, and depth sorting.
 */

const PALETTE = [
  "#38bdf8",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#a78bfa",
  "#fb923c",
  "#2dd4bf",
  "#e879f9",
];

function hashColor(label, colorMap) {
  const key = label || "Default";
  if (!colorMap.has(key)) {
    colorMap.set(key, PALETTE[colorMap.size % PALETTE.length]);
  }
  return colorMap.get(key);
}

function pointToSegmentDist2D(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export class Viewport3D {
  constructor(canvas, onSelect) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onSelect = onSelect || (() => {});

    this.model = null;
    this.bounds = null;
    this.colorMap = new Map();

    // Camera state (Z-up)
    this.yaw = Math.PI * 0.75;
    this.pitch = 0.48;
    this.distance = 20;
    this.target = { x: 0, y: 0, z: 0 };

    // Options
    this.showNodes = true;
    this.showLabels = false;
    this.showSupports = true;
    this.showGrid = true;
    this.colorMode = "group"; // 'group' | 'uniform'
    this.selection = null; // { type: 'node'|'member', index: number }

    this.projectedNodes = [];
    this.rafId = null;

    this._bindEvents();
    this._resize();
  }

  _bindEvents() {
    this._onResize = () => this._resize();
    window.addEventListener("resize", this._onResize);

    // Touch state
    let touchMode = null;
    let lastSingle = null;
    let downPos = null;
    let maxMove = 0;
    let lastPinchDist = 0;
    let lastPinchMid = null;

    this.canvas.addEventListener(
      "touchstart",
      (e) => {
        e.preventDefault();
        if (e.touches.length === 1) {
          touchMode = "orbit";
          const t = e.touches[0];
          lastSingle = { x: t.clientX, y: t.clientY };
          downPos = { x: t.clientX, y: t.clientY };
          maxMove = 0;
        } else if (e.touches.length === 2) {
          touchMode = "pinch";
          const [t1, t2] = e.touches;
          lastPinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
          lastPinchMid = {
            x: (t1.clientX + t2.clientX) / 2,
            y: (t1.clientY + t2.clientY) / 2,
          };
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener(
      "touchmove",
      (e) => {
        e.preventDefault();
        if (e.touches.length === 1 && touchMode === "orbit" && lastSingle) {
          const t = e.touches[0];
          const dx = t.clientX - lastSingle.x;
          const dy = t.clientY - lastSingle.y;
          maxMove = Math.max(maxMove, Math.hypot(t.clientX - downPos.x, t.clientY - downPos.y));
          this.yaw -= dx * 0.008;
          this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch + dy * 0.008));
          lastSingle = { x: t.clientX, y: t.clientY };
          this.requestRender();
        } else if (e.touches.length === 2) {
          const [t1, t2] = e.touches;
          const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
          const mid = {
            x: (t1.clientX + t2.clientX) / 2,
            y: (t1.clientY + t2.clientY) / 2,
          };
          if (lastPinchDist > 0) {
            const scale = lastPinchDist / Math.max(10, dist);
            this.distance = Math.max(0.2, Math.min(this._maxDist(), this.distance * scale));
          }
          if (lastPinchMid) {
            this._panByPixels(mid.x - lastPinchMid.x, mid.y - lastPinchMid.y);
          }
          lastPinchDist = dist;
          lastPinchMid = mid;
          this.requestRender();
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener("touchend", (e) => {
      if (touchMode === "orbit" && e.touches.length === 0 && downPos && maxMove < 9) {
        const rect = this.canvas.getBoundingClientRect();
        this._pickAt(downPos.x - rect.left, downPos.y - rect.top);
      }
      if (e.touches.length === 0) {
        touchMode = null;
        lastSingle = null;
        lastPinchMid = null;
      } else if (e.touches.length === 1) {
        touchMode = "orbit";
        lastSingle = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    });

    // Mouse controls for desktop/tablet
    let mouseDown = false;
    let mousePan = false;
    let lastMouse = null;
    let mouseMoved = 0;

    this.canvas.addEventListener("mousedown", (e) => {
      mouseDown = true;
      mousePan = e.button === 2 || e.shiftKey;
      lastMouse = { x: e.clientX, y: e.clientY };
      mouseMoved = 0;
    });

    window.addEventListener("mousemove", (e) => {
      if (!mouseDown || !lastMouse) return;
      const dx = e.clientX - lastMouse.x;
      const dy = e.clientY - lastMouse.y;
      mouseMoved += Math.hypot(dx, dy);
      if (mousePan) {
        this._panByPixels(dx, dy);
      } else {
        this.yaw -= dx * 0.007;
        this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch + dy * 0.007));
      }
      lastMouse = { x: e.clientX, y: e.clientY };
      this.requestRender();
    });

    window.addEventListener("mouseup", (e) => {
      if (mouseDown && mouseMoved < 6 && e.target === this.canvas) {
        const rect = this.canvas.getBoundingClientRect();
        this._pickAt(e.clientX - rect.left, e.clientY - rect.top);
      }
      mouseDown = false;
      lastMouse = null;
    });

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.12 : 0.89;
        this.distance = Math.max(0.2, Math.min(this._maxDist(), this.distance * factor));
        this.requestRender();
      },
      { passive: false }
    );
  }

  _maxDist() {
    return Math.max(500, (this.bounds?.radius || 10) * 35);
  }

  _panByPixels(dx, dy) {
    const { right, up } = this._cameraBasis();
    const h = this.canvas.clientHeight || 600;
    const worldPerPx = (this.distance * 0.85) / h;
    this.target.x -= (right.x * dx - up.x * dy) * worldPerPx;
    this.target.y -= (right.y * dx - up.y * dy) * worldPerPx;
    this.target.z -= (right.z * dx - up.z * dy) * worldPerPx;
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight - 60;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.dpr = dpr;
    this.width = w;
    this.height = h;
    this.requestRender();
  }

  setModel(model) {
    this.model = model;
    this.colorMap.clear();
    this.selection = null;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const n of model.nodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.z < minZ) minZ = n.z;
      if (n.x > maxX) maxX = n.x;
      if (n.y > maxY) maxY = n.y;
      if (n.z > maxZ) maxZ = n.z;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1);
    this.bounds = {
      minX, minY, minZ, maxX, maxY, maxZ,
      cx, cy, cz,
      radius: span * 0.65,
    };

    this.setView("iso");
  }

  setView(preset) {
    if (!this.bounds) return;
    if (preset === "iso") {
      this.yaw = Math.PI * 0.72;
      this.pitch = 0.45;
    } else if (preset === "top") {
      this.yaw = -Math.PI / 2;
      this.pitch = 1.53;
    } else if (preset === "front") {
      this.yaw = -Math.PI / 2;
      this.pitch = 0.02;
    } else if (preset === "right") {
      this.yaw = 0;
      this.pitch = 0.02;
    }
    if (preset === "fit" || preset === "iso" || preset === "top" || preset === "front" || preset === "right") {
      this.target = { x: this.bounds.cx, y: this.bounds.cy, z: this.bounds.cz };
      this.distance = this.bounds.radius * 2.75;
    }
    this._resize();
    this.requestRender();
  }

  _cameraBasis() {
    // Camera eye position in Z-up spherical coordinates around target
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);

    const forward = { x: -cp * cy, y: -cp * sy, z: -sp };
    // Right = normalize(forward x worldUp(0,0,1))
    let rx = forward.y;
    let ry = -forward.x;
    let rz = 0;
    const rLen = Math.hypot(rx, ry) || 1;
    rx /= rLen;
    ry /= rLen;
    const right = { x: rx, y: ry, z: rz };
    // Up = right x forward
    const up = {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    };
    const eye = {
      x: this.target.x - forward.x * this.distance,
      y: this.target.y - forward.y * this.distance,
      z: this.target.z - forward.z * this.distance,
    };
    return { eye, forward, right, up };
  }

  _projectPoint(px, py, pz, cam, focal) {
    const vx = px - cam.eye.x;
    const vy = py - cam.eye.y;
    const vz = pz - cam.eye.z;

    const cz = vx * cam.forward.x + vy * cam.forward.y + vz * cam.forward.z;
    if (cz <= 0.05) return null;
    const cx = vx * cam.right.x + vy * cam.right.y + vz * cam.right.z;
    const cy = vx * cam.up.x + vy * cam.up.y + vz * cam.up.z;

    return {
      sx: this.width / 2 + (cx / cz) * focal,
      sy: this.height / 2 - (cy / cz) * focal,
      depth: cz,
    };
  }

  _pickAt(px, py) {
    if (!this.model) return;
    // Check nodes first
    let bestNode = -1;
    let bestNodeDist = 22;
    if (this.showNodes) {
      for (let i = 0; i < this.projectedNodes.length; i++) {
        const p = this.projectedNodes[i];
        if (!p) continue;
        const d = Math.hypot(px - p.sx, py - p.sy);
        if (d < bestNodeDist) {
          bestNodeDist = d;
          bestNode = i;
        }
      }
    }
    if (bestNode !== -1) {
      this.selection = { type: "node", index: bestNode };
      this.onSelect({ type: "node", index: bestNode, item: this.model.nodes[bestNode] });
      this.requestRender();
      return;
    }

    // Check members
    let bestMember = -1;
    let bestMemDist = 18;
    for (let i = 0; i < this.model.members.length; i++) {
      const m = this.model.members[i];
      const p1 = this.projectedNodes[m.startIdx];
      const p2 = this.projectedNodes[m.endIdx];
      if (!p1 || !p2) continue;
      const d = pointToSegmentDist2D(px, py, p1.sx, p1.sy, p2.sx, p2.sy);
      if (d < bestMemDist) {
        bestMemDist = d;
        bestMember = i;
      }
    }

    if (bestMember !== -1) {
      this.selection = { type: "member", index: bestMember };
      this.onSelect({ type: "member", index: bestMember, item: this.model.members[bestMember] });
    } else {
      this.selection = null;
      this.onSelect(null);
    }
    this.requestRender();
  }

  clearSelection() {
    this.selection = null;
    this.requestRender();
  }

  requestRender() {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    if (!w || !h) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!this.model) {
      ctx.restore();
      return;
    }

    const cam = this._cameraBasis();
    const focal = Math.min(w, h) * 1.15;

    // 1. Ground Grid at minZ
    if (this.showGrid && this.bounds) {
      this._drawGrid(ctx, cam, focal);
    }

    // 2. Project all nodes
    const proj = new Array(this.model.nodes.length);
    for (let i = 0; i < this.model.nodes.length; i++) {
      const n = this.model.nodes[i];
      proj[i] = this._projectPoint(n.x, n.y, n.z, cam, focal);
    }
    this.projectedNodes = proj;

    // 3. Draw shaded faces (if any, e.g., IFC / OBJ / 3DFACE)
    if (this.model.faces && this.model.faces.length > 0) {
      const faceList = [];
      for (let i = 0; i < this.model.faces.length; i++) {
        const f = this.model.faces[i];
        const pts = [];
        let depthSum = 0;
        let ok = true;
        for (const idx of f.indices) {
          const p = proj[idx];
          if (!p) {
            ok = false;
            break;
          }
          pts.push(p);
          depthSum += p.depth;
        }
        if (ok && pts.length >= 3) {
          faceList.push({ pts, depth: depthSum / pts.length, group: f.group });
        }
      }
      faceList.sort((a, b) => b.depth - a.depth);
      for (const f of faceList) {
        ctx.beginPath();
        ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
        for (let k = 1; k < f.pts.length; k++) ctx.lineTo(f.pts[k].sx, f.pts[k].sy);
        ctx.closePath();
        const baseColor =
          this.colorMode === "group" ? hashColor(f.group, this.colorMap) : "#38bdf8";
        ctx.fillStyle = baseColor + "33";
        ctx.fill();
      }
    }

    // 4. Depth-sort and draw members
    const drawMembers = [];
    for (let i = 0; i < this.model.members.length; i++) {
      const m = this.model.members[i];
      const p1 = proj[m.startIdx];
      const p2 = proj[m.endIdx];
      if (!p1 || !p2) continue;
      drawMembers.push({
        index: i,
        m,
        p1,
        p2,
        depth: (p1.depth + p2.depth) * 0.5,
      });
    }
    drawMembers.sort((a, b) => b.depth - a.depth);

    ctx.lineCap = "round";
    for (const dm of drawMembers) {
      const isSelected =
        this.selection?.type === "member" && this.selection.index === dm.index;
      const color = isSelected
        ? "#ffffff"
        : this.colorMode === "group"
        ? hashColor(dm.m.section || dm.m.group, this.colorMap)
        : "#38bdf8";

      ctx.beginPath();
      ctx.moveTo(dm.p1.sx, dm.p1.sy);
      ctx.lineTo(dm.p2.sx, dm.p2.sy);
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? 4.5 : 2.3;
      ctx.stroke();

      if (this.showLabels && drawMembers.length <= 160) {
        const mx = (dm.p1.sx + dm.p2.sx) * 0.5;
        const my = (dm.p1.sy + dm.p2.sy) * 0.5;
        ctx.font = "600 10px ui-monospace, monospace";
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.fillText(`B${dm.m.id}`, mx + 4, my - 4);
      }
    }

    // 5. Draw Supports
    if (this.showSupports && this.model.supports) {
      for (const sup of this.model.supports) {
        const p = proj[sup.nodeIdx];
        if (!p) continue;
        this._drawSupportSymbol(ctx, p.sx, p.sy, sup.type);
      }
    }

    // 6. Draw Nodes & IDs
    if (this.showNodes && this.model.nodes.length <= 4000) {
      for (let i = 0; i < proj.length; i++) {
        const p = proj[i];
        if (!p) continue;
        const isSel = this.selection?.type === "node" && this.selection.index === i;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, isSel ? 6 : 3.1, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? "#ffffff" : "#f8fafc";
        ctx.fill();
        if (isSel) {
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        if (this.showLabels && proj.length <= 200) {
          ctx.font = "600 10px ui-monospace, monospace";
          ctx.fillStyle = "#93c5fd";
          ctx.fillText(String(this.model.nodes[i].id), p.sx + 6, p.sy - 5);
        }
      }
    }

    // 7. Orientation Triad (bottom-left above controls)
    this._drawAxisTriad(ctx, cam, 38, h - 102);

    ctx.restore();
  }

  _drawGrid(ctx, cam, focal) {
    const b = this.bounds;
    const rawSpan = Math.max(b.maxX - b.minX, b.maxY - b.minY, 4);
    const stepExp = Math.pow(10, Math.floor(Math.log10(rawSpan / 6)));
    const step = Math.max(0.5, stepExp);
    const halfCount = 6;
    const cx = Math.round(b.cx / step) * step;
    const cy = Math.round(b.cy / step) * step;
    const z = b.minZ;

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    for (let k = -halfCount; k <= halfCount; k++) {
      const gx = cx + k * step;
      const a = this._projectPoint(gx, cy - halfCount * step, z, cam, focal);
      const c = this._projectPoint(gx, cy + halfCount * step, z, cam, focal);
      if (a && c) {
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(c.sx, c.sy);
        ctx.stroke();
      }
      const gy = cy + k * step;
      const d = this._projectPoint(cx - halfCount * step, gy, z, cam, focal);
      const e = this._projectPoint(cx + halfCount * step, gy, z, cam, focal);
      if (d && e) {
        ctx.beginPath();
        ctx.moveTo(d.sx, d.sy);
        ctx.lineTo(e.sx, e.sy);
        ctx.stroke();
      }
    }
  }

  _drawSupportSymbol(ctx, sx, sy, type) {
    ctx.save();
    ctx.strokeStyle = "#34d399";
    ctx.fillStyle = "rgba(52, 211, 153, 0.22)";
    ctx.lineWidth = 1.8;

    if (type.includes("FIX") || type.includes("ENC")) {
      ctx.fillRect(sx - 8, sy + 2, 16, 7);
      ctx.strokeRect(sx - 8, sy + 2, 16, 7);
    } else {
      ctx.beginPath();
      ctx.moveTo(sx, sy + 2);
      ctx.lineTo(sx - 8, sy + 14);
      ctx.lineTo(sx + 8, sy + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (type.includes("ROL")) {
        ctx.beginPath();
        ctx.moveTo(sx - 9, sy + 17);
        ctx.lineTo(sx + 9, sy + 17);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawAxisTriad(ctx, cam, ox, oy) {
    const len = 24;
    const axes = [
      { label: "X", v: [1, 0, 0], color: "#f87171" },
      { label: "Y", v: [0, 1, 0], color: "#4ade80" },
      { label: "Z", v: [0, 0, 1], color: "#38bdf8" },
    ];
    ctx.font = "700 11px sans-serif";
    for (const ax of axes) {
      const dx = ax.v[0] * cam.right.x + ax.v[1] * cam.right.y + ax.v[2] * cam.right.z;
      const dy = -(ax.v[0] * cam.up.x + ax.v[1] * cam.up.y + ax.v[2] * cam.up.z);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + dx * len, oy + dy * len);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = ax.color;
      ctx.fillText(ax.label, ox + dx * (len + 7) - 3, oy + dy * (len + 7) + 4);
    }
  }
}
