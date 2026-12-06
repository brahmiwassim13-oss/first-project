import test from "node:test";
import assert from "node:assert/strict";

import { isCfbfBuffer, parseCfbf } from "../src/parsers/cfbf.js";
import { parseRtdBuffer, extractPreviewImage } from "../src/parsers/rtdParser.js";
import { parseStrText } from "../src/parsers/strParser.js";
import { parseDxfText } from "../src/parsers/dxfParser.js";
import { parseObjText } from "../src/parsers/objParser.js";
import { parseIfcText } from "../src/parsers/ifcParser.js";
import {
  SAMPLE_PORTAL_STR,
  SAMPLE_TOWER_STR,
  SAMPLE_TRUSS_DXF,
  buildSampleRtdBuffer,
} from "../src/samples.js";

test("RTD CFBF parser extracts metadata, BMP preview, and RV6 engineering tokens", () => {
  const buf = buildSampleRtdBuffer();
  assert.equal(isCfbfBuffer(buf), true);

  const cfbf = parseCfbf(buf);
  assert.equal(cfbf.version, "3.62");
  assert.equal(cfbf.sectorSize, 512);

  const rtd = parseRtdBuffer(buf, "warehouse_2024.rtd");
  assert.equal(rtd.kind, "rtd");
  assert.equal(rtd.metadata.Title, "Warehouse Portal Frame 2024");
  assert.equal(rtd.metadata.Author, "Structural Engineer");
  assert.match(rtd.metadata.Application, /Autodesk Robot Structural Analysis/i);

  assert.ok(rtd.preview, "Expected embedded preview image");
  assert.equal(rtd.preview.mime, "image/bmp");
  assert.equal(rtd.preview.bytes[0], 0x42);
  assert.equal(rtd.preview.bytes[1], 0x4d);

  assert.ok(rtd.tokens.sections.includes("IPE 300"));
  assert.ok(rtd.tokens.sections.includes("HEA 240"));
  assert.ok(rtd.tokens.materials.includes("S355"));
  assert.ok(rtd.tokens.materials.includes("C25/30"));
  assert.ok(rtd.tokens.codes.some((c) => c.includes("Eurocode 3")));
});

test("RTD preview extractor wraps raw DIB BITMAPINFOHEADER into a valid BMP", () => {
  const dib = new Uint8Array(40 + 64);
  const dv = new DataView(dib.buffer);
  dv.setUint32(0, 40, true); // BITMAPINFOHEADER
  dv.setInt32(4, 16, true); // width
  dv.setInt32(8, 16, true); // height
  dv.setUint16(12, 1, true); // planes
  dv.setUint16(14, 24, true); // bpp

  const img = extractPreviewImage(dib);
  assert.ok(img);
  assert.equal(img.mime, "image/bmp");
  assert.equal(img.bytes[0], 0x42);
  assert.equal(img.bytes[1], 0x4d);
  assert.equal(img.bytes.length, 14 + dib.length);
});

test("RTD parser rejects non-CFBF buffers", () => {
  const bad = new Uint8Array(512).buffer;
  assert.equal(isCfbfBuffer(bad), false);
  assert.throws(() => parseRtdBuffer(bad, "bad.rtd"), /valid OLE2\/CFBF/i);
});

test("STR parser handles portal frame, tower ranges, continuations, and comments", () => {
  const portal = parseStrText(SAMPLE_PORTAL_STR, "portal.str");
  assert.equal(portal.format, "STR");
  assert.equal(portal.nodes.length, 10);
  assert.equal(portal.members.length, 13);
  assert.equal(portal.supports.length, 4);
  assert.equal(portal.members[0].section, "HEA 240");
  assert.equal(portal.members[1].section, "IPE 300");

  const tower = parseStrText(SAMPLE_TOWER_STR, "tower.str");
  assert.equal(tower.nodes.length, 16);
  assert.equal(tower.members.length, 32);
  assert.equal(tower.supports.length, 4); // PINNED 1 TO 4

  const trickyStr = `
    ' Comment with ; inside
    UNITS : METER KN
    NODES
      1 0 0 0 ; inline comment
      2 4 0 _
        3
    END
    BARS
      1 1 2 PRO=IPE200
    END
    SUPPORTS
      1 FIXED
    END
  `;
  const tricky = parseStrText(trickyStr, "tricky.str");
  assert.equal(tricky.nodes.length, 2);
  assert.equal(tricky.nodes[1].z, 3);
  assert.equal(tricky.members[0].section, "IPE200");
  assert.equal(tricky.supports[0].type, "FIXED");
});

test("DXF parser handles LINE, 3DFACE, LWPOLYLINE, POLYLINE, CIRCLE, and rejects binary DXF", () => {
  const truss = parseDxfText(SAMPLE_TRUSS_DXF, "truss.dxf");
  assert.equal(truss.format, "DXF");
  assert.equal(truss.members.length, 11);
  assert.ok(truss.nodes.length >= 10);

  const mixedDxf = `0
SECTION
2
ENTITIES
0
3DFACE
8
SLAB
10
0
20
0
30
0
11
2
21
0
31
0
12
2
22
2
32
0
13
0
23
2
33
0
0
LWPOLYLINE
8
PERIMETER
70
1
38
5.0
10
0
20
0
10
4
20
0
10
4
20
4
0
CIRCLE
8
COLUMN_ROUND
10
1
20
1
30
0
40
0.5
0
ENDSEC
0
EOF
`;
  const mixed = parseDxfText(mixedDxf, "mixed.dxf");
  assert.equal(mixed.faces.length, 1);
  assert.ok(mixed.members.length >= 4 + 3 + 24);

  assert.throws(() => parseDxfText("AutoCAD Binary DXF\r\n\x1a\0", "bin.dxf"), /Binary DXF/i);
});

test("OBJ parser handles vertices, negative indices, lines, and faces", () => {
  const obj = `
g FrameColumn
v 0 0 0
v 1 0 0
v 1 0 3
v 0 0 3
f 1 2 3 4
l -4 -2
`;
  const parsed = parseObjText(obj, "frame.obj");
  assert.equal(parsed.nodes.length, 4);
  assert.equal(parsed.faces.length, 1);
  assert.equal(parsed.members.length, 5); // 4 face edges + 1 diagonal line
});

test("IFC parser handles LocalPlacement, ExtrudedAreaSolid, and TriangulatedFaceSet", () => {
  const ifc = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
ENDSEC;
DATA;
#1=IFCCARTESIANPOINT((0.,0.,0.));
#2=IFCDIRECTION((0.,0.,1.));
#3=IFCDIRECTION((1.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#1,#2,#3);
#5=IFCLOCALPLACEMENT($,#4);
#6=IFCCARTESIANPOINT((5.,0.,0.));
#7=IFCAXIS2PLACEMENT3D(#6,#2,#3);
#8=IFCLOCALPLACEMENT(#5,#7);
#9=IFCRECTANGLEPROFILEDEF(.AREA.,'COL_300x300',$,0.3,0.3);
#10=IFCEXTRUDEDAREASOLID(#9,#4,#2,4.0);
#11=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#10));
#12=IFCPRODUCTDEFINITIONSHAPE($,$,(#11));
#13=IFCCOLUMN('guid1',$,'C1',$,$,#8,#12,$);
#20=IFCCARTESIANPOINTLIST3D(((0.,0.,4.),(5.,0.,4.),(5.,5.,4.)));
#21=IFCTRIANGULATEDFACESET(#20,$,.T.,((1,2,3)),$);
#22=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#21));
#23=IFCPRODUCTDEFINITIONSHAPE($,$,(#22));
#24=IFCSLAB('guid2',$,'S1',$,$,#5,#23,$);
ENDSEC;
END-ISO-10303-21;
`;
  const parsed = parseIfcText(ifc, "building.ifc");
  assert.equal(parsed.format, "IFC");
  assert.ok(parsed.nodes.length >= 8);
  assert.ok(parsed.faces.length >= 7); // 6 box faces + 1 triangle
  assert.ok(parsed.nodes.some((n) => Math.abs(n.x - 5.15) < 0.01 && Math.abs(n.z - 4.0) < 0.01));
});
