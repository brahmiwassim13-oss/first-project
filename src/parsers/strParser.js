/**
 * Parser for Autodesk Robot Structural Analysis (.str) text structure files.
 */

function stripComment(line) {
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === "'" || ch === ";")) {
      return line.slice(0, i);
    }
  }
  return line;
}

function tokenizeLine(line) {
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    while (i < line.length && (line[i] === " " || line[i] === "\t" || line[i] === "=")) i++;
    if (i >= line.length) break;
    if (line[i] === '"') {
      i++;
      let val = "";
      while (i < line.length && line[i] !== '"') {
        val += line[i++];
      }
      if (line[i] === '"') i++;
      tokens.push(val);
    } else {
      let val = "";
      while (i < line.length && line[i] !== " " && line[i] !== "\t" && line[i] !== "=") {
        val += line[i++];
      }
      tokens.push(val);
    }
  }
  return tokens;
}

function expandIdList(tokens) {
  const ids = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    const upper = tok.toUpperCase();
    if (upper === "TO" && ids.length > 0 && i + 1 < tokens.length) {
      const start = Number(ids[ids.length - 1]);
      const end = Number(tokens[i + 1]);
      let step = 1;
      let advance = 2;
      if (i + 3 < tokens.length && tokens[i + 2].toUpperCase() === "BY") {
        step = Math.max(1, Math.abs(Number(tokens[i + 3]) || 1));
        advance = 4;
      }
      if (Number.isFinite(start) && Number.isFinite(end)) {
        const dir = end >= start ? 1 : -1;
        for (let v = start + dir * step; dir > 0 ? v <= end : v >= end; v += dir * step) {
          ids.push(String(v));
        }
      }
      i += advance;
    } else if (/^\d+$/.test(tok)) {
      ids.push(tok);
      i++;
    } else {
      i++;
    }
  }
  return ids;
}

export function parseStrText(text, fileName = "model.str") {
  const rawLines = text.replace(/\r\n?/g, "\n").split("\n");
  const logicalLines = [];
  let pending = "";

  for (const raw of rawLines) {
    const cleaned = stripComment(raw).trim();
    if (!cleaned) {
      if (pending) {
        logicalLines.push(pending.trim());
        pending = "";
      }
      continue;
    }
    if (cleaned.endsWith("_")) {
      pending += " " + cleaned.slice(0, -1).trim();
    } else {
      const combined = (pending + " " + cleaned).trim();
      pending = "";
      // Split on ':' outside quotes
      let cur = "";
      let inQ = false;
      for (let i = 0; i < combined.length; i++) {
        const ch = combined[i];
        if (ch === '"') inQ = !inQ;
        if (!inQ && ch === ":") {
          if (cur.trim()) logicalLines.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) logicalLines.push(cur.trim());
    }
  }
  if (pending.trim()) logicalLines.push(pending.trim());

  let sectionBlock = null;
  let units = "m, kN";
  const nodes = [];
  const nodeIdToIndex = new Map();
  const rawBars = [];
  const sectionDefs = new Map();
  const materialDefs = new Map();
  const supports = [];
  const loadCases = [];

  for (const line of logicalLines) {
    const tokens = tokenizeLine(line);
    if (tokens.length === 0) continue;

    const head = tokens[0].toUpperCase();

    if (/^UNIT/.test(head)) {
      sectionBlock = "UNITS";
      if (tokens.length > 1) units = tokens.slice(1).join(" ");
      continue;
    }
    if (/^NOD/.test(head)) {
      sectionBlock = "NODES";
      continue;
    }
    if (/^(BAR|ELE|MEM)/.test(head)) {
      sectionBlock = "BARS";
      continue;
    }
    if (/^(SEC|PRO)/.test(head)) {
      sectionBlock = "SECTIONS";
      continue;
    }
    if (/^MAT/.test(head)) {
      sectionBlock = "MATERIALS";
      continue;
    }
    if (/^SUP/.test(head)) {
      sectionBlock = "SUPPORTS";
      continue;
    }
    if (/^LOADC|^LOAD/.test(head)) {
      sectionBlock = "LOADS";
      if (tokens.length > 1) loadCases.push(tokens.slice(1).join(" "));
      continue;
    }
    if (head === "END") {
      sectionBlock = null;
      continue;
    }
    if (/^ROBMODEL/.test(head)) {
      continue;
    }

    if (sectionBlock === "UNITS") {
      units = tokens.join(" ");
    } else if (sectionBlock === "NODES") {
      if (tokens.length >= 4) {
        const id = tokens[0];
        const x = Number(tokens[1]);
        const y = Number(tokens[2]);
        const z = Number(tokens[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          const idx = nodes.length;
          nodes.push({ id, x, y, z, support: null });
          nodeIdToIndex.set(String(id), idx);
        }
      }
    } else if (sectionBlock === "SECTIONS") {
      if (tokens.length >= 2) {
        sectionDefs.set(String(tokens[0]), tokens.slice(1).join(" "));
      }
    } else if (sectionBlock === "MATERIALS") {
      if (tokens.length >= 2) {
        const nameIdx = tokens.findIndex((t) => t.toUpperCase() === "NAME");
        const matName =
          nameIdx !== -1 && tokens[nameIdx + 1]
            ? tokens[nameIdx + 1]
            : tokens.slice(1).join(" ");
        materialDefs.set(String(tokens[0]), matName);
      }
    } else if (sectionBlock === "BARS") {
      if (tokens.length >= 3) {
        const id = tokens[0];
        const n1 = String(tokens[1]);
        const n2 = String(tokens[2]);
        let sectionName = "";
        let materialName = "";

        const rest = tokens.slice(3);
        for (let i = 0; i < rest.length; i++) {
          const u = rest[i].toUpperCase();
          if ((u === "SECT" || u === "SECTION" || u === "PRO" || u === "PROP") && rest[i + 1]) {
            const ref = rest[++i];
            sectionName = sectionDefs.get(ref) || ref;
          } else if ((u === "MAT" || u === "MATERIAL") && rest[i + 1]) {
            const ref = rest[++i];
            materialName = materialDefs.get(ref) || ref;
          } else if (!sectionName) {
            sectionName = sectionDefs.get(rest[i]) || rest[i];
          }
        }
        rawBars.push({
          id,
          n1,
          n2,
          section: sectionName || "Default",
          material: materialName || "Default",
        });
      }
    } else if (sectionBlock === "SUPPORTS") {
      const supportKeywords = ["FIXED", "PINNED", "ROLLER", "ENCASTRE", "HINGE"];
      const kwIdx = tokens.findIndex((t) => supportKeywords.includes(t.toUpperCase()));
      if (kwIdx !== -1) {
        const supType = tokens[kwIdx].toUpperCase();
        const idTokens = tokens.filter((_, idx) => idx !== kwIdx);
        for (const nid of expandIdList(idTokens)) {
          const nodeIdx = nodeIdToIndex.get(nid);
          if (nodeIdx !== undefined) {
            nodes[nodeIdx].support = supType;
            supports.push({ nodeIdx, type: supType });
          }
        }
      } else if (tokens.length >= 2 && /^\d+$/.test(tokens[0])) {
        const nodeIdx = nodeIdToIndex.get(String(tokens[0]));
        const supType = tokens.slice(1).join(" ").toUpperCase();
        if (nodeIdx !== undefined) {
          nodes[nodeIdx].support = supType;
          supports.push({ nodeIdx, type: supType });
        }
      }
    } else if (sectionBlock === "LOADS") {
      if (/^\d+$/.test(tokens[0]) && tokens[1]) {
        loadCases.push(`${tokens[0]}: ${tokens.slice(1).join(" ")}`);
      }
    }
  }

  const members = [];
  for (const bar of rawBars) {
    const startIdx = nodeIdToIndex.get(bar.n1);
    const endIdx = nodeIdToIndex.get(bar.n2);
    if (startIdx !== undefined && endIdx !== undefined) {
      members.push({
        id: bar.id,
        startIdx,
        endIdx,
        section: bar.section,
        material: bar.material,
        group: bar.section,
      });
    }
  }

  if (nodes.length === 0) {
    throw new Error("No valid NODES block was found in this .str file.");
  }

  const uniqueSections = Array.from(new Set(members.map((m) => m.section).filter(Boolean)));
  const uniqueMaterials = Array.from(new Set(members.map((m) => m.material).filter(Boolean)));

  return {
    kind: "3d",
    format: "STR",
    fileName,
    units,
    nodes,
    members,
    faces: [],
    supports,
    metadata: {
      Format: "Autodesk Robot Text (.str)",
      Units: units,
      Nodes: String(nodes.length),
      "Bars / Members": String(members.length),
      Supports: String(supports.length),
      Sections: uniqueSections.join(", ") || "—",
      Materials: uniqueMaterials.join(", ") || "—",
      "Load Cases": loadCases.length ? loadCases.join(" | ") : "—",
    },
  };
}
