import { parseCfbf, isCfbfBuffer } from "./cfbf.js";

/**
 * Parses Autodesk Robot Structural Analysis (.rtd) CFBF files for metadata,
 * embedded thumbnail previews, OLE stream directory, and engineering tokens.
 */

const SUMMARY_PROP_NAMES = {
  2: "Title",
  3: "Subject",
  4: "Author",
  5: "Keywords",
  6: "Comments",
  7: "Template",
  8: "Last Saved By",
  9: "Revision",
  12: "Created",
  13: "Last Saved",
  18: "Application",
};

const DOC_SUMMARY_PROP_NAMES = {
  2: "Category",
  14: "Manager",
  15: "Company",
};

function filetimeToDate(low, high) {
  // Windows FILETIME: 100-ns intervals since 1601-01-01
  const filetime = BigInt(high) * 4294967296n + BigInt(low);
  if (filetime === 0n) return null;
  const epochDiffMs = 11644473600000n;
  const ms = filetime / 10000n - epochDiffMs;
  const num = Number(ms);
  if (!Number.isFinite(num) || num < 0 || num > 4102444800000) return null;
  return new Date(num).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function decodeAsciiOrCodepage(bytes) {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return new TextDecoder("latin1").decode(bytes.subarray(0, end)).trim();
}

function decodeUtf16(bytes) {
  let end = bytes.length - (bytes.length % 2);
  while (end >= 2 && bytes[end - 1] === 0 && bytes[end - 2] === 0) end -= 2;
  return new TextDecoder("utf-16le").decode(bytes.subarray(0, end)).trim();
}

export function parseOlePropertySet(bytes, propMap = SUMMARY_PROP_NAMES) {
  const result = {};
  if (!bytes || bytes.length < 48) return result;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const byteOrder = dv.getUint16(0, true);
  if (byteOrder !== 0xfffe) return result;

  const numSections = dv.getUint32(24, true);
  if (numSections < 1 || 28 + 20 > bytes.length) return result;

  const sectionOffset = dv.getUint32(28 + 16, true);
  if (sectionOffset + 8 > bytes.length) return result;

  const numProps = dv.getUint32(sectionOffset + 4, true);
  let codepage = 1252;

  const entries = [];
  for (let i = 0; i < numProps; i++) {
    const entryOff = sectionOffset + 8 + i * 8;
    if (entryOff + 8 > bytes.length) break;
    const propId = dv.getUint32(entryOff, true);
    const relOff = dv.getUint32(entryOff + 4, true);
    entries.push({ propId, absOff: sectionOffset + relOff });
  }

  // First check codepage (propId === 1)
  for (const { propId, absOff } of entries) {
    if (propId === 1 && absOff + 6 <= bytes.length) {
      const vt = dv.getUint32(absOff, true);
      if (vt === 2 || vt === 3) {
        codepage = dv.getUint16(absOff + 4, true);
      }
    }
  }

  for (const { propId, absOff } of entries) {
    const label = propMap[propId];
    if (!label || absOff + 8 > bytes.length) continue;
    const vt = dv.getUint32(absOff, true);

    if (vt === 30) {
      // VT_LPSTR
      const len = dv.getUint32(absOff + 4, true);
      if (len > 0 && absOff + 8 + len <= bytes.length) {
        const val =
          codepage === 65001
            ? new TextDecoder("utf-8").decode(bytes.subarray(absOff + 8, absOff + 8 + len)).replace(/\0+$/, "").trim()
            : decodeAsciiOrCodepage(bytes.subarray(absOff + 8, absOff + 8 + len));
        if (val) result[label] = val;
      }
    } else if (vt === 31) {
      // VT_LPWSTR
      const charCount = dv.getUint32(absOff + 4, true);
      const byteLen = charCount * 2;
      if (byteLen > 0 && absOff + 8 + byteLen <= bytes.length) {
        const val = decodeUtf16(bytes.subarray(absOff + 8, absOff + 8 + byteLen));
        if (val) result[label] = val;
      }
    } else if (vt === 64 && absOff + 12 <= bytes.length) {
      // VT_FILETIME
      const low = dv.getUint32(absOff + 4, true);
      const high = dv.getUint32(absOff + 8, true);
      const iso = filetimeToDate(low, high);
      if (iso) result[label] = iso;
    }
  }
  return result;
}

/**
 * Detects BMP, raw DIB (BITMAPINFOHEADER), PNG, or JPEG inside a preview stream.
 */
export function extractPreviewImage(bytes) {
  if (!bytes || bytes.length < 16) return null;

  // Scan up to first 256 bytes for known magic headers
  const scanLimit = Math.min(256, bytes.length - 8);
  for (let i = 0; i <= scanLimit; i++) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes[i] === 0x89 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x4e &&
      bytes[i + 3] === 0x47
    ) {
      return { mime: "image/png", bytes: bytes.subarray(i) };
    }
    // JPEG: FF D8 FF
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      return { mime: "image/jpeg", bytes: bytes.subarray(i) };
    }
    // BMP: 'BM' + plausible size
    if (bytes[i] === 0x42 && bytes[i + 1] === 0x4d && i + 26 < bytes.length) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset + i, bytes.length - i);
      const declaredSize = dv.getUint32(2, true);
      if (declaredSize > 26 && declaredSize <= bytes.length - i + 64) {
        return { mime: "image/bmp", bytes: bytes.subarray(i) };
      }
    }
  }

  // Check for raw DIB (BITMAPINFOHEADER size = 40 = 0x28 00 00 00)
  for (let i = 0; i <= Math.min(64, bytes.length - 40); i++) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset + i, bytes.length - i);
    const headerSize = dv.getUint32(0, true);
    if (headerSize === 40) {
      const w = dv.getInt32(4, true);
      const h = Math.abs(dv.getInt32(8, true));
      const planes = dv.getUint16(12, true);
      const bpp = dv.getUint16(14, true);
      if (w > 8 && w <= 4096 && h > 8 && h <= 4096 && planes === 1 && [1, 4, 8, 16, 24, 32].includes(bpp)) {
        const dib = bytes.subarray(i);
        const paletteColors = bpp <= 8 ? (dv.getUint32(32, true) || 1 << bpp) : 0;
        const pixelOffset = 14 + 40 + paletteColors * 4;
        const bmp = new Uint8Array(14 + dib.length);
        const bmpDv = new DataView(bmp.buffer);
        bmp[0] = 0x42; // B
        bmp[1] = 0x4d; // M
        bmpDv.setUint32(2, bmp.length, true);
        bmpDv.setUint32(10, pixelOffset, true);
        bmp.set(dib, 14);
        return { mime: "image/bmp", bytes: bmp };
      }
    }
  }

  return null;
}

const SECTION_REGEX =
  /\b(?:IPE|HEA|HEB|HEM|UPN|UPE|RHS|SHS|CHS|UB|UC|PFC|IPEA|IPEO|IPEV|HEAA|HE|IPN|L\d+[xX*]\d+|W\d+[xX]\d+|HSS\d+|C\d+[xX]\d+|TUBE)\s*[A-Z0-9.*xX/-]{1,18}/i;
const MATERIAL_REGEX =
  /\b(?:S\s?(?:235|275|355|420|460)(?:\s?(?:JR|J0|J2|N|NL|M|ML))?|C\d{2}\/\d{2}|B\d{2,3}[A-Z]?|A(?:36|572|992)|STEEL|CONCRETE|ALUMINIUM|TIMBER)\b/i;
const CODE_REGEX = /\b(?:EC[0-9]|EN\s?199\d|EUROCODE|AISC|ACI\s?318|BS\s?5950|DIN\s?18800|CM66|BAEL|NF\s?P)\b/i;

function extractStringsFromBytes(bytes, maxTokens = 400) {
  const found = new Set();

  // ASCII runs >= 3 chars
  let cur = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      cur += String.fromCharCode(b);
    } else {
      if (cur.length >= 3) {
        const trimmed = cur.trim();
        if (trimmed.length >= 3 && /[a-zA-Z]/.test(trimmed)) {
          found.add(trimmed);
          if (found.size >= maxTokens) break;
        }
      }
      cur = "";
    }
  }
  if (cur.length >= 3 && found.size < maxTokens && /[a-zA-Z]/.test(cur)) {
    found.add(cur.trim());
  }

  // UTF-16LE runs >= 3 chars
  cur = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const lo = bytes[i];
    const hi = bytes[i + 1];
    if (hi === 0 && lo >= 32 && lo <= 126) {
      cur += String.fromCharCode(lo);
    } else {
      if (cur.length >= 3) {
        const trimmed = cur.trim();
        if (trimmed.length >= 3 && /[a-zA-Z]/.test(trimmed)) {
          found.add(trimmed);
          if (found.size >= maxTokens) break;
        }
      }
      cur = "";
    }
  }

  return Array.from(found);
}

export function categorizeTokens(tokens) {
  const sections = [];
  const materials = [];
  const codes = [];
  const labels = [];

  for (const raw of tokens) {
    const token = raw.replace(/\s+/g, " ").trim();
    if (token.length < 2 || token.length > 80) continue;
    // Skip obvious binary-like gibberish (mostly punctuation or mixed random symbols)
    const alphaNum = (token.match(/[a-zA-Z0-9]/g) || []).length;
    if (alphaNum / token.length < 0.55) continue;

    if (SECTION_REGEX.test(token)) {
      sections.push(token);
    } else if (MATERIAL_REGEX.test(token)) {
      materials.push(token);
    } else if (CODE_REGEX.test(token)) {
      codes.push(token);
    } else if (token.length >= 4 && !/^RV6|RBSL|RBEM/i.test(token)) {
      labels.push(token);
    }
  }

  const dedupe = (arr, limit) => Array.from(new Set(arr)).slice(0, limit);
  return {
    sections: dedupe(sections, 60),
    materials: dedupe(materials, 40),
    codes: dedupe(codes, 30),
    labels: dedupe(labels, 80),
  };
}

export function parseRtdBuffer(arrayBuffer, fileName = "model.rtd") {
  if (!isCfbfBuffer(arrayBuffer)) {
    throw new Error("This file does not have a valid OLE2/CFBF signature for an .rtd project.");
  }

  const cfbf = parseCfbf(arrayBuffer);
  const metadata = {
    "File Name": fileName,
    "File Size": `${(arrayBuffer.byteLength / 1024).toFixed(1)} KB`,
    "CFBF Version": `${cfbf.version} (${cfbf.sectorSize}B sectors)`,
  };

  const sumStream = cfbf.findStream("SummaryInformation");
  if (sumStream) {
    Object.assign(metadata, parseOlePropertySet(cfbf.readStream(sumStream), SUMMARY_PROP_NAMES));
  }

  const docStream = cfbf.findStream("DocumentSummaryInformation");
  if (docStream) {
    Object.assign(metadata, parseOlePropertySet(cfbf.readStream(docStream), DOC_SUMMARY_PROP_NAMES));
  }

  // Preview image extraction
  let preview = null;
  const previewCandidates = cfbf.entries.filter(
    (e) => e.objectType === 2 && /preview|thumb|image/i.test(e.name)
  );
  for (const cand of previewCandidates) {
    const bytes = cfbf.readStream(cand);
    const img = extractPreviewImage(bytes);
    if (img) {
      preview = img;
      break;
    }
  }

  // Extract readable engineering strings from RV6* streams
  const tokenPool = [];
  const prioritized = cfbf.entries.filter(
    (e) => e.objectType === 2 && /RV6|LST|STR|MAT|SEC/i.test(e.name)
  );
  for (const entry of prioritized.slice(0, 20)) {
    const bytes = cfbf.readStream(entry);
    const slice = bytes.length > 262144 ? bytes.subarray(0, 262144) : bytes;
    for (const s of extractStringsFromBytes(slice, 200)) {
      tokenPool.push(s);
    }
  }

  const tokens = categorizeTokens(tokenPool);

  return {
    kind: "rtd",
    fileName,
    cfbf,
    metadata,
    preview,
    tokens,
    streams: cfbf.entries.filter((e) => e.objectType === 2),
  };
}
