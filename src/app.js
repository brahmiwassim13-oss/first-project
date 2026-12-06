import { isCfbfBuffer } from "./parsers/cfbf.js";
import { parseRtdBuffer } from "./parsers/rtdParser.js";
import { parseStrText } from "./parsers/strParser.js";
import { parseDxfText } from "./parsers/dxfParser.js";
import { parseObjText } from "./parsers/objParser.js";
import { parseIfcText } from "./parsers/ifcParser.js";
import { Viewport3D } from "./viewer/viewport3d.js";
import {
  SAMPLE_PORTAL_STR,
  SAMPLE_TOWER_STR,
  SAMPLE_TRUSS_DXF,
  buildSampleRtdBuffer,
} from "./samples.js";

const $ = (id) => document.getElementById(id);

const els = {
  fileInput: $("fileInput"),
  fileStatus: $("fileStatus"),
  welcomeScreen: $("welcomeScreen"),
  viewer3dScreen: $("viewer3dScreen"),
  rtdScreen: $("rtdScreen"),
  dropZone: $("dropZone"),
  canvas3d: $("canvas3d"),
  modelSummaryPill: $("modelSummaryPill"),
  selectionBar: $("selectionBar"),
  selectionTitle: $("selectionTitle"),
  selectionMeta: $("selectionMeta"),
  rtdNotice: $("rtdNotice"),
  rtdPreviewBox: $("rtdPreviewBox"),
  rtdMetadataList: $("rtdMetadataList"),
  rtdTokenGroups: $("rtdTokenGroups"),
  rtdStreamList: $("rtdStreamList"),
  streamCountBadge: $("streamCountBadge"),
  streamInspectorCard: $("streamInspectorCard"),
  inspectorStreamName: $("inspectorStreamName"),
  streamHexDump: $("streamHexDump"),
  tokenSearch: $("tokenSearch"),
  detailsModal: $("detailsModal"),
  modalTitle: $("modalTitle"),
  modalBody: $("modalBody"),
  samplesModal: $("samplesModal"),
  toast: $("toast"),
};

let currentModel = null;
let currentRtd = null;
let currentPreviewUrl = null;
let toastTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3200);
}

const viewport = new Viewport3D(els.canvas3d, (picked) => {
  if (!picked) {
    els.selectionBar.classList.add("hidden");
    return;
  }
  els.selectionBar.classList.remove("hidden");
  if (picked.type === "node") {
    const n = picked.item;
    els.selectionTitle.textContent = `Node #${n.id}`;
    els.selectionMeta.textContent = `X: ${n.x.toFixed(3)} · Y: ${n.y.toFixed(3)} · Z: ${n.z.toFixed(3)}${
      n.support ? ` · Support: ${n.support}` : ""
    }`;
  } else if (picked.type === "member") {
    const m = picked.item;
    const n1 = currentModel.nodes[m.startIdx];
    const n2 = currentModel.nodes[m.endIdx];
    const len = Math.hypot(n2.x - n1.x, n2.y - n1.y, n2.z - n1.z);
    els.selectionTitle.textContent = `Member #${m.id} (${n1.id} → ${n2.id})`;
    els.selectionMeta.textContent = `${m.section || m.group || "Member"} · Mat: ${
      m.material || "—"
    } · L = ${len.toFixed(3)}`;
  }
});

function showScreen(name) {
  els.welcomeScreen.classList.toggle("hidden", name !== "welcome");
  els.viewer3dScreen.classList.toggle("hidden", name !== "3d");
  els.rtdScreen.classList.toggle("hidden", name !== "rtd");
}

function render3DModel(model) {
  currentModel = model;
  currentRtd = null;
  els.selectionBar.classList.add("hidden");
  els.fileStatus.textContent = `${model.fileName} (${model.format})`;
  els.modelSummaryPill.textContent = `${model.nodes.length} nodes · ${model.members.length} members`;
  showScreen("3d");
  viewport.setModel(model);
}

function formatHexDump(bytes, maxBytes = 1024) {
  const limit = Math.min(bytes.length, maxBytes);
  const lines = [];
  for (let i = 0; i < limit; i += 16) {
    const addr = i.toString(16).padStart(4, "0");
    let hex = "";
    let ascii = "";
    for (let j = 0; j < 16; j++) {
      if (i + j < limit) {
        const b = bytes[i + j];
        hex += b.toString(16).padStart(2, "0") + " ";
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ".";
      } else {
        hex += "   ";
      }
      if (j === 7) hex += " ";
    }
    lines.push(`${addr}  ${hex} |${ascii}|`);
  }
  if (bytes.length > maxBytes) {
    lines.push(`... (${bytes.length - maxBytes} more bytes)`);
  }
  return lines.join("\n");
}

function renderRtdTokens(filter = "") {
  if (!currentRtd) return;
  const q = filter.trim().toLowerCase();
  const groups = [
    ["Cross-Sections / Profiles", currentRtd.tokens.sections],
    ["Materials", currentRtd.tokens.materials],
    ["Design Codes", currentRtd.tokens.codes],
    ["Other Structural Labels", currentRtd.tokens.labels],
  ];

  els.rtdTokenGroups.innerHTML = "";
  let totalShown = 0;

  for (const [title, items] of groups) {
    const filtered = q ? items.filter((s) => s.toLowerCase().includes(q)) : items;
    if (filtered.length === 0) continue;
    totalShown += filtered.length;

    const groupDiv = document.createElement("div");
    groupDiv.className = "token-group";
    const h4 = document.createElement("h4");
    h4.textContent = `${title} (${filtered.length})`;
    groupDiv.appendChild(h4);

    const pills = document.createElement("div");
    pills.className = "token-pills";
    for (const tok of filtered) {
      const span = document.createElement("span");
      span.className = "token-pill";
      span.textContent = tok;
      pills.appendChild(span);
    }
    groupDiv.appendChild(pills);
    els.rtdTokenGroups.appendChild(groupDiv);
  }

  if (totalShown === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = q
      ? "No tokens match that filter."
      : "No readable ASCII/UTF-16 structural labels were found in the RV6 streams.";
    els.rtdTokenGroups.appendChild(p);
  }
}

function renderRtdModel(rtd) {
  currentRtd = rtd;
  currentModel = null;
  els.fileStatus.textContent = `${rtd.fileName} (Robot .RTD)`;
  showScreen("rtd");

  els.rtdNotice.innerHTML =
    `<strong>Robot .RTD Container Opened:</strong> Extracted project metadata, preview image, and internal OLE2 streams on-device. ` +
    `Note: Autodesk does not publish the binary <code>RV6STR</code> geometry schema inside <code>.rtd</code> files—for full 3D orbit on your phone, export as <code>.ifc</code>, <code>.dxf</code>, or <code>.str</code> from Robot 2024.`;

  // Preview image
  if (currentPreviewUrl) {
    URL.revokeObjectURL(currentPreviewUrl);
    currentPreviewUrl = null;
  }
  els.rtdPreviewBox.innerHTML = "";
  if (rtd.preview) {
    const blob = new Blob([rtd.preview.bytes], { type: rtd.preview.mime });
    currentPreviewUrl = URL.createObjectURL(blob);
    const img = document.createElement("img");
    img.src = currentPreviewUrl;
    img.alt = "Robot model preview thumbnail";
    els.rtdPreviewBox.appendChild(img);
  } else {
    const span = document.createElement("span");
    span.className = "muted";
    span.textContent = "No embedded thumbnail preview found in this .rtd file.";
    els.rtdPreviewBox.appendChild(span);
  }

  // Metadata
  els.rtdMetadataList.innerHTML = "";
  for (const [k, v] of Object.entries(rtd.metadata)) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    els.rtdMetadataList.append(dt, dd);
  }

  // Tokens
  els.tokenSearch.value = "";
  renderRtdTokens("");

  // Streams
  els.streamInspectorCard.classList.add("hidden");
  els.streamCountBadge.textContent = `${rtd.streams.length} streams`;
  els.rtdStreamList.innerHTML = "";
  for (const s of rtd.streams) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "stream-row";
    const nameSpan = document.createElement("span");
    nameSpan.className = "stream-row-name";
    nameSpan.textContent = s.path;
    const sizeSpan = document.createElement("span");
    sizeSpan.className = "stream-row-size";
    sizeSpan.textContent = `${s.streamSize.toLocaleString()} B`;
    btn.append(nameSpan, sizeSpan);
    btn.addEventListener("click", () => {
      const bytes = rtd.cfbf.readStream(s);
      els.inspectorStreamName.textContent = `${s.path} (${bytes.length.toLocaleString()} bytes)`;
      els.streamHexDump.textContent = formatHexDump(bytes);
      els.streamInspectorCard.classList.remove("hidden");
      els.streamInspectorCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    els.rtdStreamList.appendChild(btn);
  }
}

async function handleFile(file) {
  if (!file) return;
  const name = file.name || "unknown";
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";

  try {
    const buffer = await file.arrayBuffer();

    if (ext === "rtd" || isCfbfBuffer(buffer)) {
      const rtd = parseRtdBuffer(buffer, name);
      renderRtdModel(rtd);
      return;
    }

    const text = new TextDecoder("utf-8").decode(buffer);

    if (ext === "str" || (/^\s*(ROBMODEL|UNITS|NODES|NOD)\b/im.test(text) && /\b(BARS|ELEMENTS)\b/im.test(text))) {
      render3DModel(parseStrText(text, name));
      return;
    }

    if (ext === "ifc" || text.includes("ISO-10303-21")) {
      render3DModel(parseIfcText(text, name));
      return;
    }

    if (ext === "dxf" || (text.includes("SECTION") && text.includes("ENTITIES"))) {
      render3DModel(parseDxfText(text, name));
      return;
    }

    if (ext === "obj" || /^v\s+-?\d/m.test(text)) {
      render3DModel(parseObjText(text, name));
      return;
    }

    throw new Error(
      `Unsupported file "${name}". Supported formats: .rtd, .str, .ifc, .dxf, .obj`
    );
  } catch (err) {
    showToast(err.message || "Could not open file.");
  }
}

function loadSample(key) {
  els.samplesModal.classList.add("hidden");
  if (key === "portal") {
    render3DModel(parseStrText(SAMPLE_PORTAL_STR, "portal_frame.str"));
  } else if (key === "tower") {
    render3DModel(parseStrText(SAMPLE_TOWER_STR, "braced_tower.str"));
  } else if (key === "dxf") {
    render3DModel(parseDxfText(SAMPLE_TRUSS_DXF, "roof_truss.dxf"));
  } else if (key === "rtd") {
    renderRtdModel(parseRtdBuffer(buildSampleRtdBuffer(), "warehouse_2024.rtd"));
  }
}

// Event Wiring
$("btnOpenFile").addEventListener("click", () => els.fileInput.click());
$("btnHeroPick").addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) handleFile(file);
  els.fileInput.value = "";
});

// Drag & drop
["dragenter", "dragover"].forEach((evt) => {
  els.dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    els.dropZone.classList.add("drag-over");
  });
});
["dragleave", "drop"].forEach((evt) => {
  els.dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    els.dropZone.classList.remove("drag-over");
  });
});
els.dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) handleFile(file);
});

// Samples
$("btnSamples").addEventListener("click", () => els.samplesModal.classList.remove("hidden"));
$("btnCloseSamples").addEventListener("click", () => els.samplesModal.classList.add("hidden"));
$("samplesBackdrop").addEventListener("click", () => els.samplesModal.classList.add("hidden"));
document.querySelectorAll("[data-sample]").forEach((btn) => {
  btn.addEventListener("click", () => loadSample(btn.dataset.sample));
});

// 3D View presets & toggles
document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => viewport.setView(btn.dataset.view));
});

$("toggleNodes").addEventListener("click", (e) => {
  viewport.showNodes = !viewport.showNodes;
  e.currentTarget.classList.toggle("active", viewport.showNodes);
  viewport.requestRender();
});

$("toggleLabels").addEventListener("click", (e) => {
  viewport.showLabels = !viewport.showLabels;
  e.currentTarget.classList.toggle("active", viewport.showLabels);
  viewport.requestRender();
});

$("toggleSupports").addEventListener("click", (e) => {
  viewport.showSupports = !viewport.showSupports;
  e.currentTarget.classList.toggle("active", viewport.showSupports);
  viewport.requestRender();
});

$("toggleGrid").addEventListener("click", (e) => {
  viewport.showGrid = !viewport.showGrid;
  e.currentTarget.classList.toggle("active", viewport.showGrid);
  viewport.requestRender();
});

$("cycleColorMode").addEventListener("click", (e) => {
  viewport.colorMode = viewport.colorMode === "group" ? "uniform" : "group";
  e.currentTarget.textContent =
    viewport.colorMode === "group" ? "Color: Group" : "Color: Uniform";
  viewport.requestRender();
});

$("btnClearSelection").addEventListener("click", () => {
  viewport.clearSelection();
  els.selectionBar.classList.add("hidden");
});

// Model Details Modal
$("btnModelInfo").addEventListener("click", () => {
  if (!currentModel) return;
  els.modalTitle.textContent = currentModel.fileName;
  const dl = document.createElement("dl");
  dl.className = "meta-list";
  for (const [k, v] of Object.entries(currentModel.metadata || {})) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    dl.append(dt, dd);
  }
  els.modalBody.innerHTML = "";
  els.modalBody.appendChild(dl);
  els.detailsModal.classList.remove("hidden");
});
$("btnCloseModal").addEventListener("click", () => els.detailsModal.classList.add("hidden"));
$("modalBackdrop").addEventListener("click", () => els.detailsModal.classList.add("hidden"));

// RTD Tabs & Search
document.querySelectorAll(".rtd-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".rtd-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.tab;
    $("rtdTabOverview").classList.toggle("hidden", target !== "overview");
    $("rtdTabEngineering").classList.toggle("hidden", target !== "engineering");
    $("rtdTabStreams").classList.toggle("hidden", target !== "streams");
  });
});

els.tokenSearch.addEventListener("input", (e) => renderRtdTokens(e.target.value));
$("btnCloseInspector").addEventListener("click", () =>
  els.streamInspectorCard.classList.add("hidden")
);
