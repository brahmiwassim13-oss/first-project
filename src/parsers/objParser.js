/**
 * Wavefront .OBJ parser for 3D structural meshes and wireframes.
 */

export function parseObjText(text, fileName = "model.obj") {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const nodes = [];
  const members = [];
  const faces = [];
  const edgeSet = new Set();
  const groups = new Set();

  let currentGroup = "Default";

  const addEdge = (a, b, group) => {
    if (a === b || a < 0 || b < 0 || a >= nodes.length || b >= nodes.length) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    members.push({
      id: members.length + 1,
      startIdx: a,
      endIdx: b,
      section: group,
      material: "OBJ",
      group,
    });
  };

  const resolveIndex = (token) => {
    const raw = Number(token.split("/")[0]);
    if (!Number.isFinite(raw) || raw === 0) return -1;
    return raw > 0 ? raw - 1 : nodes.length + raw;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === "v" && parts.length >= 4) {
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        nodes.push({ id: nodes.length + 1, x, y, z, support: null });
      }
    } else if ((cmd === "g" || cmd === "o" || cmd === "usemtl") && parts.length >= 2) {
      currentGroup = parts.slice(1).join(" ");
      groups.add(currentGroup);
    } else if (cmd === "l" && parts.length >= 3) {
      const idxs = parts.slice(1).map(resolveIndex).filter((idx) => idx >= 0);
      for (let k = 0; k + 1 < idxs.length; k++) {
        addEdge(idxs[k], idxs[k + 1], currentGroup);
      }
    } else if (cmd === "f" && parts.length >= 4) {
      const idxs = parts.slice(1).map(resolveIndex).filter((idx) => idx >= 0);
      if (idxs.length >= 3) {
        faces.push({ indices: idxs, group: currentGroup });
        for (let k = 0; k < idxs.length; k++) {
          addEdge(idxs[k], idxs[(k + 1) % idxs.length], currentGroup);
        }
      }
    }
  }

  if (nodes.length === 0) {
    throw new Error("No vertices found in this .obj file.");
  }

  return {
    kind: "3d",
    format: "OBJ",
    fileName,
    units: "OBJ units",
    nodes,
    members,
    faces,
    supports: [],
    metadata: {
      Format: "Wavefront OBJ",
      Vertices: String(nodes.length),
      Edges: String(members.length),
      Faces: String(faces.length),
      Groups: Array.from(groups).join(", ") || "Default",
    },
  };
}
