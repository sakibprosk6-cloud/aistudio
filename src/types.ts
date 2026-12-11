export interface BuildResult {
  id: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  fileName: string;
  filePath: string;
  fileSize: number;
  fileSizeFormatted: string;
  sha256: string;
  createdAt: string;
  downloadUrl: string;
  sourceType: 'url' | 'html' | 'zip';
  siteUrl?: string;
  fileCount: number;
  iconPngBuffer?: any;
}

export interface BotInfo {
  id: number;
  is_bot: boolean;
  first_name: string;
  username: string;
  can_join_groups?: boolean;
  can_read_all_group_messages?: boolean;
  supports_inline_queries?: boolean;
}

export interface BotLogEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'success' | 'warn' | 'error';
  user?: string;
  message: string;
}

export interface SingleBotStatus {
  id: 'bot1' | 'bot2' | 'bot3' | 'bot4' | 'bot5' | 'bot6';
  label: string;
  configured: boolean;
  isOnline: boolean;
  isPolling: boolean;
  mode: 'polling' | 'webhook';
  webhookUrl: string;
  tokenMasked: string;
  botInfo: BotInfo | null;
  totalBuilds: number;
  consecutiveErrors: number;
  isRestarting: boolean;
}

export interface BotStatusResponse {
  configured: boolean;
  isOnline?: boolean;
  isPolling: boolean;
  botInfo: BotInfo | null;
  totalBuilds: number;
  totalCompletedApks: number;
  uptimeSeconds: number;
  tokenMasked: string;
  recentLogs: BotLogEntry[];
  dualMode?: boolean;
  triMode?: boolean;
  quadMode?: boolean;
  pentaMode?: boolean;
  hexaMode?: boolean;
  activeBotsCount?: number;
  bot1?: SingleBotStatus;
  bot2?: SingleBotStatus;
  bot3?: SingleBotStatus;
  bot4?: SingleBotStatus;
  bot5?: SingleBotStatus;
  bot6?: SingleBotStatus;
}

export interface ExtractedApkFileItem {
  path: string;
  name: string;
  category: 'manifest' | 'dex' | 'decoded' | 'xml' | 'code' | 'resources' | 'assets' | 'meta' | 'other';
  compressedSize: number;
  uncompressedSize: number;
  sizeFormatted: string;
  isBinary: boolean;
  isAxml: boolean;
  isDex: boolean;
  isViewableText: boolean;
  decodedPath?: string;
}

export interface ApkExtractResponse {
  id: string;
  originalApkName: string;
  apkBaseName: string;
  zipFileName: string;
  apkSize: number;
  apkSizeFormatted: string;
  zipSize: number;
  zipSizeFormatted: string;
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
  metadata: {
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
  };
  manifestXml: string;
  dexSummaries: Array<{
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
  }>;
  files: ExtractedApkFileItem[];
  zipDownloadUrl: string;
}

