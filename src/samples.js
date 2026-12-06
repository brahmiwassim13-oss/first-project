/**
 * Built-in structural sample models (STR, DXF, and valid synthetic CFBF .RTD)
 * so users can test the mobile viewer immediately on any phone.
 */

export const SAMPLE_PORTAL_STR = `' Autodesk Robot Structural Analysis - Industrial Portal Frame
UNITS
  METER KN
END

SECTION
  1 IPE 300
  2 HEA 240
  3 RHS 120x60x5
END

MATERIAL
  1 STEEL NAME = "S355"
END

NODES
  1  0.000  0.000  0.000
  2  0.000  0.000  6.000
  3  7.500  0.000  7.400
  4 15.000  0.000  6.000
  5 15.000  0.000  0.000
  6  0.000  6.000  0.000
  7  0.000  6.000  6.000
  8  7.500  6.000  7.400
  9 15.000  6.000  6.000
 10 15.000  6.000  0.000
END

BARS
  1   1   2  SECT 2 MAT 1
  2   2   3  SECT 1 MAT 1
  3   3   4  SECT 1 MAT 1
  4   5   4  SECT 2 MAT 1
  5   6   7  SECT 2 MAT 1
  6   7   8  SECT 1 MAT 1
  7   8   9  SECT 1 MAT 1
  8  10   9  SECT 2 MAT 1
  9   2   7  SECT 3 MAT 1
 10   3   8  SECT 3 MAT 1
 11   4   9  SECT 3 MAT 1
 12   1   7  SECT 3 MAT 1
 13   2   6  SECT 3 MAT 1
END

SUPPORTS
  FIXED 1 5 6 10
END

LOADCASE
  1 "Dead Load (G)"
  2 "Snow Load (S)"
  3 "Wind +X (W)"
END
`;

export const SAMPLE_TOWER_STR = `' 3-Story 3D Braced Steel Frame
UNITS
  METER KN
END

SECTION
  1 HEB 260
  2 IPE 270
  3 CHS 114.3x4.0
END

MATERIAL
  1 STEEL NAME = "S275"
END

NODES
  1  0.0 0.0 0.0
  2  5.0 0.0 0.0
  3  5.0 5.0 0.0
  4  0.0 5.0 0.0
  5  0.0 0.0 3.8
  6  5.0 0.0 3.8
  7  5.0 5.0 3.8
  8  0.0 5.0 3.8
  9  0.0 0.0 7.6
 10  5.0 0.0 7.6
 11  5.0 5.0 7.6
 12  0.0 5.0 7.6
 13  0.0 0.0 11.4
 14  5.0 0.0 11.4
 15  5.0 5.0 11.4
 16  0.0 5.0 11.4
END

BARS
  1   1  5 SECT 1 MAT 1
  2   2  6 SECT 1 MAT 1
  3   3  7 SECT 1 MAT 1
  4   4  8 SECT 1 MAT 1
  5   5  6 SECT 2 MAT 1
  6   6  7 SECT 2 MAT 1
  7   7  8 SECT 2 MAT 1
  8   8  5 SECT 2 MAT 1
  9   5  9 SECT 1 MAT 1
 10   6 10 SECT 1 MAT 1
 11   7 11 SECT 1 MAT 1
 12   8 12 SECT 1 MAT 1
 13   9 10 SECT 2 MAT 1
 14  10 11 SECT 2 MAT 1
 15  11 12 SECT 2 MAT 1
 16  12  9 SECT 2 MAT 1
 17   9 13 SECT 1 MAT 1
 18  10 14 SECT 1 MAT 1
 19  11 15 SECT 1 MAT 1
 20  12 16 SECT 1 MAT 1
 21  13 14 SECT 2 MAT 1
 22  14 15 SECT 2 MAT 1
 23  15 16 SECT 2 MAT 1
 24  16 13 SECT 2 MAT 1
 25   1  6 SECT 3 MAT 1
 26   2  5 SECT 3 MAT 1
 27   6 11 SECT 3 MAT 1
 28   7 10 SECT 3 MAT 1
 29  11 16 SECT 3 MAT 1
 30  12 15 SECT 3 MAT 1
 31   1  8 SECT 3 MAT 1
 32   4  5 SECT 3 MAT 1
END

SUPPORTS
  PINNED 1 TO 4
END
`;

export const SAMPLE_TRUSS_DXF = `0
SECTION
2
ENTITIES
0
LINE
8
CHORDS_BOTTOM
10
0.0
20
0.0
30
0.0
11
12.0
21
0.0
31
0.0
0
LINE
8
CHORDS_TOP
10
0.0
20
0.0
30
1.8
11
12.0
21
0.0
31
1.8
0
LINE
8
DIAGONALS
10
0.0
20
0.0
30
0.0
11
3.0
21
0.0
31
1.8
0
LINE
8
DIAGONALS
10
3.0
20
0.0
30
1.8
11
6.0
21
0.0
31
0.0
0
LINE
8
DIAGONALS
10
6.0
20
0.0
30
0.0
11
9.0
21
0.0
31
1.8
0
LINE
8
DIAGONALS
10
9.0
20
0.0
30
1.8
11
12.0
21
0.0
31
0.0
0
LINE
8
VERTICALS
10
0.0
20
0.0
30
0.0
11
0.0
21
0.0
31
1.8
0
LINE
8
VERTICALS
10
3.0
20
0.0
30
0.0
11
3.0
21
0.0
31
1.8
0
LINE
8
VERTICALS
10
6.0
20
0.0
30
0.0
11
6.0
21
0.0
31
1.8
0
LINE
8
VERTICALS
10
9.0
20
0.0
30
0.0
11
9.0
21
0.0
31
1.8
0
LINE
8
VERTICALS
10
12.0
20
0.0
30
0.0
11
12.0
21
0.0
31
1.8
0
ENDSEC
0
EOF
`;

/**
 * Builds a minimal valid OLE2 / CFBF v3 (.rtd) binary buffer in memory
 * containing SummaryInformation, a BMP RobotPreviewImage, and RV6LSTNAM streams.
 */
export function buildSampleRtdBuffer() {
  const SECTOR = 512;
  const ENDOFCHAIN = 0xfffffffe;
  const FREESECT = 0xffffffff;
  const FATSECT = 0xfffffffd;
  const NOSTREAM = 0xffffffff;

  const enc = new TextEncoder();

  // 1. Build SummaryInformation OLE Property Set
  function buildSummaryStream() {
    const props = [
      { id: 2, str: "Warehouse Portal Frame 2024" },
      { id: 4, str: "Structural Engineer" },
      { id: 6, str: "Sample Autodesk Robot 2024 Project Container" },
      { id: 18, str: "Autodesk Robot Structural Analysis Professional 2024" },
    ];
    const headerLen = 48;
    const sectionHeader = 8 + props.length * 8;
    let bodySize = 0;
    const encodedProps = props.map((p) => {
      const b = enc.encode(p.str + "\0");
      const padded = (b.length + 3) & ~3;
      const entry = { id: p.id, len: b.length, bytes: b, padded };
      bodySize += 8 + padded;
      return entry;
    });
    const total = headerLen + sectionHeader + bodySize;
    const buf = new Uint8Array(Math.max(512, total));
    const dv = new DataView(buf.buffer);
    dv.setUint16(0, 0xfffe, true);
    dv.setUint16(2, 0, true);
    dv.setUint32(4, 0x00020a06, true);
    dv.setUint32(24, 1, true); // 1 section
    dv.setUint32(28 + 16, headerLen, true);
    dv.setUint32(headerLen, sectionHeader + bodySize, true);
    dv.setUint32(headerLen + 4, props.length, true);

    let relOff = sectionHeader;
    let cursor = headerLen + sectionHeader;
    for (let i = 0; i < encodedProps.length; i++) {
      const ep = encodedProps[i];
      dv.setUint32(headerLen + 8 + i * 8, ep.id, true);
      dv.setUint32(headerLen + 8 + i * 8 + 4, relOff, true);
      dv.setUint32(cursor, 30, true); // VT_LPSTR
      dv.setUint32(cursor + 4, ep.len, true);
      buf.set(ep.bytes, cursor + 8);
      relOff += 8 + ep.padded;
      cursor += 8 + ep.padded;
    }
    return buf;
  }

  // 2. Build a crisp 160x100 24-bit BMP thumbnail of a portal frame
  function buildPreviewBmp() {
    const w = 160, h = 100;
    const rowStride = (w * 3 + 3) & ~3;
    const pixelBytes = rowStride * h;
    const buf = new Uint8Array(54 + pixelBytes);
    const dv = new DataView(buf.buffer);
    buf[0] = 0x42; buf[1] = 0x4d; // BM
    dv.setUint32(2, buf.length, true);
    dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true);
    dv.setInt32(18, w, true);
    dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true);
    dv.setUint16(28, 24, true);

    const setPx = (x, y, r, g, b) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const off = 54 + y * rowStride + x * 3;
      buf[off] = b; buf[off + 1] = g; buf[off + 2] = r;
    };
    const drawLine = (x0, y0, x1, y1, r, g, b) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s <= steps; s++) {
        const px = Math.round(x0 + ((x1 - x0) * s) / steps);
        const py = Math.round(y0 + ((y1 - y0) * s) / steps);
        setPx(px, py, r, g, b);
        setPx(px + 1, py, r, g, b);
      }
    };

    // Dark CAD background
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        setPx(x, y, 12, 20, 32);
      }
    }
    // Draw 2 portal bays in cyan + green supports
    drawLine(30, 18, 30, 65, 56, 189, 248);
    drawLine(30, 65, 80, 84, 56, 189, 248);
    drawLine(80, 84, 130, 65, 56, 189, 248);
    drawLine(130, 18, 130, 65, 56, 189, 248);
    drawLine(48, 30, 48, 74, 52, 211, 153);
    drawLine(48, 74, 96, 90, 52, 211, 153);
    drawLine(96, 90, 142, 74, 52, 211, 153);
    drawLine(142, 30, 142, 74, 52, 211, 153);
    drawLine(30, 65, 48, 74, 251, 191, 36);
    drawLine(80, 84, 96, 90, 251, 191, 36);
    drawLine(130, 65, 142, 74, 251, 191, 36);

    const padded = new Uint8Array(Math.max(4096, Math.ceil(buf.length / SECTOR) * SECTOR));
    padded.set(buf, 0);
    return { raw: buf, padded };
  }

  // 3. Build RV6LSTNAM stream with realistic Robot tokens
  const rv6Names = enc.encode(
    "\0\0IPE 300\0HEA 240\0HEB 200\0RHS 120x60x5\0S355\0C25/30\0EN 1993-1-1 (Eurocode 3)\0Dead Load (G)\0Live Load (Q)\0Wind +X\0"
  );

  const sumBytes = buildSummaryStream();
  const bmp = buildPreviewBmp();

  // Pack small streams (< 4096B) into Root MiniStream (64B mini-sectors)
  const MINI_SEC = 64;
  const sumMiniSecs = Math.ceil(sumBytes.length / MINI_SEC);
  const rv6MiniSecs = Math.ceil(rv6Names.length / MINI_SEC);
  const totalMiniSecs = sumMiniSecs + rv6MiniSecs;

  const miniStreamBytes = new Uint8Array(Math.ceil((totalMiniSecs * MINI_SEC) / SECTOR) * SECTOR);
  miniStreamBytes.set(sumBytes, 0);
  miniStreamBytes.set(rv6Names, sumMiniSecs * MINI_SEC);

  const miniFatBytes = new Uint8Array(SECTOR);
  const miniFatDv = new DataView(miniFatBytes.buffer);
  for (let i = 0; i < 128; i++) miniFatDv.setUint32(i * 4, FREESECT, true);
  for (let i = 0; i < sumMiniSecs; i++) {
    miniFatDv.setUint32(i * 4, i === sumMiniSecs - 1 ? ENDOFCHAIN : i + 1, true);
  }
  for (let i = 0; i < rv6MiniSecs; i++) {
    const idx = sumMiniSecs + i;
    miniFatDv.setUint32(idx * 4, i === rv6MiniSecs - 1 ? ENDOFCHAIN : idx + 1, true);
  }

  // Layout 512B sectors:
  // Sec 0: FAT
  // Sec 1: Directory (4 entries = 512B)
  // Sec 2: MiniFAT (1 sector)
  // Sec 3..: Root MiniStream (holds SummaryInformation & RV6LSTNAM.SBI)
  // Next..: RobotPreviewImage (>= 4096B so it lives in main FAT)
  const miniStreamSecs = miniStreamBytes.length / SECTOR;
  const bmpSecs = bmp.padded.length / SECTOR;

  const fatSec = 0;
  const dirSec = 1;
  const miniFatSec = 2;
  const miniStreamStart = 3;
  const bmpStart = miniStreamStart + miniStreamSecs;
  const totalDataSectors = bmpStart + bmpSecs;

  const totalFileSize = (1 + totalDataSectors) * SECTOR;
  const out = new Uint8Array(totalFileSize);
  const dv = new DataView(out.buffer);

  // Header
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  dv.setUint16(0x18, 0x003e, true);
  dv.setUint16(0x1a, 0x0003, true);
  dv.setUint16(0x1c, 0xfffe, true);
  dv.setUint16(0x1e, 9, true); // 512B
  dv.setUint16(0x20, 6, true); // 64B
  dv.setUint32(0x2c, 1, true); // 1 FAT sector
  dv.setUint32(0x30, dirSec, true);
  dv.setUint32(0x38, 4096, true);
  dv.setUint32(0x3c, miniFatSec, true);
  dv.setUint32(0x40, 1, true); // 1 MiniFAT sector
  dv.setUint32(0x44, ENDOFCHAIN, true);
  for (let i = 0; i < 109; i++) {
    dv.setUint32(0x4c + i * 4, i === 0 ? fatSec : FREESECT, true);
  }

  // FAT sector (at offset (1 + fatSec) * 512)
  const fatOff = (1 + fatSec) * SECTOR;
  for (let i = 0; i < 128; i++) dv.setUint32(fatOff + i * 4, FREESECT, true);
  dv.setUint32(fatOff + fatSec * 4, FATSECT, true);
  dv.setUint32(fatOff + dirSec * 4, ENDOFCHAIN, true);
  dv.setUint32(fatOff + miniFatSec * 4, ENDOFCHAIN, true);

  const linkChain = (start, count) => {
    for (let i = 0; i < count; i++) {
      dv.setUint32(
        fatOff + (start + i) * 4,
        i === count - 1 ? ENDOFCHAIN : start + i + 1,
        true
      );
    }
  };
  linkChain(miniStreamStart, miniStreamSecs);
  linkChain(bmpStart, bmpSecs);

  // Directory helper
  const dirOff = (1 + dirSec) * SECTOR;
  const writeDirEntry = (idx, name, type, left, right, child, startSec, size) => {
    const base = dirOff + idx * 128;
    for (let i = 0; i < name.length; i++) {
      dv.setUint16(base + i * 2, name.charCodeAt(i), true);
    }
    dv.setUint16(base + 0x40, (name.length + 1) * 2, true);
    out[base + 0x42] = type;
    dv.setUint32(base + 0x44, left, true);
    dv.setUint32(base + 0x48, right, true);
    dv.setUint32(base + 0x4c, child, true);
    dv.setUint32(base + 0x74, startSec, true);
    dv.setUint32(base + 0x78, size, true);
  };

  writeDirEntry(0, "Root Entry", 5, NOSTREAM, NOSTREAM, 1, miniStreamStart, totalMiniSecs * MINI_SEC);
  writeDirEntry(1, "\x05SummaryInformation", 2, NOSTREAM, 2, NOSTREAM, 0, sumBytes.length);
  writeDirEntry(2, "RobotPreviewImage", 2, NOSTREAM, 3, NOSTREAM, bmpStart, bmp.raw.length);
  writeDirEntry(3, "RV6LSTNAM.SBI", 2, NOSTREAM, NOSTREAM, NOSTREAM, sumMiniSecs, rv6Names.length);

  // Copy stream data
  out.set(miniFatBytes, (1 + miniFatSec) * SECTOR);
  out.set(miniStreamBytes, (1 + miniStreamStart) * SECTOR);
  out.set(bmp.padded, (1 + bmpStart) * SECTOR);

  return out.buffer;
}
