import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

export interface PureApkInput {
  packageName: string;
  appName: string;
  versionCode: number;
  versionName: string;
  orientation: 'portrait' | 'landscape' | 'unspecified';
  fullscreen: boolean;
  iconPngBuffer: Buffer;
  classesDexBuffer: Buffer;
  mainHtmlBuffer: Buffer;
  additionalAssets: { path: string; data: Buffer }[];
}

// ================= 1. ANDROID STRING POOL & BINARY XML (AXML) =================

function align4(n: number): number {
  return (n + 3) & ~3;
}

function encodeUtf16LeLength(len: number): Buffer {
  if (len <= 0x7fff) {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(len, 0);
    return b;
  }
  const b = Buffer.alloc(4);
  b.writeUInt16LE(0x8000 | ((len >> 16) & 0x7fff), 0);
  b.writeUInt16LE(len & 0xffff, 2);
  return b;
}

function buildStringPoolChunk(strings: string[]): Buffer {
  const stringCount = strings.length;
  const headerSize = 28;
  const offsetsSize = stringCount * 4;

  const offsets = Buffer.alloc(offsetsSize);
  const encodedParts: Buffer[] = [];
  let currentOffset = 0;

  for (let i = 0; i < stringCount; i++) {
    offsets.writeUInt32LE(currentOffset, i * 4);
    const str = strings[i] || '';
    const charLen = str.length; // UTF-16 code units
    const lenBuf = encodeUtf16LeLength(charLen);
    const textBuf = Buffer.from(str, 'utf16le');
    const nullBuf = Buffer.from([0x00, 0x00]);
    const entry = Buffer.concat([lenBuf, textBuf, nullBuf]);
    encodedParts.push(entry);
    currentOffset += entry.length;
  }

  const rawDataLen = currentOffset;
  const paddedDataLen = align4(rawDataLen);
  const padBytes = paddedDataLen - rawDataLen;
  if (padBytes > 0) {
    encodedParts.push(Buffer.alloc(padBytes));
  }

  const stringsStart = headerSize + offsetsSize;
  const chunkSize = stringsStart + paddedDataLen;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0x0001, 0); // RES_STRING_POOL_TYPE
  header.writeUInt16LE(headerSize, 2);
  header.writeUInt32LE(chunkSize, 4);
  header.writeUInt32LE(stringCount, 8);
  header.writeUInt32LE(0, 12); // styleCount
  header.writeUInt32LE(0, 16); // flags: UTF-16
  header.writeUInt32LE(stringsStart, 20);
  header.writeUInt32LE(0, 24); // stylesStart

  return Buffer.concat([header, offsets, ...encodedParts]);
}

export function compileAndroidManifestAxml(params: {
  packageName: string;
  versionCode: number;
  versionName: string;
  orientation: 'portrait' | 'landscape' | 'unspecified';
  fullscreen: boolean;
}): Buffer {
  // Resource-mapped attribute names MUST come first and match resourceIds index 0..N-1
  const attrDefs: { name: string; resId: number }[] = [
    { name: 'theme', resId: 0x01010000 },
    { name: 'label', resId: 0x01010001 },
    { name: 'icon', resId: 0x01010002 },
    { name: 'name', resId: 0x01010003 },
    { name: 'exported', resId: 0x01010010 },
    { name: 'screenOrientation', resId: 0x0101001e },
    { name: 'configChanges', resId: 0x0101001f },
    { name: 'minSdkVersion', resId: 0x0101020c },
    { name: 'versionCode', resId: 0x0101021b },
    { name: 'versionName', resId: 0x0101021c },
    { name: 'windowSoftInputMode', resId: 0x0101022b },
    { name: 'targetSdkVersion', resId: 0x01010270 },
    { name: 'maxSdkVersion', resId: 0x01010271 },
    { name: 'allowBackup', resId: 0x01010280 },
    { name: 'hardwareAccelerated', resId: 0x010102d3 },
    { name: 'supportsRtl', resId: 0x010103af },
    { name: 'usesCleartextTraffic', resId: 0x010104ec },
  ];

  const poolStrings = attrDefs.map((a) => a.name);
  const idxMap = new Map<string, number>();
  poolStrings.forEach((s, i) => idxMap.set(s, i));

  const intern = (s: string): number => {
    const existing = idxMap.get(s);
    if (existing !== undefined) return existing;
    const idx = poolStrings.length;
    poolStrings.push(s);
    idxMap.set(s, idx);
    return idx;
  };

  // Pre-intern all strings used in XML tree
  const sAndroidPrefix = intern('android');
  const sAndroidUri = intern('http://schemas.android.com/apk/res/android');
  const sManifest = intern('manifest');
  const sPackage = intern('package');
  const sPackageVal = intern(params.packageName);
  const sVersionNameVal = intern(params.versionName || '1.0.0');
  const sUsesSdk = intern('uses-sdk');
  const sUsesPerm = intern('uses-permission');
  const sPermInternet = intern('android.permission.INTERNET');
  const sPermNetState = intern('android.permission.ACCESS_NETWORK_STATE');
  const sPermWifiState = intern('android.permission.ACCESS_WIFI_STATE');
  const sPermWriteExt = intern('android.permission.WRITE_EXTERNAL_STORAGE');
  const sApplication = intern('application');
  const sActivity = intern('activity');
  const sMainActivity = intern('com.apkconverter.runtime.MainActivity');
  const sIntentFilter = intern('intent-filter');
  const sAction = intern('action');
  const sActionMain = intern('android.intent.action.MAIN');
  const sCategory = intern('category');
  const sCatLauncher = intern('android.intent.category.LAUNCHER');

  const stringPoolChunk = buildStringPoolChunk(poolStrings);

  // Resource Map Chunk (0x0180)
  const resMapChunk = Buffer.alloc(8 + attrDefs.length * 4);
  resMapChunk.writeUInt16LE(0x0180, 0);
  resMapChunk.writeUInt16LE(8, 2);
  resMapChunk.writeUInt32LE(resMapChunk.length, 4);
  attrDefs.forEach((a, i) => {
    resMapChunk.writeUInt32LE(a.resId, 8 + i * 4);
  });

  const chunks: Buffer[] = [stringPoolChunk, resMapChunk];
  let lineNo = 2;

  const pushNs = (type: number, prefixIdx: number, uriIdx: number) => {
    const b = Buffer.alloc(24);
    b.writeUInt16LE(type, 0);
    b.writeUInt16LE(16, 2);
    b.writeUInt32LE(24, 4);
    b.writeUInt32LE(lineNo, 8);
    b.writeUInt32LE(0xffffffff, 12); // comment
    b.writeUInt32LE(prefixIdx, 16);
    b.writeUInt32LE(uriIdx, 20);
    chunks.push(b);
  };

  interface XmlAttr {
    ns: number;
    name: number;
    rawValue: number; // string pool idx or 0xffffffff
    dataType: number;
    data: number;
  }

  const pushStartElem = (nameIdx: number, attrs: XmlAttr[]) => {
    lineNo++;
    const headerSize = 16;
    const extSize = 20;
    const attrSize = 20;
    const totalSize = headerSize + extSize + attrs.length * attrSize;
    const b = Buffer.alloc(totalSize);

    // ResXMLTree_node
    b.writeUInt16LE(0x0102, 0); // RES_XML_START_ELEMENT_TYPE
    b.writeUInt16LE(headerSize, 2);
    b.writeUInt32LE(totalSize, 4);
    b.writeUInt32LE(lineNo, 8);
    b.writeUInt32LE(0xffffffff, 12);

    // ResXMLTree_attrExt
    b.writeUInt32LE(0xffffffff, 16); // ns
    b.writeUInt32LE(nameIdx, 20);
    b.writeUInt16LE(extSize, 24); // attributeStart
    b.writeUInt16LE(attrSize, 26); // attributeSize
    b.writeUInt16LE(attrs.length, 28);
    b.writeUInt16LE(0, 30); // idIndex
    b.writeUInt16LE(0, 32); // classIndex
    b.writeUInt16LE(0, 34); // styleIndex

    let off = 36;
    for (const a of attrs) {
      b.writeUInt32LE(a.ns >>> 0, off);
      b.writeUInt32LE(a.name >>> 0, off + 4);
      b.writeUInt32LE(a.rawValue >>> 0, off + 8);
      b.writeUInt16LE(8, off + 12); // Res_value.size
      b.writeUInt8(0, off + 14); // res0
      b.writeUInt8(a.dataType & 0xff, off + 15);
      b.writeUInt32LE(a.data >>> 0, off + 16);
      off += 20;
    }

    chunks.push(b);
  };

  const pushEndElem = (nameIdx: number) => {
    const b = Buffer.alloc(24);
    b.writeUInt16LE(0x0103, 0); // RES_XML_END_ELEMENT_TYPE
    b.writeUInt16LE(16, 2);
    b.writeUInt32LE(24, 4);
    b.writeUInt32LE(lineNo, 8);
    b.writeUInt32LE(0xffffffff, 12);
    b.writeUInt32LE(0xffffffff, 16); // ns
    b.writeUInt32LE(nameIdx, 20);
    chunks.push(b);
  };

  const A_NS = sAndroidUri;
  const NO_NS = 0xffffffff;
  const TYPE_REF = 0x01;
  const TYPE_STRING = 0x03;
  const TYPE_INT_DEC = 0x10;
  const TYPE_INT_HEX = 0x11;
  const TYPE_INT_BOOL = 0x12;

  const orientationCode =
    params.orientation === 'landscape' ? 0 : params.orientation === 'unspecified' ? -1 : 1;
  const themeResId = params.fullscreen ? 0x01030007 : 0x01030006;

  pushNs(0x0100, sAndroidPrefix, sAndroidUri);

  // <manifest> (attributes sorted by resource ID, non-resource attrs after)
  pushStartElem(sManifest, [
    { ns: A_NS, name: idxMap.get('versionCode')!, rawValue: 0xffffffff, dataType: TYPE_INT_DEC, data: params.versionCode || 1 },
    { ns: A_NS, name: idxMap.get('versionName')!, rawValue: sVersionNameVal, dataType: TYPE_STRING, data: sVersionNameVal },
    { ns: NO_NS, name: sPackage, rawValue: sPackageVal, dataType: TYPE_STRING, data: sPackageVal },
  ]);

  // <uses-sdk />
  pushStartElem(sUsesSdk, [
    { ns: A_NS, name: idxMap.get('minSdkVersion')!, rawValue: 0xffffffff, dataType: TYPE_INT_DEC, data: 21 },
    { ns: A_NS, name: idxMap.get('targetSdkVersion')!, rawValue: 0xffffffff, dataType: TYPE_INT_DEC, data: 34 },
  ]);
  pushEndElem(sUsesSdk);

  // <uses-permission /> x4
  for (const permIdx of [sPermInternet, sPermNetState, sPermWifiState]) {
    pushStartElem(sUsesPerm, [
      { ns: A_NS, name: idxMap.get('name')!, rawValue: permIdx, dataType: TYPE_STRING, data: permIdx },
    ]);
    pushEndElem(sUsesPerm);
  }
  pushStartElem(sUsesPerm, [
    { ns: A_NS, name: idxMap.get('name')!, rawValue: sPermWriteExt, dataType: TYPE_STRING, data: sPermWriteExt },
    { ns: A_NS, name: idxMap.get('maxSdkVersion')!, rawValue: 0xffffffff, dataType: TYPE_INT_DEC, data: 28 },
  ]);
  pushEndElem(sUsesPerm);

  // <application>
  pushStartElem(sApplication, [
    { ns: A_NS, name: idxMap.get('theme')!, rawValue: 0xffffffff, dataType: TYPE_REF, data: themeResId },
    { ns: A_NS, name: idxMap.get('label')!, rawValue: 0xffffffff, dataType: TYPE_REF, data: 0x7f030000 },
    { ns: A_NS, name: idxMap.get('icon')!, rawValue: 0xffffffff, dataType: TYPE_REF, data: 0x7f020000 },
    { ns: A_NS, name: idxMap.get('allowBackup')!, rawValue: 0xffffffff, dataType: TYPE_INT_BOOL, data: 0xffffffff },
    { ns: A_NS, name: idxMap.get('hardwareAccelerated')!, rawValue: 0xffffffff, dataType: TYPE_INT_BOOL, data: 0xffffffff },
    { ns: A_NS, name: idxMap.get('supportsRtl')!, rawValue: 0xffffffff, dataType: TYPE_INT_BOOL, data: 0xffffffff },
    { ns: A_NS, name: idxMap.get('usesCleartextTraffic')!, rawValue: 0xffffffff, dataType: TYPE_INT_BOOL, data: 0xffffffff },
  ]);

  // <activity>
  pushStartElem(sActivity, [
    { ns: A_NS, name: idxMap.get('name')!, rawValue: sMainActivity, dataType: TYPE_STRING, data: sMainActivity },
    { ns: A_NS, name: idxMap.get('exported')!, rawValue: 0xffffffff, dataType: TYPE_INT_BOOL, data: 0xffffffff },
    { ns: A_NS, name: idxMap.get('screenOrientation')!, rawValue: 0xffffffff, dataType: TYPE_INT_DEC, data: orientationCode >>> 0 },
    { ns: A_NS, name: idxMap.get('configChanges')!, rawValue: 0xffffffff, dataType: TYPE_INT_HEX, data: 0x0da0 },
    { ns: A_NS, name: idxMap.get('windowSoftInputMode')!, rawValue: 0xffffffff, dataType: TYPE_INT_HEX, data: 0x10 },
  ]);

  // <intent-filter>
  pushStartElem(sIntentFilter, []);
  pushStartElem(sAction, [
    { ns: A_NS, name: idxMap.get('name')!, rawValue: sActionMain, dataType: TYPE_STRING, data: sActionMain },
  ]);
  pushEndElem(sAction);
  pushStartElem(sCategory, [
    { ns: A_NS, name: idxMap.get('name')!, rawValue: sCatLauncher, dataType: TYPE_STRING, data: sCatLauncher },
  ]);
  pushEndElem(sCategory);
  pushEndElem(sIntentFilter);

  pushEndElem(sActivity);
  pushEndElem(sApplication);
  pushEndElem(sManifest);
  pushNs(0x0101, sAndroidPrefix, sAndroidUri);

  const body = Buffer.concat(chunks);
  const rootHeader = Buffer.alloc(8);
  rootHeader.writeUInt16LE(0x0003, 0); // RES_XML_TYPE
  rootHeader.writeUInt16LE(8, 2);
  rootHeader.writeUInt32LE(8 + body.length, 4);

  return Buffer.concat([rootHeader, body]);
}

// ================= 2. ANDROID RESOURCE TABLE (resources.arsc) =================

function buildDensityConfig(density: number, sdkVersion: number): Buffer {
  // 56-byte ResTable_config
  const cfg = Buffer.alloc(56);
  cfg.writeUInt32LE(56, 0); // size
  cfg.writeUInt16LE(density, 14); // screenType.density (offset 14)
  if (sdkVersion > 0) {
    cfg.writeUInt16LE(sdkVersion, 24); // version.sdkVersion (offset 24)
  }
  return cfg;
}

function buildResTableTypeChunk(params: {
  typeId: number;
  entryCount: number;
  config: Buffer;
  entries: { keyIdx: number; strPoolIdx: number }[];
}): Buffer {
  const headerSize = 20 + params.config.length; // ResTable_type header (20 bytes) + ResTable_config
  const offsetsSize = params.entryCount * 4;
  const entryBuffers: Buffer[] = [];
  const offsetsBuf = Buffer.alloc(offsetsSize);
  let curOff = 0;

  for (let i = 0; i < params.entries.length; i++) {
    offsetsBuf.writeUInt32LE(curOff, i * 4);
    const e = params.entries[i];
    const eb = Buffer.alloc(16); // ResTable_entry (8) + Res_value (8)
    eb.writeUInt16LE(8, 0); // entry size
    eb.writeUInt16LE(0, 2); // flags
    eb.writeUInt32LE(e.keyIdx, 4); // key string index
    eb.writeUInt16LE(8, 8); // Res_value size
    eb.writeUInt8(0, 10); // res0
    eb.writeUInt8(0x03, 11); // dataType = TYPE_STRING
    eb.writeUInt32LE(e.strPoolIdx, 12); // index in global string pool
    entryBuffers.push(eb);
    curOff += 16;
  }

  const entriesStart = headerSize + offsetsSize;
  const chunkSize = entriesStart + curOff;

  const hdr = Buffer.alloc(20);
  hdr.writeUInt16LE(0x0201, 0); // RES_TABLE_TYPE_TYPE
  hdr.writeUInt16LE(headerSize, 2);
  hdr.writeUInt32LE(chunkSize, 4);
  hdr.writeUInt8(params.typeId & 0xff, 8);
  hdr.writeUInt8(0, 9); // res0
  hdr.writeUInt16LE(0, 10); // res1
  hdr.writeUInt32LE(params.entryCount, 12);
  hdr.writeUInt32LE(entriesStart, 16);

  return Buffer.concat([hdr, params.config, offsetsBuf, ...entryBuffers]);
}

function buildTypeSpecChunk(typeId: number, flags: number[]): Buffer {
  const headerSize = 16;
  const b = Buffer.alloc(headerSize + flags.length * 4);
  b.writeUInt16LE(0x0202, 0); // RES_TABLE_TYPE_SPEC_TYPE
  b.writeUInt16LE(headerSize, 2);
  b.writeUInt32LE(b.length, 4);
  b.writeUInt8(typeId & 0xff, 8);
  b.writeUInt8(0, 9);
  b.writeUInt16LE(0, 10);
  b.writeUInt32LE(flags.length, 12);
  flags.forEach((f, i) => b.writeUInt32LE(f >>> 0, headerSize + i * 4));
  return b;
}

export function compileResourcesArsc(packageName: string, appName: string): Buffer {
  const globalPool = buildStringPoolChunk([
    'res/drawable-mdpi-v4/ic_launcher.png',
    'res/drawable-hdpi-v4/ic_launcher.png',
    'res/drawable-xxhdpi-v4/ic_launcher.png',
    appName,
  ]);

  // Type strings: 1-based type IDs -> 1=attr, 2=drawable, 3=string
  const typeStringsPool = buildStringPoolChunk(['attr', 'drawable', 'string']);
  const keyStringsPool = buildStringPoolChunk(['ic_launcher', 'app_name']);

  // Type 2: drawable (0x7f020000)
  const drawableSpec = buildTypeSpecChunk(2, [0x00000100]);
  const drawableMdpi = buildResTableTypeChunk({
    typeId: 2,
    entryCount: 1,
    config: buildDensityConfig(160, 4),
    entries: [{ keyIdx: 0, strPoolIdx: 0 }],
  });
  const drawableHdpi = buildResTableTypeChunk({
    typeId: 2,
    entryCount: 1,
    config: buildDensityConfig(240, 4),
    entries: [{ keyIdx: 0, strPoolIdx: 1 }],
  });
  const drawableXxhdpi = buildResTableTypeChunk({
    typeId: 2,
    entryCount: 1,
    config: buildDensityConfig(480, 4),
    entries: [{ keyIdx: 0, strPoolIdx: 2 }],
  });

  // Type 3: string (0x7f030000)
  const stringSpec = buildTypeSpecChunk(3, [0x00000000]);
  const stringDefault = buildResTableTypeChunk({
    typeId: 3,
    entryCount: 1,
    config: buildDensityConfig(0, 0),
    entries: [{ keyIdx: 1, strPoolIdx: 3 }],
  });

  const pkgBody = Buffer.concat([
    typeStringsPool,
    keyStringsPool,
    drawableSpec,
    drawableMdpi,
    drawableHdpi,
    drawableXxhdpi,
    stringSpec,
    stringDefault,
  ]);

  const pkgHeaderSize = 288;
  const pkgHdr = Buffer.alloc(pkgHeaderSize);
  pkgHdr.writeUInt16LE(0x0200, 0); // RES_TABLE_PACKAGE_TYPE
  pkgHdr.writeUInt16LE(pkgHeaderSize, 2);
  pkgHdr.writeUInt32LE(pkgHeaderSize + pkgBody.length, 4);
  pkgHdr.writeUInt32LE(0x7f, 8); // package ID 0x7f

  // Write package name as 128 UTF-16LE chars at offset 12 (256 bytes)
  const nameBuf = Buffer.from(packageName.slice(0, 127), 'utf16le');
  nameBuf.copy(pkgHdr, 12);

  pkgHdr.writeUInt32LE(pkgHeaderSize, 268); // typeStrings offset
  pkgHdr.writeUInt32LE(0, 272); // lastPublicType
  pkgHdr.writeUInt32LE(pkgHeaderSize + typeStringsPool.length, 276); // keyStrings offset
  pkgHdr.writeUInt32LE(0, 280); // lastPublicKey
  pkgHdr.writeUInt32LE(0, 284); // typeIdOffset

  const pkgChunk = Buffer.concat([pkgHdr, pkgBody]);

  const tableHeaderSize = 12;
  const totalSize = tableHeaderSize + globalPool.length + pkgChunk.length;
  const tableHdr = Buffer.alloc(tableHeaderSize);
  tableHdr.writeUInt16LE(0x0002, 0); // RES_TABLE_TYPE
  tableHdr.writeUInt16LE(tableHeaderSize, 2);
  tableHdr.writeUInt32LE(totalSize, 4);
  tableHdr.writeUInt32LE(1, 8); // packageCount

  return Buffer.concat([tableHdr, globalPool, pkgChunk]);
}

// ================= 3. PURE-NODE X.509 CERT & PKCS#7 / CMS SIGNED DATA =================

const SIGNING_KEY_FILE = path.resolve(process.cwd(), 'temp', 'pure_debug_signing.json');

interface SigningIdentity {
  privateKeyPem: string;
  certDer: Buffer;
}

function derLen(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
}

function derSeq(...parts: Buffer[]): Buffer {
  return derTag(0x30, ...parts);
}

function derSet(...parts: Buffer[]): Buffer {
  return derTag(0x31, ...parts);
}

function derInt(buf: Buffer): Buffer {
  let b = buf;
  while (b.length > 1 && b[0] === 0 && (b[1] & 0x80) === 0) {
    b = b.subarray(1);
  }
  if (b.length === 0) b = Buffer.from([0]);
  if (b[0] & 0x80) {
    b = Buffer.concat([Buffer.from([0x00]), b]);
  }
  return derTag(0x02, b);
}

function derSmallInt(n: number): Buffer {
  if (n === 0) return derTag(0x02, Buffer.from([0]));
  const bytes: number[] = [];
  let v = n;
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v >>= 8;
  }
  return derInt(Buffer.from(bytes));
}

function derOid(oid: string): Buffer {
  const nums = oid.split('.').map(Number);
  const out: number[] = [nums[0] * 40 + nums[1]];
  for (let i = 2; i < nums.length; i++) {
    let val = nums[i];
    const parts = [val & 0x7f];
    val >>>= 7;
    while (val > 0) {
      parts.unshift((val & 0x7f) | 0x80);
      val >>>= 7;
    }
    out.push(...parts);
  }
  return derTag(0x06, Buffer.from(out));
}

function derBitString(buf: Buffer): Buffer {
  return derTag(0x03, Buffer.from([0x00]), buf);
}

function derOctetString(buf: Buffer): Buffer {
  return derTag(0x04, buf);
}

function derUtf8(str: string): Buffer {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derPrintable(str: string): Buffer {
  return derTag(0x13, Buffer.from(str, 'ascii'));
}

function derGenTime(date: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, '0');
  const s =
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return derTag(0x18, Buffer.from(s, 'ascii'));
}

function buildSelfSignedX509Cert(privateKeyPem: string, spkiDer: Buffer): Buffer {
  // OIDs
  const oidSha256WithRsa = derOid('1.2.840.113549.1.1.11');
  const algId = derSeq(oidSha256WithRsa, derTag(0x05));

  const rdnName = derSeq(
    derSet(derSeq(derOid('2.5.4.3'), derUtf8('Android Debug'))), // CN
    derSet(derSeq(derOid('2.5.4.10'), derUtf8('Android'))),      // O
    derSet(derSeq(derOid('2.5.4.6'), derPrintable('US')))        // C
  );

  const notBefore = derGenTime(new Date('2024-01-01T00:00:00Z'));
  const notAfter = derGenTime(new Date('2052-01-01T00:00:00Z'));
  const validity = derSeq(notBefore, notAfter);

  const serial = derInt(Buffer.from([0x41, 0x70, 0x6b, 0x53, 0x69, 0x67, 0x01]));
  const version = derTag(0xa0, derSmallInt(2)); // v3

  const tbsCertificate = derSeq(version, serial, algId, rdnName, validity, rdnName, spkiDer);
  const sig = crypto.sign('sha256', tbsCertificate, privateKeyPem);

  return derSeq(tbsCertificate, algId, derBitString(sig));
}

function getOrCreateSigningIdentity(): SigningIdentity {
  try {
    if (fs.existsSync(SIGNING_KEY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SIGNING_KEY_FILE, 'utf8'));
      if (parsed.privateKeyPem && parsed.certDerBase64) {
        return {
          privateKeyPem: parsed.privateKeyPem,
          certDer: Buffer.from(parsed.certDerBase64, 'base64'),
        };
      }
    }
  } catch {}

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const certDer = buildSelfSignedX509Cert(privateKey, publicKey as Buffer);
  try {
    const dir = path.dirname(SIGNING_KEY_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      SIGNING_KEY_FILE,
      JSON.stringify({ privateKeyPem: privateKey, certDerBase64: certDer.toString('base64') })
    );
  } catch {}

  return { privateKeyPem: privateKey, certDer };
}

function buildPkcs7SignatureBlock(sfBytes: Buffer, identity: SigningIdentity): Buffer {
  // Extract Issuer & Serial from certDer -> TBS -> version, serial, algId, issuer
  // Since we built it deterministically, parse TBS minimally or reconstruct matching Issuer+Serial:
  const oidSha256 = derSeq(derOid('2.5.14.11')); // wrong OID! SHA-256 is 2.16.840.1.101.3.4.2.1
  void oidSha256;
  const sha256AlgId = derSeq(derOid('2.16.840.1.101.3.4.2.1'), derTag(0x05));
  const rsaAlgId = derSeq(derOid('1.2.840.113549.1.1.1'), derTag(0x05));

  // Parse issuer & serial directly from certDer TBS so any cached cert works too
  const { issuerDer, serialDer } = extractIssuerAndSerialFromCert(identity.certDer);
  const issuerAndSerial = derSeq(issuerDer, serialDer);

  const signature = crypto.sign('sha256', sfBytes, identity.privateKeyPem);

  const signerInfo = derSeq(
    derSmallInt(1), // version 1
    issuerAndSerial,
    sha256AlgId,
    rsaAlgId,
    derOctetString(signature)
  );

  const contentInfoData = derSeq(derOid('1.2.840.113549.1.7.1')); // id-data (detached content)
  const signedData = derSeq(
    derSmallInt(1), // version 1
    derSet(sha256AlgId), // digestAlgorithms
    contentInfoData, // encapContentInfo
    derTag(0xa0, identity.certDer), // certificates [0] IMPLICIT
    derSet(signerInfo) // signerInfos
  );

  return derSeq(
    derOid('1.2.840.113549.1.7.2'), // id-signedData
    derTag(0xa0, signedData)
  );
}

function readDerTlv(buf: Buffer, offset: number): { tag: number; headerLen: number; bodyStart: number; bodyLen: number; totalLen: number } {
  const tag = buf[offset];
  let lenByte = buf[offset + 1];
  let headerLen = 2;
  let bodyLen = lenByte;
  if (lenByte & 0x80) {
    const numBytes = lenByte & 0x7f;
    bodyLen = 0;
    for (let i = 0; i < numBytes; i++) {
      bodyLen = (bodyLen << 8) | buf[offset + 2 + i];
    }
    headerLen = 2 + numBytes;
  }
  return {
    tag,
    headerLen,
    bodyStart: offset + headerLen,
    bodyLen,
    totalLen: headerLen + bodyLen,
  };
}

function extractIssuerAndSerialFromCert(certDer: Buffer): { issuerDer: Buffer; serialDer: Buffer } {
  const outer = readDerTlv(certDer, 0);
  const tbs = readDerTlv(certDer, outer.bodyStart);
  let pos = tbs.bodyStart;
  const first = readDerTlv(certDer, pos);
  if (first.tag === 0xa0) {
    pos += first.totalLen; // skip version [0]
  }
  const serialTlv = readDerTlv(certDer, pos);
  const serialDer = certDer.subarray(pos, pos + serialTlv.totalLen);
  pos += serialTlv.totalLen;
  const sigAlgTlv = readDerTlv(certDer, pos);
  pos += sigAlgTlv.totalLen;
  const issuerTlv = readDerTlv(certDer, pos);
  const issuerDer = certDer.subarray(pos, pos + issuerTlv.totalLen);
  return { issuerDer, serialDer };
}

// ================= 4. ZIP WRITER (4-BYTE ZIPALIGN) + APK V2 SIGNER =================

interface ZipEntryInput {
  name: string;
  data: Buffer;
  compress: boolean;
}

function crc32(buf: Buffer): number {
  return zlib.crc32(buf) >>> 0;
}

function buildAlignedZipWithV2Signature(entries: ZipEntryInput[], identity: SigningIdentity): Buffer {
  const localParts: Buffer[] = [];
  const cdRecords: {
    nameBuf: Buffer;
    method: number;
    crc: number;
    compSize: number;
    uncompSize: number;
    localHeaderOffset: number;
  }[] = [];

  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const isCompressed = e.compress;
    const method = isCompressed ? 8 : 0;
    const rawData = e.data;
    const payload = isCompressed ? zlib.deflateRawSync(rawData, { level: 9 }) : rawData;
    const entryCrc = crc32(rawData);

    // 4-byte ZipAlign for uncompressed entries (e.g. resources.arsc, ic_launcher.png)
    let extraBuf: Buffer = Buffer.alloc(0);
    if (!isCompressed) {
      const dataStartWithoutExtra = offset + 30 + nameBuf.length;
      const remainder = dataStartWithoutExtra % 4;
      if (remainder !== 0) {
        extraBuf = Buffer.alloc(4 - remainder);
      }
    }

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0x5421, 12); // mod date
    lfh.writeUInt32LE(entryCrc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(extraBuf.length, 28);

    cdRecords.push({
      nameBuf,
      method,
      crc: entryCrc,
      compSize: payload.length,
      uncompSize: rawData.length,
      localHeaderOffset: offset,
    });

    const entryChunk = Buffer.concat([lfh, nameBuf, extraBuf, payload]);
    localParts.push(entryChunk);
    offset += entryChunk.length;
  }

  const contentsSection = Buffer.concat(localParts);

  const cdParts: Buffer[] = [];
  for (const r of cdRecords) {
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cd.writeUInt16LE(r.method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x5421, 14);
    cd.writeUInt32LE(r.crc, 16);
    cd.writeUInt32LE(r.compSize, 20);
    cd.writeUInt32LE(r.uncompSize, 24);
    cd.writeUInt16LE(r.nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra len
    cd.writeUInt16LE(0, 32); // comment len
    cd.writeUInt16LE(0, 34); // disk start
    cd.writeUInt16LE(0, 36); // internal attrs
    cd.writeUInt32LE(0, 38); // external attrs
    cd.writeUInt32LE(r.localHeaderOffset, 42);
    cdParts.push(cd, r.nameBuf);
  }
  const cdSection = Buffer.concat(cdParts);

  const buildEocd = (cdOffset: number): Buffer => {
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(cdRecords.length, 8);
    eocd.writeUInt16LE(cdRecords.length, 10);
    eocd.writeUInt32LE(cdSection.length, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    eocd.writeUInt16LE(0, 20);
    return eocd;
  };

  // Compute APK Signature Scheme v2 digest over 1MB chunks of [contents, CD, EOCD-with-patched-cdOffset]
  const tempEocd = buildEocd(contentsSection.length);
  const v2Digest = computeApkV2ContentDigest([contentsSection, cdSection, tempEocd]);

  // Build v2 SignedData
  const sigAlgId = 0x0103; // RSA_PKCS1_V1_5_WITH_SHA256
  const lp = (b: Buffer): Buffer => {
    const l = Buffer.alloc(4);
    l.writeUInt32LE(b.length, 0);
    return Buffer.concat([l, b]);
  };
  const digestEntry = lp(
    Buffer.concat([
      (() => {
        const b = Buffer.alloc(4);
        b.writeUInt32LE(sigAlgId, 0);
        return b;
      })(),
      lp(v2Digest),
    ])
  );
  const digestsSeq = lp(digestEntry);
  const certsSeq = lp(lp(identity.certDer));
  const attrsSeq = lp(Buffer.alloc(0));

  const signedData = Buffer.concat([digestsSeq, certsSeq, attrsSeq]);
  const signatureBytes = crypto.sign('sha256', signedData, identity.privateKeyPem);

  const algBuf = Buffer.alloc(4);
  algBuf.writeUInt32LE(sigAlgId, 0);
  const sigEntry = lp(Buffer.concat([algBuf, lp(signatureBytes)]));
  const signaturesSeq = lp(sigEntry);

  const spkiDer = crypto.createPublicKey(identity.privateKeyPem).export({ type: 'spki', format: 'der' }) as Buffer;
  const signerValid = lp(Buffer.concat([lp(signedData), signaturesSeq, lp(spkiDer)]));
  const signersSeq = lp(signerValid);

  // Pair: 8-byte uint64 size + 4-byte uint32 id (0x7109871a) + signersSeq
  const pairLen = 4 + signersSeq.length;
  const pairHdr = Buffer.alloc(12);
  pairHdr.writeBigUInt64LE(BigInt(pairLen), 0);
  pairHdr.writeUInt32LE(0x7109871a, 8);
  const v2Pair = Buffer.concat([pairHdr, signersSeq]);

  // APK Signing Block: 8-byte size1 + pairs + 8-byte size2 + 16-byte magic ("APK Sig Block 42")
  const blockBodySize = v2Pair.length + 8 + 16;
  const size1Buf = Buffer.alloc(8);
  size1Buf.writeBigUInt64LE(BigInt(blockBodySize), 0);
  const size2Buf = Buffer.alloc(8);
  size2Buf.writeBigUInt64LE(BigInt(blockBodySize), 0);
  const magicBuf = Buffer.from('APK Sig Block 42', 'ascii');
  const apkSigBlock = Buffer.concat([size1Buf, v2Pair, size2Buf, magicBuf]);

  const finalCdOffset = contentsSection.length + apkSigBlock.length;
  const finalEocd = buildEocd(finalCdOffset);

  return Buffer.concat([contentsSection, apkSigBlock, cdSection, finalEocd]);
}

function computeApkV2ContentDigest(sections: Buffer[]): Buffer {
  const CHUNK_SIZE = 1024 * 1024;
  const chunkDigests: Buffer[] = [];

  for (const section of sections) {
    if (section.length === 0) continue;
    for (let off = 0; off < section.length; off += CHUNK_SIZE) {
      const slice = section.subarray(off, Math.min(off + CHUNK_SIZE, section.length));
      const hdr = Buffer.alloc(5);
      hdr[0] = 0xa5;
      hdr.writeUInt32LE(slice.length, 1);
      const digest = crypto.createHash('sha256').update(hdr).update(slice).digest();
      chunkDigests.push(digest);
    }
  }

  const topHdr = Buffer.alloc(5);
  topHdr[0] = 0x5a;
  topHdr.writeUInt32LE(chunkDigests.length, 1);
  const topHasher = crypto.createHash('sha256').update(topHdr);
  for (const d of chunkDigests) {
    topHasher.update(d);
  }
  return topHasher.digest();
}

// ================= 5. COMPLETE PURE-NODE APK BUILDER =================

export function buildApkPureNode(input: PureApkInput): Buffer {
  const manifestBin = compileAndroidManifestAxml({
    packageName: input.packageName,
    versionCode: input.versionCode,
    versionName: input.versionName,
    orientation: input.orientation,
    fullscreen: input.fullscreen,
  });

  const arscBin = compileResourcesArsc(input.packageName, input.appName);

  const baseEntries: ZipEntryInput[] = [
    { name: 'AndroidManifest.xml', data: manifestBin, compress: true },
    { name: 'assets/index.html', data: input.mainHtmlBuffer, compress: true },
    { name: 'assets/main.html', data: input.mainHtmlBuffer, compress: true },
    ...input.additionalAssets.map((a) => ({
      name: a.path.replace(/\\/g, '/'),
      data: a.data,
      compress: !/\.(png|jpg|jpeg|gif|webp|mp4|mp3|wav)$/i.test(a.path),
    })),
    { name: 'res/drawable-mdpi-v4/ic_launcher.png', data: input.iconPngBuffer, compress: false },
    { name: 'res/drawable-hdpi-v4/ic_launcher.png', data: input.iconPngBuffer, compress: false },
    { name: 'res/drawable-xxhdpi-v4/ic_launcher.png', data: input.iconPngBuffer, compress: false },
    { name: 'resources.arsc', data: arscBin, compress: false },
    { name: 'classes.dex', data: input.classesDexBuffer, compress: true },
  ];

  // v1 JAR Signing: MANIFEST.MF, CERT.SF, CERT.RSA
  let manifestText = 'Manifest-Version: 1.0\r\nCreated-By: 1.0 (APK Converter Studio)\r\n\r\n';
  let sfSectionsText = '';

  for (const entry of baseEntries) {
    const sha256B64 = crypto.createHash('sha256').update(entry.data).digest('base64');
    const mfSection = `Name: ${entry.name}\r\nSHA-256-Digest: ${sha256B64}\r\n\r\n`;
    manifestText += mfSection;

    const sfEntryHash = crypto.createHash('sha256').update(Buffer.from(mfSection, 'utf8')).digest('base64');
    sfSectionsText += `Name: ${entry.name}\r\nSHA-256-Digest: ${sfEntryHash}\r\n\r\n`;
  }

  const manifestBuf = Buffer.from(manifestText, 'utf8');
  const manifestDigestB64 = crypto.createHash('sha256').update(manifestBuf).digest('base64');
  const sfHeader =
    `Signature-Version: 1.0\r\n` +
    `Created-By: 1.0 (APK Converter Studio)\r\n` +
    `SHA-256-Digest-Manifest: ${manifestDigestB64}\r\n` +
    `X-Android-APK-Signed: 2\r\n\r\n`;
  const sfBuf = Buffer.from(sfHeader + sfSectionsText, 'utf8');

  const identity = getOrCreateSigningIdentity();
  const rsaBlock = buildPkcs7SignatureBlock(sfBuf, identity);

  const allEntries: ZipEntryInput[] = [
    ...baseEntries,
    { name: 'META-INF/CERT.SF', data: sfBuf, compress: true },
    { name: 'META-INF/CERT.RSA', data: rsaBlock, compress: true },
    { name: 'META-INF/MANIFEST.MF', data: manifestBuf, compress: true },
  ];

  return buildAlignedZipWithV2Signature(allEntries, identity);
}
