/**
 * Pure JS parser for ASCII DXF exports (LINE, 3DFACE, LWPOLYLINE, POLYLINE/VERTEX, CIRCLE, ARC, POINT).
 */

export function parseDxfText(text, fileName = "model.dxf") {
  // Check for binary DXF before line-count validation
  if (text.startsWith("AutoCAD Binary DXF")) {
    throw new Error("Binary DXF is not supported yet. Please export as ASCII DXF from Robot 2024.");
  }
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length < 4) {
    throw new Error("DXF file is empty or invalid.");
  }

  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    const val = lines[i + 1].trim();
    if (!Number.isNaN(code)) {
      pairs.push([code, val]);
    }
  }

  const nodes = [];
  const vertexMap = new Map();
  const members = [];
  const faces = [];
  const layers = new Set();

  const addVertex = (x, y, z) => {
    const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;
    const idx = nodes.length;
    nodes.push({ id: idx + 1, x, y, z, support: null });
    vertexMap.set(key, idx);
    return idx;
  };

  const addMember = (a, b, layer) => {
    if (a === b) return;
    members.push({
      id: members.length + 1,
      startIdx: a,
      endIdx: b,
      section: layer || "0",
      material: "DXF",
      group: layer || "0",
    });
  };

  let inEntities = false;
  let i = 0;

  while (i < pairs.length) {
    const [code, val] = pairs[i];

    if (code === 2 && val === "ENTITIES") {
      inEntities = true;
      i++;
      continue;
    }
    if (inEntities && code === 0 && val === "ENDSEC") {
      break;
    }
    if (!inEntities) {
      i++;
      continue;
    }

    if (code === 0) {
      const entityType = val.toUpperCase();
      i++;

      if (entityType === "LINE") {
        let layer = "0";
        let x1 = 0, y1 = 0, z1 = 0, x2 = 0, y2 = 0, z2 = 0;
        while (i < pairs.length && pairs[i][0] !== 0) {
          const [c, v] = pairs[i++];
          if (c === 8) layer = v;
          else if (c === 10) x1 = Number(v);
          else if (c === 20) y1 = Number(v);
          else if (c === 30) z1 = Number(v);
          else if (c === 11) x2 = Number(v);
          else if (c === 21) y2 = Number(v);
          else if (c === 31) z2 = Number(v);
        }
        layers.add(layer);
        addMember(addVertex(x1, y1, z1), addVertex(x2, y2, z2), layer);
        continue;
      }

      if (entityType === "3DFACE") {
        let layer = "0";
        const xs = [0, 0, 0, 0];
        const ys = [0, 0, 0, 0];
        const zs = [0, 0, 0, 0];
        while (i < pairs.length && pairs[i][0] !== 0) {
          const [c, v] = pairs[i++];
          if (c === 8) layer = v;
          else if (c >= 10 && c <= 13) xs[c - 10] = Number(v);
          else if (c >= 20 && c <= 23) ys[c - 20] = Number(v);
          else if (c >= 30 && c <= 33) zs[c - 30] = Number(v);
        }
        layers.add(layer);
        const idx0 = addVertex(xs[0], ys[0], zs[0]);
        const idx1 = addVertex(xs[1], ys[1], zs[1]);
        const idx2 = addVertex(xs[2], ys[2], zs[2]);
        const idx3 = addVertex(xs[3], ys[3], zs[3]);
        const poly = idx2 === idx3 ? [idx0, idx1, idx2] : [idx0, idx1, idx2, idx3];
        faces.push({ indices: poly, group: layer });
        for (let k = 0; k < poly.length; k++) {
          addMember(poly[k], poly[(k + 1) % poly.length], layer);
        }
        continue;
      }

      if (entityType === "LWPOLYLINE") {
        let layer = "0";
        let closed = false;
        let elev = 0;
        const pts = [];
        let curX = null;
        while (i < pairs.length && pairs[i][0] !== 0) {
          const [c, v] = pairs[i++];
          if (c === 8) layer = v;
          else if (c === 70) closed = (Number(v) & 1) === 1;
          else if (c === 38) elev = Number(v);
          else if (c === 10) curX = Number(v);
          else if (c === 20 && curX !== null) {
            pts.push([curX, Number(v), elev]);
            curX = null;
          }
        }
        layers.add(layer);
        const vIdxs = pts.map(([x, y, z]) => addVertex(x, y, z));
        for (let k = 0; k + 1 < vIdxs.length; k++) {
          addMember(vIdxs[k], vIdxs[k + 1], layer);
        }
        if (closed && vIdxs.length > 2) {
          addMember(vIdxs[vIdxs.length - 1], vIdxs[0], layer);
        }
        continue;
      }

      if (entityType === "POLYLINE") {
        let layer = "0";
        let closed = false;
        while (i < pairs.length && pairs[i][0] !== 0) {
          const [c, v] = pairs[i++];
          if (c === 8) layer = v;
          else if (c === 70) closed = (Number(v) & 1) === 1;
        }
        layers.add(layer);
        const vIdxs = [];
        while (i < pairs.length) {
          if (pairs[i][0] === 0 && pairs[i][1].toUpperCase() === "VERTEX") {
            i++;
            let vx = 0, vy = 0, vz = 0;
            while (i < pairs.length && pairs[i][0] !== 0) {
              const [c, v] = pairs[i++];
              if (c === 10) vx = Number(v);
              else if (c === 20) vy = Number(v);
              else if (c === 30) vz = Number(v);
            }
            vIdxs.push(addVertex(vx, vy, vz));
          } else if (pairs[i][0] === 0 && pairs[i][1].toUpperCase() === "SEQEND") {
            i++;
            break;
          } else {
            i++;
          }
        }
        for (let k = 0; k + 1 < vIdxs.length; k++) {
          addMember(vIdxs[k], vIdxs[k + 1], layer);
        }
        if (closed && vIdxs.length > 2) {
          addMember(vIdxs[vIdxs.length - 1], vIdxs[0], layer);
        }
        continue;
      }

      if (entityType === "CIRCLE" || entityType === "ARC") {
        let layer = "0";
        let cx = 0, cy = 0, cz = 0, r = 1;
        let a0 = 0, a1 = 360;
        while (i < pairs.length && pairs[i][0] !== 0) {
          const [c, v] = pairs[i++];
          if (c === 8) layer = v;
          else if (c === 10) cx = Number(v);
          else if (c === 20) cy = Number(v);
          else if (c === 30) cz = Number(v);
          else if (c === 40) r = Number(v);
          else if (c === 50) a0 = Number(v);
          else if (c === 51) a1 = Number(v);
        }
        layers.add(layer);
        if (entityType === "ARC" && a1 < a0) a1 += 360;
        const steps = entityType === "CIRCLE" ? 24 : Math.max(6, Math.ceil(((a1 - a0) / 360) * 24));
        const idxs = [];
        for (let s = 0; s <= steps; s++) {
          if (entityType === "CIRCLE" && s === steps) break;
          const rad = ((a0 + ((a1 - a0) * s) / steps) * Math.PI) / 180;
          idxs.push(addVertex(cx + r * Math.cos(rad), cy + r * Math.sin(rad), cz));
        }
        for (let k = 0; k + 1 < idxs.length; k++) {
          addMember(idxs[k], idxs[k + 1], layer);
        }
        if (entityType === "CIRCLE" && idxs.length > 2) {
          addMember(idxs[idxs.length - 1], idxs[0], layer);
        }
        continue;
      }

      if (entityType === "POINT") {
        let layer = "0";
        let x = 0, y = 0, z = 0;
        while (i < pairs.length && pairs[i][0] !== 0) {
          const [c, v] = pairs[i++];
          if (c === 8) layer = v;
          else if (c === 10) x = Number(v);
          else if (c === 20) y = Number(v);
          else if (c === 30) z = Number(v);
        }
        layers.add(layer);
        addVertex(x, y, z);
        continue;
      }

      // Skip unknown entity attributes
      while (i < pairs.length && pairs[i][0] !== 0) i++;
    } else {
      i++;
    }
  }

  if (nodes.length === 0) {
    throw new Error("No 2D/3D entities (LINE, 3DFACE, POLYLINE, etc.) found in this DXF file.");
  }

  return {
    kind: "3d",
    format: "DXF",
    fileName,
    units: "DXF units",
    nodes,
    members,
    faces,
    supports: [],
    metadata: {
      Format: "ASCII AutoCAD DXF",
      Vertices: String(nodes.length),
      "Edges / Lines": String(members.length),
      Faces: String(faces.length),
      Layers: Array.from(layers).join(", ") || "0",
    },
  };
}
