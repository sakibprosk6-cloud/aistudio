import AdmZip from 'adm-zip';
import JSZip from 'jszip';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type ApkFileCategory =
  | 'manifest'
  | 'dex'
  | 'decoded'
  | 'xml'
  | 'code'
  | 'resources'
  | 'assets'
  | 'meta'
  | 'other';

export interface ExtractedApkFileEntry {
  path: string;
  name: string;
  category: ApkFileCategory;
  compressedSize: number;
  uncompressedSize: number;
  sizeFormatted: string;
  isBinary: boolean;
  isAxml: boolean;
  isDex: boolean;
  isViewableText: boolean;
  decodedPath?: string;
}

export interface DexInspectionSummary {
  fileName: string;
  version: string;
  fileSize: number;
  fileSizeFormatted: string;
  stringCount: number;
  typeCount: number;
  methodCount: number;
  classCount: number;
  sampleClasses: string[];
  sampleStrings: string[];
  reportText: string;
  classesJavaText: string;
  methodsFieldsText: string;
  stringsUrlsText: string;
}

export interface ApkManifestMetadata {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: string;
  minSdk: string;
  targetSdk: string;
  permissions: string[];
  activities: string[];
  services: string[];
  receivers: string[];
}

export interface ApkExtractionSession {
  id: string;
  originalApkName: string;
  apkBaseName: string;
  zipFileName: string;
  apkSize: number;
  apkSizeFormatted: string;
  sha256: string;
  createdAt: string;
  totalFiles: number;
  counts: {
    manifest: number;
    dex: number;
    decoded: number;
    xml: number;
    code: number;
    assets: number;
    resources: number;
    meta: number;
    other: number;
  };
  metadata: ApkManifestMetadata;
  manifestXml: string;
  dexSummaries: DexInspectionSummary[];
  arscStringsPreview: string;
  files: ExtractedApkFileEntry[];
  decodedTexts: Map<string, string>;
  rawEntries: Map<string, Buffer>;
  zipBuffer: Buffer;
  zipDiskPath?: string;
  zipSizeFormatted: string;
}

export const apkExtractsMap = new Map<string, ApkExtractionSession>();

const MAX_STORED_EXTRACTS = 15;
const EXTRACT_CACHE_DIR = path.resolve(process.cwd(), 'temp', 'extracts');

function ensureCacheDir() {
  if (!fs.existsSync(EXTRACT_CACHE_DIR)) {
    fs.mkdirSync(EXTRACT_CACHE_DIR, { recursive: true });
  }
}

function pruneOldDiskExtracts() {
  try {
    ensureCacheDir();
    const dirs = fs
      .readdirSync(EXTRACT_CACHE_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => ({
        name: d.name,
        fullPath: path.join(EXTRACT_CACHE_DIR, d.name),
        mtimeMs: fs.statSync(path.join(EXTRACT_CACHE_DIR, d.name)).mtimeMs,
      }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const stale of dirs.slice(MAX_STORED_EXTRACTS)) {
      fs.rmSync(stale.fullPath, { recursive: true, force: true });
    }
  } catch {}
}

export function resolvePersistedExtractZip(
  extractId: string
): { zipFileName: string; zipBuffer: Buffer } | null {
  const inMem = apkExtractsMap.get(extractId);
  if (inMem && inMem.zipBuffer && inMem.zipBuffer.length > 0) {
    return { zipFileName: inMem.zipFileName, zipBuffer: inMem.zipBuffer };
  }

  try {
    const safeId = path.basename(extractId);
    const metaPath = path.join(EXTRACT_CACHE_DIR, safeId, 'meta.json');
    const zipPath = path.join(EXTRACT_CACHE_DIR, safeId, 'archive.zip');
    if (fs.existsSync(zipPath)) {
      let zipFileName = `${safeId}-code.zip`;
      if (fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (meta?.zipFileName) zipFileName = meta.zipFileName;
      }
      return {
        zipFileName,
        zipBuffer: fs.readFileSync(zipPath),
      };
    }
  } catch {}

  return null;
}

export async function resolvePersistedExtractEntry(
  extractId: string,
  entryPath: string
): Promise<{ buffer: Buffer; isText: boolean } | null> {
  const inMem = apkExtractsMap.get(extractId);
  if (inMem) {
    const rawBuf = inMem.rawEntries.get(entryPath);
    const decodedText = inMem.decodedTexts.get(entryPath);
    if (decodedText !== undefined) {
      return { buffer: Buffer.from(decodedText, 'utf8'), isText: true };
    }
    if (rawBuf) {
      return { buffer: rawBuf, isText: false };
    }
    return null;
  }

  const persisted = resolvePersistedExtractZip(extractId);
  if (!persisted) return null;

  try {
    const zip = await JSZip.loadAsync(persisted.zipBuffer);
    const entry = zip.file(entryPath);
    if (!entry) return null;
    const buffer = await entry.async('nodebuffer');
    const lower = entryPath.toLowerCase();
    const isText =
      lower.startsWith('decoded_code/') ||
      /\.(xml|txt|json|java|kt|js|ts|html|htm|css|md|gradle|pro|properties|mf|sf)$/i.test(lower);
    return { buffer, isText };
  } catch {
    return null;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeXmlAttr(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXmlText(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const ANDROID_ATTR_ID_NAMES: Record<number, string> = {
  0x01010000: 'theme',
  0x01010001: 'label',
  0x01010002: 'icon',
  0x01010003: 'name',
  0x01010006: 'permission',
  0x0101000f: 'exported',
  0x01010010: 'enabled',
  0x0101001b: 'screenOrientation',
  0x0101001e: 'launchMode',
  0x01010025: 'configChanges',
  0x0101020c: 'minSdkVersion',
  0x0101021b: 'versionCode',
  0x0101021c: 'versionName',
  0x01010270: 'targetSdkVersion',
  0x01010280: 'allowBackup',
  0x010104f3: 'usesCleartextTraffic',
  0x01010572: 'compileSdkVersion',
};

function readResStringPool(buf: Buffer, chunkOffset: number, chunkSize: number): string[] {
  if (chunkOffset + 28 > buf.length || chunkOffset + chunkSize > buf.length) {
    return [];
  }

  const headerSize = buf.readUInt16LE(chunkOffset + 2);
  const stringCount = buf.readUInt32LE(chunkOffset + 8);
  const flags = buf.readUInt32LE(chunkOffset + 16);
  const stringsStart = buf.readUInt32LE(chunkOffset + 20);
  const isUtf8 = (flags & 0x00000100) !== 0;

  const offsetsTableStart = chunkOffset + headerSize;
  const dataStart = chunkOffset + stringsStart;
  const strings: string[] = [];

  for (let i = 0; i < stringCount; i++) {
    const idxPos = offsetsTableStart + i * 4;
    if (idxPos + 4 > buf.length) break;
    const strRelOffset = buf.readUInt32LE(idxPos);
    let pos = dataStart + strRelOffset;
    if (pos >= chunkOffset + chunkSize || pos >= buf.length) {
      strings.push('');
      continue;
    }

    try {
      if (isUtf8) {
        let u16len = buf[pos++];
        if ((u16len & 0x80) !== 0 && pos < buf.length) {
          pos++;
        }
        let u8len = buf[pos++];
        if ((u8len & 0x80) !== 0 && pos < buf.length) {
          u8len = ((u8len & 0x7f) << 8) | buf[pos++];
        }
        const end = Math.min(pos + u8len, buf.length);
        strings.push(buf.subarray(pos, end).toString('utf8'));
      } else {
        if (pos + 2 > buf.length) {
          strings.push('');
          continue;
        }
        let u16len = buf.readUInt16LE(pos);
        pos += 2;
        if ((u16len & 0x8000) !== 0 && pos + 2 <= buf.length) {
          u16len = ((u16len & 0x7fff) << 16) | buf.readUInt16LE(pos);
          pos += 2;
        }
        const byteLen = u16len * 2;
        const end = Math.min(pos + byteLen, buf.length);
        strings.push(buf.subarray(pos, end).toString('utf16le'));
      }
    } catch {
      strings.push('');
    }
  }

  return strings;
}

function formatAxmlTypedValue(
  type: number,
  data: number,
  rawStrIdx: number,
  strings: string[]
): string {
  if (type === 0x03) {
    if (rawStrIdx >= 0 && rawStrIdx < strings.length) return strings[rawStrIdx];
    if (data >= 0 && data < strings.length) return strings[data];
    return '';
  }
  if (type === 0x01) {
    if (data === 0) return '@null';
    if ((data >>> 24) === 0x01) {
      return `@android:0x${data.toString(16)}`;
    }
    return `@0x${(data >>> 0).toString(16).padStart(8, '0')}`;
  }
  if (type === 0x02) {
    return `?0x${(data >>> 0).toString(16).padStart(8, '0')}`;
  }
  if (type === 0x04) {
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(data >>> 0, 0);
    const f = b.readFloatLE(0);
    return Number.isInteger(f) ? String(f) : f.toFixed(2);
  }
  if (type === 0x05) {
    const units = ['px', 'dp', 'sp', 'pt', 'in', 'mm'];
    const unit = units[data & 0x0f] || 'px';
    const mantissa = data >> 8;
    return `${mantissa}${unit}`;
  }
  if (type === 0x06) {
    const unit = (data & 0x0f) === 0 ? '%' : '%p';
    const val = ((data >>> 8) / 0x800000) * 100;
    return `${val.toFixed(1)}${unit}`;
  }
  if (type === 0x10) {
    return String(data | 0);
  }
  if (type === 0x11) {
    return `0x${(data >>> 0).toString(16)}`;
  }
  if (type === 0x12) {
    return data !== 0 ? 'true' : 'false';
  }
  if (type >= 0x1c && type <= 0x1f) {
    return `#${(data >>> 0).toString(16).padStart(8, '0')}`;
  }
  if (rawStrIdx >= 0 && rawStrIdx < strings.length) {
    return strings[rawStrIdx];
  }
  return `0x${(data >>> 0).toString(16)}`;
}

export function isBinaryAxml(buf: Buffer): boolean {
  return buf.length >= 8 && buf.readUInt16LE(0) === 0x0003;
}

export function decodeAxmlToText(buf: Buffer): string {
  if (!isBinaryAxml(buf)) {
    const asText = buf.toString('utf8');
    if (asText.trimStart().startsWith('<')) return asText;
    return `<!-- Binary XML could not be parsed as AXML (${buf.length} bytes) -->`;
  }

  let offset = buf.readUInt16LE(2);
  const fileSize = Math.min(buf.readUInt32LE(4), buf.length);

  let strings: string[] = [];
  let resourceMap: number[] = [];
  const nsUriToPrefix = new Map<string, string>();
  const pendingNsDeclarations: Array<{ prefix: string; uri: string }> = [];
  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  let indentLevel = 0;

  const getStr = (idx: number): string => {
    if (idx < 0 || idx === 0xffffffff || idx >= strings.length) return '';
    return strings[idx] || '';
  };

  while (offset + 8 <= fileSize) {
    const chunkType = buf.readUInt16LE(offset);
    const headerSize = buf.readUInt16LE(offset + 2);
    const chunkSize = buf.readUInt32LE(offset + 4);

    if (chunkSize < 8 || offset + chunkSize > buf.length) break;

    if (chunkType === 0x0001) {
      strings = readResStringPool(buf, offset, chunkSize);
    } else if (chunkType === 0x0180) {
      resourceMap = [];
      for (let p = offset + headerSize; p + 4 <= offset + chunkSize; p += 4) {
        resourceMap.push(buf.readUInt32LE(p));
      }
    } else if (chunkType === 0x0100) {
      if (offset + headerSize + 8 <= buf.length) {
        const prefixIdx = buf.readInt32LE(offset + headerSize);
        const uriIdx = buf.readInt32LE(offset + headerSize + 4);
        const prefix = getStr(prefixIdx) || 'android';
        const uri = getStr(uriIdx);
        if (uri) {
          nsUriToPrefix.set(uri, prefix);
          pendingNsDeclarations.push({ prefix, uri });
        }
      }
    } else if (chunkType === 0x0102) {
      if (offset + headerSize + 20 <= buf.length) {
        const nsIdx = buf.readInt32LE(offset + headerSize);
        const nameIdx = buf.readInt32LE(offset + headerSize + 4);
        const attrStart = buf.readUInt16LE(offset + headerSize + 8);
        const attrSize = buf.readUInt16LE(offset + headerSize + 10) || 20;
        const attrCount = buf.readUInt16LE(offset + headerSize + 12);

        const tagNs = getStr(nsIdx);
        const tagPrefix = tagNs ? nsUriToPrefix.get(tagNs) : undefined;
        const tagName = getStr(nameIdx) || 'unknown';
        const fullTagName = tagPrefix ? `${tagPrefix}:${tagName}` : tagName;

        const attrs: string[] = [];
        while (pendingNsDeclarations.length > 0) {
          const ns = pendingNsDeclarations.shift()!;
          attrs.push(`xmlns:${ns.prefix}="${escapeXmlAttr(ns.uri)}"`);
        }

        const attrTableOffset = offset + headerSize + attrStart;
        for (let a = 0; a < attrCount; a++) {
          const aOff = attrTableOffset + a * attrSize;
          if (aOff + 20 > offset + chunkSize || aOff + 20 > buf.length) break;

          const aNsIdx = buf.readInt32LE(aOff);
          const aNameIdx = buf.readInt32LE(aOff + 4);
          const aRawStrIdx = buf.readInt32LE(aOff + 8);
          const aType = buf[aOff + 15];
          const aData = buf.readInt32LE(aOff + 16);

          const aNs = getStr(aNsIdx);
          const aPrefix = aNs
            ? nsUriToPrefix.get(aNs) || (aNs.includes('android') ? 'android' : undefined)
            : undefined;

          let aName = getStr(aNameIdx);
          if (!aName && aNameIdx >= 0 && aNameIdx < resourceMap.length) {
            const resId = resourceMap[aNameIdx];
            aName = ANDROID_ATTR_ID_NAMES[resId] || `attr_${resId.toString(16)}`;
          }
          if (!aName) aName = `attr_${a}`;

          const fullAttrName = aPrefix ? `${aPrefix}:${aName}` : aName;
          const attrValue = formatAxmlTypedValue(aType, aData, aRawStrIdx, strings);
          attrs.push(`${fullAttrName}="${escapeXmlAttr(attrValue)}"`);
        }

        const pad = '  '.repeat(indentLevel);
        if (attrs.length === 0) {
          lines.push(`${pad}<${fullTagName}>`);
        } else if (attrs.length === 1 && attrs[0].length < 60) {
          lines.push(`${pad}<${fullTagName} ${attrs[0]}>`);
        } else {
          lines.push(`${pad}<${fullTagName}`);
          attrs.forEach((attr, idx) => {
            const suffix = idx === attrs.length - 1 ? '>' : '';
            lines.push(`${pad}    ${attr}${suffix}`);
          });
        }
        indentLevel++;
      }
    } else if (chunkType === 0x0103) {
      indentLevel = Math.max(0, indentLevel - 1);
      if (offset + headerSize + 8 <= buf.length) {
        const nsIdx = buf.readInt32LE(offset + headerSize);
        const nameIdx = buf.readInt32LE(offset + headerSize + 4);
        const tagNs = getStr(nsIdx);
        const tagPrefix = tagNs ? nsUriToPrefix.get(tagNs) : undefined;
        const tagName = getStr(nameIdx) || 'unknown';
        const fullTagName = tagPrefix ? `${tagPrefix}:${tagName}` : tagName;
        const pad = '  '.repeat(indentLevel);
        lines.push(`${pad}</${fullTagName}>`);
      }
    } else if (chunkType === 0x0104) {
      if (offset + headerSize + 4 <= buf.length) {
        const dataIdx = buf.readInt32LE(offset + headerSize);
        const cdataText = getStr(dataIdx).trim();
        if (cdataText) {
          lines.push(`${'  '.repeat(indentLevel)}${escapeXmlText(cdataText)}`);
        }
      }
    }

    offset += chunkSize;
  }

  return lines.join('\n');
}

function parseManifestMetadata(manifestXml: string, fallbackAppName: string): ApkManifestMetadata {
  const pkgMatch = manifestXml.match(/\bpackage="([^"]+)"/);
  const verNameMatch = manifestXml.match(/versionName="([^"]+)"/);
  const verCodeMatch = manifestXml.match(/versionCode="([^"]+)"/);
  const minSdkMatch = manifestXml.match(/minSdkVersion="([^"]+)"/);
  const targetSdkMatch = manifestXml.match(/targetSdkVersion="([^"]+)"/);

  let appName = '';
  const appBlockMatch = manifestXml.match(/<application\b[\s\S]*?>/);
  if (appBlockMatch) {
    const labelMatch = appBlockMatch[0].match(/label="([^"]+)"/);
    if (labelMatch && !labelMatch[1].startsWith('@0x')) {
      appName = labelMatch[1];
    }
  }
  if (!appName) {
    const anyLabel = manifestXml.match(/android:label="([^"]+)"/);
    if (anyLabel && !anyLabel[1].startsWith('@0x')) {
      appName = anyLabel[1];
    }
  }
  if (!appName) appName = fallbackAppName;

  const permissions: string[] = [];
  const permRegex = /<uses-permission[^>]*android:name="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = permRegex.exec(manifestXml)) !== null) {
    if (!permissions.includes(m[1])) permissions.push(m[1]);
  }

  const activities: string[] = [];
  const actRegex = /<activity\b[^>]*?android:name="([^"]+)"/g;
  while ((m = actRegex.exec(manifestXml)) !== null) {
    if (!activities.includes(m[1])) activities.push(m[1]);
  }

  const services: string[] = [];
  const srvRegex = /<service\b[^>]*?android:name="([^"]+)"/g;
  while ((m = srvRegex.exec(manifestXml)) !== null) {
    if (!services.includes(m[1])) services.push(m[1]);
  }

  const receivers: string[] = [];
  const rcvRegex = /<receiver\b[^>]*?android:name="([^"]+)"/g;
  while ((m = rcvRegex.exec(manifestXml)) !== null) {
    if (!receivers.includes(m[1])) receivers.push(m[1]);
  }

  return {
    appName,
    packageName: pkgMatch?.[1] || 'unknown.package',
    versionName: verNameMatch?.[1] || '1.0',
    versionCode: verCodeMatch?.[1] || '1',
    minSdk: minSdkMatch?.[1] || '-',
    targetSdk: targetSdkMatch?.[1] || '-',
    permissions,
    activities,
    services,
    receivers,
  };
}

function readUleb128(buf: Buffer, start: number): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let pos = start;
  for (let i = 0; i < 5 && pos < buf.length; i++) {
    const byte = buf[pos++];
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result, next: pos };
}

function dexTypeToJava(desc: string): string {
  if (!desc) return 'void';
  const prim: Record<string, string> = {
    V: 'void',
    Z: 'boolean',
    B: 'byte',
    S: 'short',
    C: 'char',
    I: 'int',
    J: 'long',
    F: 'float',
    D: 'double',
  };
  let arrays = '';
  let i = 0;
  while (desc[i] === '[') {
    arrays += '[]';
    i++;
  }
  const rest = desc.slice(i);
  if (prim[rest]) return `${prim[rest]}${arrays}`;
  if (rest.startsWith('L') && rest.endsWith(';')) {
    return `${rest.slice(1, -1).replace(/\//g, '.')}${arrays}`;
  }
  return desc;
}

/**
 * Pure-Node DEX binary header + strings + types + fields + methods + Java class outline inspector.
 */
export function inspectDexBuffer(buf: Buffer, fileName: string): DexInspectionSummary {
  const isDexMagic =
    buf.length >= 112 &&
    buf.subarray(0, 4).toString('ascii') === 'dex\n' &&
    buf[7] === 0;

  if (!isDexMagic) {
    const fallback = `File: ${fileName}\nSize: ${formatBytes(buf.length)}\nNote: Non-standard DEX header.`;
    return {
      fileName,
      version: 'Unknown',
      fileSize: buf.length,
      fileSizeFormatted: formatBytes(buf.length),
      stringCount: 0,
      typeCount: 0,
      methodCount: 0,
      classCount: 0,
      sampleClasses: [],
      sampleStrings: [],
      reportText: fallback,
      classesJavaText: `// ${fileName} (Non-standard DEX)`,
      methodsFieldsText: fallback,
      stringsUrlsText: fallback,
    };
  }

  const version = buf.subarray(4, 7).toString('ascii');
  const declaredFileSize = buf.readUInt32LE(32);
  const checksum = buf.readUInt32LE(8);
  const stringIdsSize = buf.readUInt32LE(56);
  const stringIdsOff = buf.readUInt32LE(60);
  const typeIdsSize = buf.readUInt32LE(64);
  const typeIdsOff = buf.readUInt32LE(68);
  const protoIdsSize = buf.readUInt32LE(72);
  const protoIdsOff = buf.readUInt32LE(76);
  const fieldIdsSize = buf.readUInt32LE(80);
  const fieldIdsOff = buf.readUInt32LE(84);
  const methodIdsSize = buf.readUInt32LE(88);
  const methodIdsOff = buf.readUInt32LE(92);
  const classDefsSize = buf.readUInt32LE(96);
  const classDefsOff = buf.readUInt32LE(100);

  const stringTable: string[] = [];
  const classes: string[] = [];
  const readableStrings: string[] = [];
  const urlStrings: string[] = [];

  const maxStringsToRead = Math.min(stringIdsSize, 20000);
  for (let i = 0; i < maxStringsToRead; i++) {
    const offPos = stringIdsOff + i * 4;
    if (offPos + 4 > buf.length) break;
    const strDataOff = buf.readUInt32LE(offPos);
    if (strDataOff <= 0 || strDataOff >= buf.length) {
      stringTable.push('');
      continue;
    }
    const { next } = readUleb128(buf, strDataOff);
    let end = next;
    while (end < buf.length && end - next < 1024 && buf[end] !== 0) {
      end++;
    }
    const val = buf.subarray(next, end).toString('utf8');
    stringTable.push(val);

    const trimmed = val.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('L') && trimmed.endsWith(';') && trimmed.includes('/')) {
      const dotName = trimmed.slice(1, -1).replace(/\//g, '.');
      if (classes.length < 400) classes.push(dotName);
    } else if (/^https?:\/\//i.test(trimmed)) {
      if (!urlStrings.includes(trimmed) && urlStrings.length < 200) urlStrings.push(trimmed);
      if (readableStrings.length < 400) readableStrings.push(trimmed);
    } else if (trimmed.length >= 3 && trimmed.length <= 240 && /^[\x20-\x7e\u0980-\u09ff]+$/u.test(trimmed)) {
      if (readableStrings.length < 400) readableStrings.push(trimmed);
    }
  }

  const getString = (idx: number) => (idx >= 0 && idx < stringTable.length ? stringTable[idx] : '');
  const getTypeDesc = (typeIdx: number) => {
    const pos = typeIdsOff + typeIdx * 4;
    if (typeIdx < 0 || typeIdx >= typeIdsSize || pos + 4 > buf.length) return '';
    return getString(buf.readUInt32LE(pos));
  };

  // Resolve Methods per Class
  const methodsByClass = new Map<string, string[]>();
  const resolvedMethodLines: string[] = [];
  const maxMethods = Math.min(methodIdsSize, 800);
  for (let i = 0; i < maxMethods; i++) {
    const pos = methodIdsOff + i * 8;
    if (pos + 8 > buf.length) break;
    const classIdx = buf.readUInt16LE(pos);
    const protoIdx = buf.readUInt16LE(pos + 2);
    const nameIdx = buf.readUInt32LE(pos + 4);

    const clsJava = dexTypeToJava(getTypeDesc(classIdx));
    const methodName = getString(nameIdx) || `method_${i}`;

    let returnType = 'void';
    const params: string[] = [];
    if (protoIdx < protoIdsSize) {
      const pPos = protoIdsOff + protoIdx * 12;
      if (pPos + 12 <= buf.length) {
        const retTypeIdx = buf.readUInt32LE(pPos + 4);
        const paramOff = buf.readUInt32LE(pPos + 8);
        returnType = dexTypeToJava(getTypeDesc(retTypeIdx));
        if (paramOff > 0 && paramOff + 4 <= buf.length) {
          const pSize = buf.readUInt32LE(paramOff);
          for (let p = 0; p < Math.min(pSize, 16); p++) {
            const tPos = paramOff + 4 + p * 2;
            if (tPos + 2 <= buf.length) {
              params.push(`${dexTypeToJava(getTypeDesc(buf.readUInt16LE(tPos)))} arg${p}`);
            }
          }
        }
      }
    }

    const sig = `${returnType} ${methodName}(${params.join(', ')})`;
    resolvedMethodLines.push(`${clsJava} -> ${sig}`);
    if (!methodsByClass.has(clsJava)) methodsByClass.set(clsJava, []);
    methodsByClass.get(clsJava)!.push(sig);
  }

  // Resolve Fields per Class
  const fieldsByClass = new Map<string, string[]>();
  const resolvedFieldLines: string[] = [];
  const maxFields = Math.min(fieldIdsSize, 500);
  for (let i = 0; i < maxFields; i++) {
    const pos = fieldIdsOff + i * 8;
    if (pos + 8 > buf.length) break;
    const classIdx = buf.readUInt16LE(pos);
    const typeIdx = buf.readUInt16LE(pos + 2);
    const nameIdx = buf.readUInt32LE(pos + 4);

    const clsJava = dexTypeToJava(getTypeDesc(classIdx));
    const fieldType = dexTypeToJava(getTypeDesc(typeIdx));
    const fieldName = getString(nameIdx) || `field_${i}`;
    const line = `${fieldType} ${fieldName};`;
    resolvedFieldLines.push(`${clsJava}.${fieldName} : ${fieldType}`);
    if (!fieldsByClass.has(clsJava)) fieldsByClass.set(clsJava, []);
    fieldsByClass.get(clsJava)!.push(line);
  }

  // Reconstruct readable Java-like class declarations from class_defs
  const javaOutlineLines: string[] = [
    `// ============================================================`,
    `// Decompiled Class Outline from ${fileName} (DEX v${version})`,
    `// Read-Only Structural Inspection (Original APK untouched)`,
    `// ============================================================`,
    ``,
  ];
  const definedClasses: string[] = [];
  const maxClassDefs = Math.min(classDefsSize, 150);
  for (let i = 0; i < maxClassDefs; i++) {
    const pos = classDefsOff + i * 32;
    if (pos + 32 > buf.length) break;
    const classIdx = buf.readUInt32LE(pos);
    const superIdx = buf.readUInt32LE(pos + 8);
    const clsName = dexTypeToJava(getTypeDesc(classIdx));
    const superName = superIdx !== 0xffffffff ? dexTypeToJava(getTypeDesc(superIdx)) : 'java.lang.Object';
    definedClasses.push(clsName);

    javaOutlineLines.push(`public class ${clsName} extends ${superName} {`);
    const clsFields = fieldsByClass.get(clsName) || [];
    for (const f of clsFields.slice(0, 25)) {
      javaOutlineLines.push(`    private ${f}`);
    }
    const clsMethods = methodsByClass.get(clsName) || [];
    for (const m of clsMethods.slice(0, 40)) {
      javaOutlineLines.push(`    public ${m} { /* Dalvik bytecode */ }`);
    }
    javaOutlineLines.push(`}`);
    javaOutlineLines.push(``);
  }

  // Prioritize app classes first
  const mergedClasses = Array.from(new Set([...definedClasses, ...classes]));
  const appClassesFirst = [
    ...mergedClasses.filter(
      (c) => !c.startsWith('android.') && !c.startsWith('java.') && !c.startsWith('javax.') && !c.startsWith('dalvik.')
    ),
    ...mergedClasses.filter(
      (c) => c.startsWith('android.') || c.startsWith('java.') || c.startsWith('javax.') || c.startsWith('dalvik.')
    ),
  ];

  const reportLines: string[] = [
    `==========================================================`,
    `DEX FILE INSPECTION REPORT: ${fileName}`,
    `==========================================================`,
    `Format Version   : DEX ${version}`,
    `File Size        : ${formatBytes(buf.length)} (${declaredFileSize} bytes declared)`,
    `Adler32 Checksum : 0x${(checksum >>> 0).toString(16).padStart(8, '0')}`,
    `Total Strings    : ${stringIdsSize}`,
    `Total Types      : ${typeIdsSize}`,
    `Total Methods    : ${methodIdsSize}`,
    `Total Fields     : ${fieldIdsSize}`,
    `Total Class Defs : ${classDefsSize}`,
    ``,
    `--- Discovered Classes (${appClassesFirst.length} shown) ---`,
    ...appClassesFirst.slice(0, 150).map((c, idx) => `${String(idx + 1).padStart(3, ' ')}. ${c}`),
    ``,
    `--- Resolved Methods (${resolvedMethodLines.length} shown of ${methodIdsSize}) ---`,
    ...resolvedMethodLines.slice(0, 150).map((m) => `  • ${m}`),
    ``,
    `--- Discovered URLs (${urlStrings.length}) ---`,
    ...(urlStrings.length > 0 ? urlStrings.map((u) => `  • ${u}`) : ['  (None)']),
  ];

  const methodsFieldsText = [
    `==========================================================`,
    `METHODS & FIELDS TABLE: ${fileName}`,
    `==========================================================`,
    `Fields (${fieldIdsSize}):`,
    ...(resolvedFieldLines.length > 0 ? resolvedFieldLines : ['  (None)']),
    ``,
    `Methods (${methodIdsSize}):`,
    ...(resolvedMethodLines.length > 0 ? resolvedMethodLines : ['  (None)']),
  ].join('\n');

  const stringsUrlsText = [
    `==========================================================`,
    `EXTRACTED STRINGS & URLS: ${fileName}`,
    `==========================================================`,
    `URLs (${urlStrings.length}):`,
    ...(urlStrings.length > 0 ? urlStrings.map((u) => `  ${u}`) : ['  (None found)']),
    ``,
    `All Printable Strings (${readableStrings.length} of ${stringIdsSize}):`,
    ...readableStrings.map((s, idx) => `  [${idx + 1}] ${s}`),
  ].join('\n');

  return {
    fileName,
    version,
    fileSize: buf.length,
    fileSizeFormatted: formatBytes(buf.length),
    stringCount: stringIdsSize,
    typeCount: typeIdsSize,
    methodCount: methodIdsSize,
    classCount: classDefsSize,
    sampleClasses: appClassesFirst.slice(0, 40),
    sampleStrings: readableStrings.slice(0, 50),
    reportText: reportLines.join('\n'),
    classesJavaText: javaOutlineLines.join('\n'),
    methodsFieldsText,
    stringsUrlsText,
  };
}

function inspectResourcesArsc(buf: Buffer): { strings: string[]; report: string } {
  try {
    if (buf.length < 20 || buf.readUInt16LE(0) !== 0x0002) {
      return { strings: [], report: `Binary resources.arsc (${formatBytes(buf.length)})` };
    }
    const headerSize = buf.readUInt16LE(2);
    let offset = headerSize;
    const foundStrings: string[] = [];

    while (offset + 8 <= buf.length) {
      const chunkType = buf.readUInt16LE(offset);
      const chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkSize < 8 || offset + chunkSize > buf.length) break;
      if (chunkType === 0x0001) {
        const pool = readResStringPool(buf, offset, chunkSize);
        for (const s of pool) {
          const clean = s.trim();
          if (clean && !foundStrings.includes(clean) && foundStrings.length < 300) {
            foundStrings.push(clean);
          }
        }
      }
      offset += chunkSize;
    }

    const report = [
      `==========================================================`,
      `ANDROID RESOURCES TABLE (resources.arsc)`,
      `==========================================================`,
      `Size: ${formatBytes(buf.length)}`,
      `Extracted Global Strings (${foundStrings.length}):`,
      ...foundStrings.map((s, i) => `  [${i}] ${s}`),
    ].join('\n');

    return { strings: foundStrings, report };
  } catch {
    return { strings: [], report: `Binary resources.arsc (${formatBytes(buf.length)})` };
  }
}

function classifyApkEntry(entryPath: string): ApkFileCategory {
  const lower = entryPath.toLowerCase();
  if (lower === 'androidmanifest.xml') return 'manifest';
  if (lower.endsWith('.dex')) return 'dex';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower === 'resources.arsc' || lower.startsWith('res/')) return 'resources';
  if (
    lower.endsWith('.html') ||
    lower.endsWith('.htm') ||
    lower.endsWith('.js') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.css') ||
    lower.endsWith('.json') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.properties') ||
    lower.endsWith('.pro') ||
    lower.endsWith('.svg') ||
    lower.endsWith('.mf') ||
    lower.endsWith('.sf')
  ) {
    return 'code';
  }
  if (lower.startsWith('assets/')) return 'assets';
  if (lower.startsWith('meta-inf/')) return 'meta';
  return 'other';
}

function isPlainTextExtension(entryPath: string): boolean {
  const lower = entryPath.toLowerCase();
  return /\.(html?|js|mjs|ts|css|scss|json|txt|md|svg|properties|pro|mf|sf|cfg|conf|ini|yaml|yml|gradle|java|kt)$/i.test(
    lower
  );
}

/**
 * Extracts raw ZIP entries safely using JSZip first (most compatible with varied APK zips),
 * falling back to AdmZip if needed.
 */
async function readApkArchiveEntries(apkBuffer: Buffer): Promise<Array<{ entryPath: string; compressedSize: number; data: Buffer }>> {
  const results: Array<{ entryPath: string; compressedSize: number; data: Buffer }> = [];

  try {
    const jsZip = await JSZip.loadAsync(apkBuffer);
    for (const [rawPath, zipObj] of Object.entries(jsZip.files)) {
      if (zipObj.dir) continue;
      const entryPath = rawPath.replace(/^\/+/, '');
      if (!entryPath || entryPath.includes('..')) continue;
      try {
        const data = await zipObj.async('nodebuffer');
        results.push({
          entryPath,
          compressedSize: (zipObj as any)._data?.compressedSize ?? data.length,
          data,
        });
      } catch {
        // Skip unreadable individual compressed entry without failing whole APK
      }
    }
    if (results.length > 0) return results;
  } catch {
    // Fallback to AdmZip
  }

  const adm = new AdmZip(apkBuffer);
  for (const entry of adm.getEntries()) {
    if (entry.isDirectory) continue;
    const entryPath = entry.entryName.replace(/^\/+/, '');
    if (!entryPath || entryPath.includes('..')) continue;
    try {
      const data = entry.getData();
      results.push({
        entryPath,
        compressedSize: entry.header.compressedSize || data.length,
        data,
      });
    } catch {}
  }

  return results;
}

/**
 * Extracts a real APK archive cleanly in read-only mode, decodes binary AndroidManifest.xml & XMLs,
 * inspects classes*.dex + resources.arsc + META-INF certificates, adds rich DECODED_CODE files both
 * in the side explorer and inside the downloadable JSZip archive, and persists the ZIP on disk.
 */
export async function extractApkArchive(apkBuffer: Buffer, originalApkName: string): Promise<ApkExtractionSession> {
  if (!apkBuffer || apkBuffer.length < 30) {
    throw new Error('ফাইলটি খালি বা বৈধ APK নয়।');
  }

  if (apkBuffer[0] !== 0x50 || apkBuffer[1] !== 0x4b) {
    throw new Error('অবৈধ APK ফরম্যাট! অনুগ্রহ করে একটি আসল .apk (Android Package) ফাইল আপলোড করুন।');
  }

  let rawEntriesList: Array<{ entryPath: string; compressedSize: number; data: Buffer }>;
  try {
    rawEntriesList = await readApkArchiveEntries(apkBuffer);
  } catch (err: any) {
    throw new Error(`APK ফাইলটি আনজিপ করা যায়নি: ${err.message}`);
  }

  if (rawEntriesList.length === 0) {
    throw new Error('APK ফাইলের ভেতরে কোনো বৈধ ফাইল পাওয়া যায়নি।');
  }

  const safeApkName = path.basename(originalApkName || 'app.apk');
  const rawBaseName = path.parse(safeApkName).name || 'app';
  const cleanBaseName =
    rawBaseName.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'apk_extracted';
  const zipFileName = `${cleanBaseName}-code.zip`;
  const sha256 = crypto.createHash('sha256').update(apkBuffer).digest('hex');

  const files: ExtractedApkFileEntry[] = [];
  const decodedTexts = new Map<string, string>();
  const rawEntries = new Map<string, Buffer>();
  const dexSummaries: DexInspectionSummary[] = [];

  const counts = {
    manifest: 0,
    dex: 0,
    decoded: 0,
    xml: 0,
    code: 0,
    assets: 0,
    resources: 0,
    meta: 0,
    other: 0,
  };

  let manifestXml = '';
  let arscStrings: string[] = [];
  let arscReport = '';
  const metaInfLines: string[] = [];

  // Build universal standard ZIP using JSZip (compatible with Android, Windows, macOS & Linux)
  const outZip = new JSZip();

  const addExtraDecodedFile = (decodedRelPath: string, textContent: string) => {
    const buf = Buffer.from(textContent, 'utf8');
    outZip.file(decodedRelPath, buf);
    decodedTexts.set(decodedRelPath, textContent);
    rawEntries.set(decodedRelPath, buf);
    counts.decoded++;
    files.push({
      path: decodedRelPath,
      name: path.basename(decodedRelPath),
      category: 'decoded',
      compressedSize: buf.length,
      uncompressedSize: buf.length,
      sizeFormatted: formatBytes(buf.length),
      isBinary: false,
      isAxml: false,
      isDex: false,
      isViewableText: true,
      decodedPath: decodedRelPath,
    });
  };

  for (const entry of rawEntriesList) {
    const { entryPath, compressedSize, data } = entry;
    rawEntries.set(entryPath, data);

    // Keep original untouched file at exact original path inside output ZIP
    outZip.file(entryPath, data);

    const category = classifyApkEntry(entryPath);
    counts[category]++;

    const lower = entryPath.toLowerCase();
    const isXml = lower.endsWith('.xml');
    const isDex = lower.endsWith('.dex');
    const axmlFlag = isXml && isBinaryAxml(data);
    let isViewableText = false;
    let decodedPath: string | undefined;

    if (lower.startsWith('meta-inf/')) {
      metaInfLines.push(`• ${entryPath} (${formatBytes(data.length)}, SHA-256: ${crypto.createHash('sha256').update(data).digest('hex').slice(0, 16)}...)`);
    }

    if (isXml) {
      const decodedXml = decodeAxmlToText(data);
      decodedTexts.set(entryPath, decodedXml);
      isViewableText = true;
      decodedPath =
        lower === 'androidmanifest.xml'
          ? 'DECODED_CODE/AndroidManifest_decoded.xml'
          : `DECODED_CODE/${entryPath}`;
      if (lower === 'androidmanifest.xml') {
        manifestXml = decodedXml;
      }
      addExtraDecodedFile(decodedPath, decodedXml);
    } else if (isDex) {
      const dexInfo = inspectDexBuffer(data, entryPath);
      dexSummaries.push(dexInfo);
      decodedTexts.set(entryPath, dexInfo.reportText);
      isViewableText = true;
      const dexBase = entryPath.replace(/\//g, '_').replace(/\.dex$/i, '');
      decodedPath = `DECODED_CODE/${dexBase}_report.txt`;
      addExtraDecodedFile(decodedPath, dexInfo.reportText);
      addExtraDecodedFile(`DECODED_CODE/${dexBase}_classes.java`, dexInfo.classesJavaText);
      addExtraDecodedFile(`DECODED_CODE/${dexBase}_methods_fields.txt`, dexInfo.methodsFieldsText);
      addExtraDecodedFile(`DECODED_CODE/${dexBase}_strings_urls.txt`, dexInfo.stringsUrlsText);
    } else if (lower === 'resources.arsc') {
      const arsc = inspectResourcesArsc(data);
      arscStrings = arsc.strings;
      arscReport = arsc.report;
      decodedTexts.set(entryPath, arsc.report);
      isViewableText = true;
      decodedPath = 'DECODED_CODE/resources_strings.txt';
      addExtraDecodedFile(decodedPath, arsc.report);
    } else if (isPlainTextExtension(entryPath) || (category === 'code' && data.length < 2 * 1024 * 1024)) {
      const textContent = data.toString('utf8');
      decodedTexts.set(entryPath, textContent);
      isViewableText = true;
    }

    files.push({
      path: entryPath,
      name: path.basename(entryPath),
      category,
      compressedSize,
      uncompressedSize: data.length,
      sizeFormatted: formatBytes(data.length),
      isBinary: !isViewableText || axmlFlag || isDex || lower === 'resources.arsc',
      isAxml: axmlFlag,
      isDex,
      isViewableText,
      decodedPath,
    });
  }

  const metadata = parseManifestMetadata(manifestXml, cleanBaseName);
  if (
    (metadata.appName === cleanBaseName || metadata.appName.startsWith('@0x')) &&
    arscStrings.length > 0
  ) {
    const candidate = arscStrings.find(
      (s) =>
        s.length >= 2 &&
        s.length <= 40 &&
        !s.startsWith('res/') &&
        !s.includes('.xml') &&
        !s.includes('.png')
    );
    if (candidate) {
      metadata.appName = candidate;
    }
  }

  // Extra helpful decoded code & metadata files (shown BOTH in side explorer AND inside ZIP!)
  const metadataJsonText = JSON.stringify(
    {
      apkFileName: safeApkName,
      apkSizeBytes: apkBuffer.length,
      apkSizeFormatted: formatBytes(apkBuffer.length),
      sha256,
      appName: metadata.appName,
      packageName: metadata.packageName,
      versionName: metadata.versionName,
      versionCode: metadata.versionCode,
      minSdk: metadata.minSdk,
      targetSdk: metadata.targetSdk,
      permissions: metadata.permissions,
      activities: metadata.activities,
      services: metadata.services,
      receivers: metadata.receivers,
      dexFiles: dexSummaries.map((d) => ({
        fileName: d.fileName,
        version: d.version,
        methods: d.methodCount,
        classes: d.classCount,
        strings: d.stringCount,
      })),
    },
    null,
    2
  );
  addExtraDecodedFile('DECODED_CODE/APK_METADATA.json', metadataJsonText);

  const signingInfoText = [
    `==========================================================`,
    `APK SIGNATURE & META-INF CERTIFICATE INFO`,
    `==========================================================`,
    `APK Name   : ${safeApkName}`,
    `APK SHA256 : ${sha256}`,
    `Signed     : ${metaInfLines.length > 0 ? 'Yes (META-INF entries found)' : 'APK Signature Block / Unsigned'}`,
    ``,
    `META-INF Entries:`,
    ...(metaInfLines.length > 0 ? metaInfLines : ['  (None in ZIP central entries — may use v2/v3 APK Sig Block)']),
  ].join('\n');
  addExtraDecodedFile('DECODED_CODE/APK_SIGNING_CERTIFICATE.txt', signingInfoText);

  const summaryTxt = [
    `==========================================================`,
    `APK FILE TO CODE EXTRACTOR — SUMMARY REPORT`,
    `==========================================================`,
    `APK File Name   : ${safeApkName}`,
    `APK File Size   : ${formatBytes(apkBuffer.length)} (${apkBuffer.length} bytes)`,
    `SHA-256         : ${sha256}`,
    `App Name        : ${metadata.appName}`,
    `Package Name    : ${metadata.packageName}`,
    `Version Name    : ${metadata.versionName}`,
    `Version Code    : ${metadata.versionCode}`,
    `Min SDK         : ${metadata.minSdk}`,
    `Target SDK      : ${metadata.targetSdk}`,
    `Original Files  : ${rawEntriesList.length}`,
    `Decoded Files   : ${counts.decoded}`,
    `DEX Files       : ${counts.dex}`,
    `XML Files       : ${counts.xml + counts.manifest}`,
    `Code & Assets   : ${counts.code + counts.assets}`,
    ``,
    `Permissions (${metadata.permissions.length}):`,
    ...(metadata.permissions.length > 0 ? metadata.permissions.map((p) => `  - ${p}`) : ['  (None)']),
    ``,
    `Activities (${metadata.activities.length}):`,
    ...(metadata.activities.length > 0 ? metadata.activities.map((a) => `  - ${a}`) : ['  (None)']),
    ``,
    `Note: Original APK files are preserved untouched at the root of this ZIP,`,
    `and human-readable decoded XML/DEX/Java/JSON files are inside DECODED_CODE/.`,
  ].join('\n');
  addExtraDecodedFile('DECODED_CODE/APK_SUMMARY.txt', summaryTxt);

  // Sort files nicely for side explorer
  files.sort((a, b) => {
    const rank = (f: ExtractedApkFileEntry) => {
      if (f.path === 'AndroidManifest.xml') return 0;
      if (f.path === 'DECODED_CODE/AndroidManifest_decoded.xml') return 1;
      if (f.category === 'decoded') return 2;
      if (f.isDex) return 3;
      if (f.category === 'code') return 4;
      if (f.category === 'assets') return 5;
      if (f.category === 'xml') return 6;
      if (f.category === 'resources') return 7;
      if (f.category === 'meta') return 8;
      return 9;
    };
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.path.localeCompare(b.path);
  });

  // Build universal standard ZIP using JSZip
  const zipBuffer = await outZip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'UNIX',
  });

  const id = `ext_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

  // Persist ZIP + minimal metadata on disk so download NEVER breaks after reloads
  let zipDiskPath: string | undefined;
  try {
    ensureCacheDir();
    const sessionDir = path.join(EXTRACT_CACHE_DIR, id);
    fs.mkdirSync(sessionDir, { recursive: true });
    zipDiskPath = path.join(sessionDir, 'archive.zip');
    fs.writeFileSync(zipDiskPath, zipBuffer);
    fs.writeFileSync(
      path.join(sessionDir, 'meta.json'),
      JSON.stringify({ id, zipFileName, originalApkName: safeApkName, createdAt: new Date().toISOString() })
    );
    pruneOldDiskExtracts();
  } catch {}

  const session: ApkExtractionSession = {
    id,
    originalApkName: safeApkName,
    apkBaseName: cleanBaseName,
    zipFileName,
    apkSize: apkBuffer.length,
    apkSizeFormatted: formatBytes(apkBuffer.length),
    sha256,
    createdAt: new Date().toISOString(),
    totalFiles: files.length,
    counts,
    metadata,
    manifestXml: manifestXml || '<!-- AndroidManifest.xml not found in APK -->',
    dexSummaries,
    arscStringsPreview: arscReport,
    files,
    decodedTexts,
    rawEntries,
    zipBuffer,
    zipDiskPath,
    zipSizeFormatted: formatBytes(zipBuffer.length),
  };

  apkExtractsMap.set(id, session);
  if (apkExtractsMap.size > MAX_STORED_EXTRACTS) {
    const oldestKey = apkExtractsMap.keys().next().value;
    if (oldestKey) apkExtractsMap.delete(oldestKey);
  }

  return session;
}

export function serializeExtractionResponse(session: ApkExtractionSession) {
  return {
    id: session.id,
    originalApkName: session.originalApkName,
    apkBaseName: session.apkBaseName,
    zipFileName: session.zipFileName,
    apkSize: session.apkSize,
    apkSizeFormatted: session.apkSizeFormatted,
    zipSize: session.zipBuffer.length,
    zipSizeFormatted: session.zipSizeFormatted,
    sha256: session.sha256,
    createdAt: session.createdAt,
    totalFiles: session.totalFiles,
    counts: session.counts,
    metadata: session.metadata,
    manifestXml: session.manifestXml,
    dexSummaries: session.dexSummaries.map((d) => ({
      fileName: d.fileName,
      version: d.version,
      fileSize: d.fileSize,
      fileSizeFormatted: d.fileSizeFormatted,
      stringCount: d.stringCount,
      typeCount: d.typeCount,
      methodCount: d.methodCount,
      classCount: d.classCount,
      sampleClasses: d.sampleClasses,
      sampleStrings: d.sampleStrings,
    })),
    files: session.files,
    zipDownloadUrl: `/api/apk-code/download/${session.id}`,
  };
}


