/**
 * Lightweight client-side STEP (ISO-10303-21) parser for IFC2x3 / IFC4 structural exports
 * from Autodesk Robot Structural Analysis.
 */

function splitTopLevelArgs(argStr) {
  const args = [];
  let depth = 0;
  let inQuotes = false;
  let cur = "";

  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (ch === "'") {
      inQuotes = !inQuotes;
      cur += ch;
    } else if (!inQuotes) {
      if (ch === "(") {
        depth++;
        cur += ch;
      } else if (ch === ")") {
        depth--;
        cur += ch;
      } else if (ch === "," && depth === 0) {
        args.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function parseTupleRefsOrNums(token) {
  if (!token || token === "$") return [];
  const inner = token.trim().replace(/^\(/, "").replace(/\)$/, "");
  if (!inner) return [];
  return splitTopLevelArgs(inner).map((t) => t.replace(/^'|'$/g, "").trim());
}

function mat4Identity() {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

function mat4Mul(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        a[r * 4 + 0] * b[0 * 4 + c] +
        a[r * 4 + 1] * b[1 * 4 + c] +
        a[r * 4 + 2] * b[2 * 4 + c] +
        a[r * 4 + 3] * b[3 * 4 + c];
    }
  }
  return out;
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ];
}

export function parseIfcText(text, fileName = "model.ifc") {
  if (!text.includes("ISO-10303-21") && !/#\d+\s*=/.test(text)) {
    throw new Error("This file does not appear to be a valid IFC STEP text file.");
  }

  // Normalize statements
  const entities = new Map();
  const stmtRegex = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*?)\)\s*;/gi;
  let match;
  while ((match = stmtRegex.exec(text)) !== null) {
    const id = `#${match[1]}`;
    const type = match[2].toUpperCase();
    const args = splitTopLevelArgs(match[3]);
    entities.set(id, { id, type, args });
  }

  if (entities.size === 0) {
    throw new Error("No IFC entities could be parsed from this file.");
  }

  const getPt = (ref) => {
    const ent = entities.get(ref);
    if (!ent || ent.type !== "IFCCARTESIANPOINT") return [0, 0, 0];
    const coords = parseTupleRefsOrNums(ent.args[0]).map(Number);
    return [coords[0] || 0, coords[1] || 0, coords[2] || 0];
  };

  const getDir = (ref, fallback) => {
    const ent = entities.get(ref);
    if (!ent || ent.type !== "IFCDIRECTION") return fallback;
    const coords = parseTupleRefsOrNums(ent.args[0]).map(Number);
    return normalize3([coords[0] ?? fallback[0], coords[1] ?? fallback[1], coords[2] ?? fallback[2]]);
  };

  const getAxis2Placement3D = (ref) => {
    const ent = entities.get(ref);
    if (!ent || ent.type !== "IFCAXIS2PLACEMENT3D") return mat4Identity();
    const loc = ent.args[0]?.startsWith("#") ? getPt(ent.args[0]) : [0, 0, 0];
    const zAxis = ent.args[1]?.startsWith("#") ? getDir(ent.args[1], [0, 0, 1]) : [0, 0, 1];
    const refDir = ent.args[2]?.startsWith("#") ? getDir(ent.args[2], [1, 0, 0]) : [1, 0, 0];
    // Orthonormalize
    const dot = refDir[0] * zAxis[0] + refDir[1] * zAxis[1] + refDir[2] * zAxis[2];
    let xAxis = normalize3([
      refDir[0] - dot * zAxis[0],
      refDir[1] - dot * zAxis[1],
      refDir[2] - dot * zAxis[2],
    ]);
    if (Math.hypot(xAxis[0], xAxis[1], xAxis[2]) < 1e-6) {
      xAxis = Math.abs(zAxis[2]) < 0.9 ? normalize3(cross3([0, 0, 1], zAxis)) : normalize3(cross3([1, 0, 0], zAxis));
    }
    const yAxis = normalize3(cross3(zAxis, xAxis));
    return [
      xAxis[0], yAxis[0], zAxis[0], loc[0],
      xAxis[1], yAxis[1], zAxis[1], loc[1],
      xAxis[2], yAxis[2], zAxis[2], loc[2],
      0, 0, 0, 1,
    ];
  };

  const placementCache = new Map();
  const getLocalPlacement = (ref, depth = 0) => {
    if (!ref || !ref.startsWith("#") || depth > 25) return mat4Identity();
    if (placementCache.has(ref)) return placementCache.get(ref);
    const ent = entities.get(ref);
    if (!ent || ent.type !== "IFCLOCALPLACEMENT") return mat4Identity();
    const parentMat = ent.args[0]?.startsWith("#") ? getLocalPlacement(ent.args[0], depth + 1) : mat4Identity();
    const relMat = ent.args[1]?.startsWith("#") ? getAxis2Placement3D(ent.args[1]) : mat4Identity();
    const res = mat4Mul(parentMat, relMat);
    placementCache.set(ref, res);
    return res;
  };

  const nodes = [];
  const vertexMap = new Map();
  const members = [];
  const faces = [];

  const addVertex = (pt) => {
    const key = `${pt[0].toFixed(4)},${pt[1].toFixed(4)},${pt[2].toFixed(4)}`;
    const found = vertexMap.get(key);
    if (found !== undefined) return found;
    const idx = nodes.length;
    nodes.push({ id: idx + 1, x: pt[0], y: pt[1], z: pt[2], support: null });
    vertexMap.set(key, idx);
    return idx;
  };

  const addMember = (a, b, group, section = "") => {
    if (a === b) return;
    members.push({
      id: members.length + 1,
      startIdx: a,
      endIdx: b,
      section: section || group,
      material: "IFC",
      group,
    });
  };

  const extractProfile2D = (profRef) => {
    const prof = entities.get(profRef);
    if (!prof) return null;
    if (prof.type === "IFCRECTANGLEPROFILEDEF") {
      const w = Number(prof.args[3]) || 0.2;
      const h = Number(prof.args[4]) || 0.2;
      const hw = w / 2, hh = h / 2;
      return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    }
    if (prof.type === "IFCISSHAPEPROFILEDEF") {
      const w = Number(prof.args[3]) || 0.2;
      const h = Number(prof.args[4]) || 0.3;
      const hw = w / 2, hh = h / 2;
      return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    }
    if (prof.type === "IFCCIRCLEPROFILEDEF") {
      const r = Number(prof.args[3]) || 0.15;
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI * 2) / 8;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return pts;
    }
    if (prof.type === "IFCARBITRARYCLOSEDPROFILEDEF" && prof.args[2]?.startsWith("#")) {
      const curve = entities.get(prof.args[2]);
      if (curve && curve.type === "IFCPOLYLINE") {
        const ptRefs = parseTupleRefsOrNums(curve.args[0]);
        return ptRefs.map((r) => {
          const p = getPt(r);
          return [p[0], p[1]];
        });
      }
    }
    return null;
  };

  const processGeometryItem = (itemRef, worldMat, group, label) => {
    const item = entities.get(itemRef);
    if (!item) return;

    if (item.type === "IFCPOLYLINE") {
      const ptRefs = parseTupleRefsOrNums(item.args[0]);
      const idxs = ptRefs.map((r) => addVertex(transformPoint(worldMat, getPt(r))));
      for (let k = 0; k + 1 < idxs.length; k++) {
        addMember(idxs[k], idxs[k + 1], group, label);
      }
      return;
    }

    if (item.type === "IFCEXTRUDEDAREASOLID") {
      const prof2d = item.args[0]?.startsWith("#") ? extractProfile2D(item.args[0]) : null;
      const posMat = item.args[1]?.startsWith("#") ? getAxis2Placement3D(item.args[1]) : mat4Identity();
      const dir = item.args[2]?.startsWith("#") ? getDir(item.args[2], [0, 0, 1]) : [0, 0, 1];
      const depth = Number(item.args[3]) || 1;
      const solidMat = mat4Mul(worldMat, posMat);

      if (prof2d && prof2d.length >= 3) {
        const bot = prof2d.map(([x, y]) => addVertex(transformPoint(solidMat, [x, y, 0])));
        const top = prof2d.map(([x, y]) =>
          addVertex(transformPoint(solidMat, [x + dir[0] * depth, y + dir[1] * depth, dir[2] * depth]))
        );
        for (let k = 0; k < bot.length; k++) {
          const next = (k + 1) % bot.length;
          addMember(bot[k], bot[next], group, label);
          addMember(top[k], top[next], group, label);
          addMember(bot[k], top[k], group, label);
          faces.push({ indices: [bot[k], bot[next], top[next], top[k]], group });
        }
        faces.push({ indices: bot, group });
        faces.push({ indices: top, group });
      }
      return;
    }

    if (item.type === "IFCTRIANGULATEDFACESET") {
      const ptListEnt = entities.get(item.args[0]);
      if (ptListEnt) {
        const tuples = item.args[0] ? splitTopLevelArgs(ptListEnt.args[0].slice(1, -1)) : [];
        const localNodes = tuples.map((t) => {
          const c = parseTupleRefsOrNums(t).map(Number);
          return addVertex(transformPoint(worldMat, [c[0] || 0, c[1] || 0, c[2] || 0]));
        });
        const idxTuples = item.args[3] ? splitTopLevelArgs(item.args[3].slice(1, -1)) : [];
        for (const it of idxTuples) {
          const tri = parseTupleRefsOrNums(it).map((n) => localNodes[Number(n) - 1]).filter((x) => x !== undefined);
          if (tri.length === 3) {
            faces.push({ indices: tri, group });
            addMember(tri[0], tri[1], group, label);
            addMember(tri[1], tri[2], group, label);
            addMember(tri[2], tri[0], group, label);
          }
        }
      }
      return;
    }

    if (item.type === "IFCMAPPEDITEM") {
      const repMap = entities.get(item.args[0]);
      if (repMap && repMap.type === "IFCREPRESENTATIONMAP") {
        const originMat = repMap.args[0]?.startsWith("#") ? getAxis2Placement3D(repMap.args[0]) : mat4Identity();
        const shapeRep = entities.get(repMap.args[1]);
        if (shapeRep && shapeRep.args[3]) {
          const mappedMat = mat4Mul(worldMat, originMat);
          for (const subRef of parseTupleRefsOrNums(shapeRep.args[3])) {
            processGeometryItem(subRef, mappedMat, group, label);
          }
        }
      }
    }
  };

  const ELEMENT_TYPES = new Set([
    "IFCBEAM",
    "IFCCOLUMN",
    "IFCMEMBER",
    "IFCSLAB",
    "IFCWALL",
    "IFCWALLSTANDARDCASE",
    "IFCFOOTING",
    "IFCPLATE",
    "IFCSTRUCTURALCURVEMEMBER",
    "IFCSTRUCTURALSURFACEMEMBER",
  ]);

  const elementCounts = {};
  for (const ent of entities.values()) {
    if (!ELEMENT_TYPES.has(ent.type)) continue;
    elementCounts[ent.type] = (elementCounts[ent.type] || 0) + 1;

    const label = (ent.args[2] || ent.type).replace(/^'|'$/g, "");
    // Placement is typically args[5], representation is args[6] (or args[5] on structural members)
    const placementRef = ent.args.find((a) => a.startsWith("#") && entities.get(a)?.type === "IFCLOCALPLACEMENT");
    const prodShapeRef = ent.args.find((a) => a.startsWith("#") && entities.get(a)?.type === "IFCPRODUCTDEFINITIONSHAPE");
    const worldMat = getLocalPlacement(placementRef);

    if (prodShapeRef) {
      const prodShape = entities.get(prodShapeRef);
      const repRefs = parseTupleRefsOrNums(prodShape.args[2]);
      for (const repRef of repRefs) {
        const rep = entities.get(repRef);
        if (!rep) continue;
        const itemRefs = parseTupleRefsOrNums(rep.args[3]);
        for (const itemRef of itemRefs) {
          processGeometryItem(itemRef, worldMat, ent.type.replace(/^IFC/, ""), label);
        }
      }
    }
  }

  // Fallback: if no element geometry was extracted, render standalone polylines/extrusions
  if (nodes.length === 0) {
    for (const ent of entities.values()) {
      if (ent.type === "IFCPOLYLINE" || ent.type === "IFCEXTRUDEDAREASOLID") {
        processGeometryItem(ent.id, mat4Identity(), ent.type.replace(/^IFC/, ""), ent.id);
      }
    }
  }

  if (nodes.length === 0) {
    throw new Error("Parsed IFC file, but no supported 3D geometry items were found.");
  }

  return {
    kind: "3d",
    format: "IFC",
    fileName,
    units: "IFC project units",
    nodes,
    members,
    faces,
    supports: [],
    metadata: {
      Format: "IFC STEP (BIM / Analytical)",
      "Total IFC Entities": String(entities.size),
      "3D Vertices": String(nodes.length),
      "Edges / Members": String(members.length),
      Faces: String(faces.length),
      Elements: Object.entries(elementCounts)
        .map(([k, v]) => `${k.replace(/^IFC/, "")}: ${v}`)
        .join(", ") || "—",
    },
  };
}
