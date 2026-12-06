/**
 * Pure JavaScript Microsoft Compound File Binary Format (CFBF / OLE2) parser.
 * Used to inspect Autodesk Robot Structural Analysis (.rtd) project containers.
 */

const CFBF_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;
const FATSECT = 0xfffffffd;
const DIFSECT = 0xfffffffc;
const NOSTREAM = 0xffffffff;

export function isCfbfBuffer(buffer) {
  if (!buffer || buffer.byteLength < 512) return false;
  const view = new Uint8Array(buffer, 0, 8);
  for (let i = 0; i < 8; i++) {
    if (view[i] !== CFBF_MAGIC[i]) return false;
  }
  return true;
}

export function parseCfbf(arrayBuffer) {
  if (!isCfbfBuffer(arrayBuffer)) {
    throw new Error("Not a valid OLE2 / CFBF compound file (missing D0 CF 11 E0 magic header).");
  }

  const bytes = new Uint8Array(arrayBuffer);
  const dv = new DataView(arrayBuffer);

  const minorVersion = dv.getUint16(0x18, true);
  const majorVersion = dv.getUint16(0x1a, true);
  const sectorShift = dv.getUint16(0x1e, true);
  const miniSectorShift = dv.getUint16(0x20, true);

  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  if (sectorSize < 512 || sectorSize > 65536) {
    throw new Error(`Unsupported CFBF sector size: ${sectorSize}`);
  }

  const numFatSectors = dv.getUint32(0x2c, true);
  const firstDirSector = dv.getUint32(0x30, true);
  const miniStreamCutoff = dv.getUint32(0x38, true);
  const firstMiniFatSector = dv.getUint32(0x3c, true);
  const numMiniFatSectors = dv.getUint32(0x40, true);
  const firstDifatSector = dv.getUint32(0x44, true);
  const numDifatSectors = dv.getUint32(0x48, true);

  const sectorOffset = (secId) => (secId + 1) * sectorSize;
  const maxSectors = Math.floor((bytes.length - sectorSize) / sectorSize);

  const isValidSectorId = (id) =>
    id < 0xfffffff0 && id >= 0 && sectorOffset(id) + sectorSize <= bytes.length;

  // 1. Collect FAT sector IDs from header DIFAT (109 entries) + DIFAT chain
  const fatSectorIds = [];
  for (let i = 0; i < 109; i++) {
    const sid = dv.getUint32(0x4c + i * 4, true);
    if (sid !== FREESECT && sid < 0xfffffff0) {
      fatSectorIds.push(sid);
    }
  }

  let difatSid = firstDifatSector;
  const seenDifat = new Set();
  for (let count = 0; count < numDifatSectors && isValidSectorId(difatSid) && !seenDifat.has(difatSid); count++) {
    seenDifat.add(difatSid);
    const off = sectorOffset(difatSid);
    const entriesPerSec = (sectorSize / 4) - 1;
    for (let i = 0; i < entriesPerSec; i++) {
      const sid = dv.getUint32(off + i * 4, true);
      if (sid !== FREESECT && sid < 0xfffffff0) {
        fatSectorIds.push(sid);
      }
    }
    difatSid = dv.getUint32(off + entriesPerSec * 4, true);
  }

  // 2. Build FAT table
  const intsPerSector = sectorSize / 4;
  const fat = new Uint32Array(fatSectorIds.length * intsPerSector);
  for (let s = 0; s < fatSectorIds.length; s++) {
    const sid = fatSectorIds[s];
    if (!isValidSectorId(sid)) continue;
    const off = sectorOffset(sid);
    for (let i = 0; i < intsPerSector; i++) {
      fat[s * intsPerSector + i] = dv.getUint32(off + i * 4, true);
    }
  }

  const readChain = (startSector, expectedSize = Infinity) => {
    if (startSector === ENDOFCHAIN || startSector === FREESECT || !isValidSectorId(startSector)) {
      return new Uint8Array(0);
    }
    const chunks = [];
    const visited = new Set();
    let cur = startSector;
    let total = 0;
    const safetyLimit = Math.max(maxSectors + 2, 1024);

    while (cur !== ENDOFCHAIN && cur !== FREESECT && cur < 0xfffffff0 && !visited.has(cur) && visited.size < safetyLimit) {
      visited.add(cur);
      if (!isValidSectorId(cur)) break;
      const off = sectorOffset(cur);
      const len = Math.min(sectorSize, bytes.length - off, Math.max(0, expectedSize - total));
      chunks.push(bytes.subarray(off, off + len));
      total += len;
      if (total >= expectedSize) break;
      cur = cur < fat.length ? fat[cur] : ENDOFCHAIN;
    }

    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  };

  // 3. Read Directory stream
  const dirBytes = readChain(firstDirSector);
  const dirDv = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  const numDirEntries = Math.floor(dirBytes.length / 128);
  const entries = [];

  for (let i = 0; i < numDirEntries; i++) {
    const base = i * 128;
    const nameByteLen = Math.min(64, dirDv.getUint16(base + 0x40, true));
    let name = "";
    if (nameByteLen >= 2) {
      const charCount = Math.floor((nameByteLen - 2) / 2);
      for (let c = 0; c < charCount; c++) {
        name += String.fromCharCode(dirDv.getUint16(base + c * 2, true));
      }
    }
    const objectType = dirBytes[base + 0x42]; // 0=empty, 1=storage, 2=stream, 5=root
    const leftSiblingId = dirDv.getUint32(base + 0x44, true);
    const rightSiblingId = dirDv.getUint32(base + 0x48, true);
    const childId = dirDv.getUint32(base + 0x4c, true);
    const startSector = dirDv.getUint32(base + 0x74, true);
    const sizeLow = dirDv.getUint32(base + 0x78, true);
    const sizeHigh = majorVersion >= 4 ? dirDv.getUint32(base + 0x7c, true) : 0;
    const streamSize = sizeHigh * 0x100000000 + sizeLow;

    entries.push({
      id: i,
      name,
      objectType,
      leftSiblingId,
      rightSiblingId,
      childId,
      startSector,
      streamSize,
    });
  }

  // 4. Read MiniFAT & Root MiniStream
  const rootEntry = entries[0];
  const miniStreamBytes =
    rootEntry && rootEntry.objectType === 5
      ? readChain(rootEntry.startSector, rootEntry.streamSize)
      : new Uint8Array(0);

  const miniFatBytes =
    numMiniFatSectors > 0 ? readChain(firstMiniFatSector) : new Uint8Array(0);
  const miniFatDv = new DataView(
    miniFatBytes.buffer,
    miniFatBytes.byteOffset,
    miniFatBytes.byteLength
  );
  const miniFatCount = Math.floor(miniFatBytes.length / 4);
  const miniFat = new Uint32Array(miniFatCount);
  for (let i = 0; i < miniFatCount; i++) {
    miniFat[i] = miniFatDv.getUint32(i * 4, true);
  }

  const readMiniChain = (startSector, expectedSize) => {
    if (startSector === ENDOFCHAIN || startSector === FREESECT || expectedSize <= 0) {
      return new Uint8Array(0);
    }
    const out = new Uint8Array(expectedSize);
    let written = 0;
    let cur = startSector;
    const visited = new Set();
    const maxMini = Math.ceil(miniStreamBytes.length / miniSectorSize) + 2;

    while (cur !== ENDOFCHAIN && cur !== FREESECT && cur < 0xfffffff0 && !visited.has(cur) && visited.size < maxMini) {
      visited.add(cur);
      const off = cur * miniSectorSize;
      if (off >= miniStreamBytes.length) break;
      const len = Math.min(miniSectorSize, miniStreamBytes.length - off, expectedSize - written);
      out.set(miniStreamBytes.subarray(off, off + len), written);
      written += len;
      if (written >= expectedSize) break;
      cur = cur < miniFat.length ? miniFat[cur] : ENDOFCHAIN;
    }
    return written === expectedSize ? out : out.subarray(0, written);
  };

  // 5. Traverse directory tree to collect full paths
  const items = [];
  const visitedIds = new Set();

  const walkSiblingTree = (nodeId, parentPath) => {
    if (nodeId === NOSTREAM || nodeId >= entries.length || visitedIds.has(nodeId)) return;
    visitedIds.add(nodeId);
    const entry = entries[nodeId];
    if (!entry || entry.objectType === 0) return;

    walkSiblingTree(entry.leftSiblingId, parentPath);

    const cleanName = entry.name.replace(/^[\x00-\x1f]/, (ch) => `[0x${ch.charCodeAt(0).toString(16).padStart(2, "0")}]`);
    const path = parentPath ? `${parentPath}/${cleanName}` : cleanName;
    items.push({
      ...entry,
      displayName: cleanName,
      path,
    });

    if (entry.childId !== NOSTREAM) {
      walkSiblingTree(entry.childId, path);
    }
    walkSiblingTree(entry.rightSiblingId, parentPath);
  };

  if (rootEntry) {
    visitedIds.add(0);
    items.push({ ...rootEntry, displayName: rootEntry.name || "Root Entry", path: "Root" });
    if (rootEntry.childId !== NOSTREAM) {
      walkSiblingTree(rootEntry.childId, "");
    }
  }

  const readStream = (entry) => {
    if (!entry || entry.objectType !== 2 || entry.streamSize === 0) return new Uint8Array(0);
    if (entry.streamSize < miniStreamCutoff) {
      return readMiniChain(entry.startSector, entry.streamSize);
    }
    return readChain(entry.startSector, entry.streamSize);
  };

  return {
    version: `${majorVersion}.${minorVersion}`,
    sectorSize,
    miniSectorSize,
    numFatSectors,
    entries: items,
    readStream,
    findStream(nameOrSuffix) {
      const target = nameOrSuffix.toLowerCase();
      return items.find(
        (e) =>
          e.objectType === 2 &&
          (e.name.toLowerCase() === target || e.path.toLowerCase().endsWith(target))
      );
    },
  };
}
