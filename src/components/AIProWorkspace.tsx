import React, { useState, useEffect, useRef, useMemo } from 'react';
import Editor from '@monaco-editor/react';
import {
  Sparkles,
  Plus,
  MessageSquare,
  FolderKanban,
  Globe,
  Smartphone,
  Code2,
  Settings,
  Send,
  Paperclip,
  Copy,
  Check,
  RotateCw,
  Download,
  Rocket,
  Sun,
  Moon,
  Trash2,
  FilePlus,
  Pencil,
  Eye,
  SplitSquareHorizontal,
  Menu,
  X,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  Lightbulb,
  ExternalLink,
  Github,
  CloudUpload,
  LogIn,
  LogOut,
  User as UserIcon,
  Image as ImageIcon,
  Monitor,
  Loader2,
  ArrowRight,
  FileCode,
  Maximize2,
  Minimize2,
  Wand2,
  Palette,
  LayoutGrid,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  subscribeAuthState,
  signInWithGooglePopup,
  signOutFirebase,
  loadCloudChatSessions,
  saveCloudChatSession,
  deleteCloudChatSession,
  loadCloudAiProjects,
  saveCloudAiProject,
  CloudChatSession,
  CloudChatMessage,
  CloudAiProject,
} from '../lib/firebase.ts';
import { downloadViaBlobSafe, copyToClipboardSafe } from '../utils/browserHelpers.ts';

type WorkspaceSection = 'chat' | 'website' | 'android' | 'editor' | 'settings';
type EditorLayout = 'code' | 'split' | 'preview';
type PublishTab = 'netlify' | 'github' | 'server' | 'zip';

interface AiModelOption {
  id: string;
  label: string;
  description: string;
  paidTier: boolean;
}

interface ProjectFile {
  path: string;
  content: string;
}

interface ActiveProjectState {
  id?: string;
  name: string;
  type: 'website' | 'android' | 'code';
  prompt: string;
  files: ProjectFile[];
  zipDownloadUrl?: string;
  apkBuild?: {
    id: string;
    appName: string;
    packageName: string;
    versionName: string;
    fileName: string;
    fileSizeFormatted: string;
    sha256: string;
    downloadUrl: string;
  } | null;
  apkBuildError?: string | null;
  publishUrl?: string;
  githubUrl?: string;
  summary?: string;
  updatedAt: string;
}

const LOCAL_CHATS_KEY = 'sakib_ai_pro_chats_v1';
const LOCAL_PROJECTS_KEY = 'sakib_ai_pro_projects_v1';
const LOCAL_THEME_KEY = 'sakib_ai_pro_theme_v1';

interface WebsiteIdeaPreset {
  id: string;
  title: string;
  badge: string;
  siteName: string;
  category: string;
  designStyle: string;
  colorTheme: string;
  siteLanguage: string;
  features: string[];
  prompt: string;
  blueprintPreview: string;
}

const WEBSITE_CATEGORY_OPTIONS = [
  { id: 'ecommerce', label: 'ই-কমার্স / অনলাইন শপ' },
  { id: 'restaurant', label: 'রেস্টুরেন্ট ও ফুড ডেলিভারি' },
  { id: 'portfolio', label: 'পোর্টফোলিও ও এজেন্সি' },
  { id: 'news', label: 'নিউজ পোর্টাল / ব্লগ' },
  { id: 'education', label: 'অনলাইন কোর্স ও একাডেমি' },
  { id: 'clinic', label: 'হাসপাতাল / ডাক্তার বুকিং' },
  { id: 'saas', label: 'AI / টেক ও SaaS ল্যান্ডিং' },
  { id: 'dashboard', label: 'বিজনেস ও ইনভেন্টরি ড্যাশবোর্ড' },
  { id: 'custom', label: 'কাস্টম ওয়েবসাইট' },
];

const WEBSITE_STYLE_OPTIONS = [
  { id: 'modern-dark', label: 'মডার্ন ডার্ক' },
  { id: 'clean-light', label: 'ক্লিন লাইট' },
  { id: 'gradient-tech', label: 'গ্রেডিয়েন্ট টেক' },
  { id: 'corporate', label: 'কর্পোরেট ও প্রফেশনাল' },
];

const WEBSITE_THEME_OPTIONS = [
  { id: 'emerald', label: 'এমেরাল্ড গ্রিন', swatch: 'bg-emerald-500' },
  { id: 'cyan', label: 'সায়ান ব্লু', swatch: 'bg-cyan-500' },
  { id: 'purple', label: 'রয়্যাল পার্পল', swatch: 'bg-purple-500' },
  { id: 'amber', label: 'গোল্ডেন অ্যাম্বার', swatch: 'bg-amber-500' },
  { id: 'rose', label: 'রোজ ক্রিমসন', swatch: 'bg-rose-500' },
];

const WEBSITE_LANGUAGE_OPTIONS = [
  { id: 'bn', label: 'বাংলা' },
  { id: 'en', label: 'English' },
  { id: 'bn+en', label: 'বাংলা + English' },
];

const WEBSITE_FEATURE_OPTIONS = [
  { id: 'hero', label: 'আকর্ষণীয় Hero সেকশন' },
  { id: 'cards', label: 'প্রোডাক্ট / সার্ভিস কার্ড গ্রিড' },
  { id: 'search', label: 'লাইভ সার্চ ও ক্যাটাগরি ফিল্টার' },
  { id: 'order-form', label: 'অর্ডার / বুকিং ফর্ম' },
  { id: 'cart', label: 'শপিং কার্ট ও মোট হিসাব' },
  { id: 'pricing', label: 'প্রাইসিং প্ল্যান / প্যাকেজ' },
  { id: 'auth-modal', label: 'লগইন / অ্যাকাউন্ট মডাল' },
  { id: 'faq', label: 'FAQ ও যোগাযোগ সেকশন' },
];

const WEBSITE_IDEA_PRESETS: WebsiteIdeaPreset[] = [
  {
    id: 'ecommerce-gadget',
    title: 'ই-কমার্স স্টোর',
    badge: 'জনপ্রিয়',
    siteName: 'Sakib Gadget Mart',
    category: 'ecommerce',
    designStyle: 'modern-dark',
    colorTheme: 'emerald',
    siteLanguage: 'bn+en',
    features: ['hero', 'cards', 'search', 'cart', 'order-form', 'faq'],
    prompt:
      'একটি আধুনিক অনলাইন ইলেকট্রনিক্স ও গ্যাজেট শপ ওয়েবসাইট তৈরি করো। হোমপেজে ফিচার্ড ব্যানার, ক্যাটাগরি ফিল্টার (স্মার্টওয়াচ, ইয়ারবাড, ল্যাপটপ, এক্সেসরিজ), লাইভ সার্চ, Add to Cart সহ ডানপাশে কার্ট ড্রয়ার, ডেলিভারি চার্জ ও মোট দাম হিসাব এবং ক্যাশ-অন-ডেলিভারি অর্ডার ফর্ম থাকবে।',
    blueprintPreview:
      'হিরো প্রোমো ব্যানার, ক্যাটাগরি ট্যাব ও সার্চবার, ৮+ পণ্যের রেসপনসিভ গ্রিড, রিয়েল-টাইম শপিং কার্ট ও অর্ডার কনফার্মেশন মডালসহ সম্পূর্ণ কার্যকর ই-কমার্স সাইট।',
  },
  {
    id: 'restaurant-biriyani',
    title: 'রেস্টুরেন্ট ও ফুড অর্ডার',
    badge: 'ফুড',
    siteName: 'Dhaka Spice Kitchen',
    category: 'restaurant',
    designStyle: 'modern-dark',
    colorTheme: 'amber',
    siteLanguage: 'bn+en',
    features: ['hero', 'cards', 'search', 'cart', 'order-form', 'faq'],
    prompt:
      'একটি প্রিমিয়াম বাংলা রেস্টুরেন্ট ও অনলাইন ফুড ডেলিভারি ওয়েবসাইট তৈরি করো। মেনু ক্যাটাগরি (বিরিয়ানি, গ্রিল, ড্রিংকস, ডেজার্ট), খাবারের দাম ও রেটিং কার্ড, কার্টে খাবার যোগ ও পরিমাণ কমানো-বাড়ানো এবং টেবিল রিজার্ভেশন / হোম ডেলিভারি বুকিং ফর্ম থাকবে।',
    blueprintPreview:
      'অ্যাপেটাইজিং হিরো ব্যানার, মেনু ফিল্টার (বিরিয়ানি/কাবাব/ড্রিংকস), কুইক অ্যাড-টু-কার্ট ফুড কার্ড, এবং লাইভ টেবিল ও ডেলিভারি বুকিং ফর্ম।',
  },
  {
    id: 'portfolio-agency',
    title: 'ক্রিয়েটিভ পোর্টফোলিও',
    badge: 'ডিজাইন',
    siteName: 'Sakib Creative Studio',
    category: 'portfolio',
    designStyle: 'gradient-tech',
    colorTheme: 'cyan',
    siteLanguage: 'bn+en',
    features: ['hero', 'cards', 'pricing', 'order-form', 'faq'],
    prompt:
      'একজন ওয়েব ডেভেলপার ও ডিজিটাল এজেন্সির জন্য পোর্টফোলিও ওয়েবসাইট তৈরি করো। অ্যানিমেটেড হিরো সেকশন, স্কিল প্রোগ্রেস বার, প্রজেক্ট গ্যালারি (ফিল্টার ও ডিটেইল প্রিভিউ মডালসহ), সার্ভিস প্রাইসিং প্যাকেজ, ক্লায়েন্ট রিভিউ এবং প্রজেক্ট হায়ার / কন্ট্যাক্ট ফর্ম থাকবে।',
    blueprintPreview:
      'গ্লাসমরফিক হিরো প্রোফাইল, ক্যাটাগরি ভিত্তিক প্রজেক্ট শোকেস, সার্ভিস প্যাকেজ তুলনা এবং ইন্টারেক্টিভ হায়ার-মি ফর্ম।',
  },
  {
    id: 'news-portal',
    title: 'বাংলা নিউজ পোর্টাল',
    badge: 'মিডিয়া',
    siteName: 'Bangla Daily 24',
    category: 'news',
    designStyle: 'clean-light',
    colorTheme: 'rose',
    siteLanguage: 'bn',
    features: ['hero', 'cards', 'search', 'faq'],
    prompt:
      'একটি সম্পূর্ণ বাংলা অনলাইন নিউজ পোর্টাল তৈরি করো। উপরে ব্রেকিং নিউজ টিকার, ক্যাটাগরি নেভিগেশন (জাতীয়, আন্তর্জাতিক, প্রযুক্তি, খেলাধুলা, বিনোদন), লিড স্টোরি, ট্রেন্ডিং সাইডবার, সার্চ বক্স এবং সংবাদে ক্লিক করলে পূর্ণাঙ্গ আর্টিকেল রিডার মডাল খুলবে।',
    blueprintPreview:
      'লাইভ ব্রেকিং নিউজ টিকার, মাল্টি-ক্যাটাগরি সংবাদ গ্রিড, সার্চ ফিল্টার এবং ক্লিকেবল আর্টিকেল রিডার ভিউ।',
  },
  {
    id: 'education-academy',
    title: 'অনলাইন কোর্স একাডেমি',
    badge: 'শিক্ষা',
    siteName: 'SkillUp Bangla Academy',
    category: 'education',
    designStyle: 'clean-light',
    colorTheme: 'purple',
    siteLanguage: 'bn+en',
    features: ['hero', 'cards', 'search', 'pricing', 'auth-modal', 'faq'],
    prompt:
      'একটি অনলাইন লার্নিং ও কোর্স একাডেমি ওয়েবসাইট তৈরি করো। কোর্স সার্চ ও ফিল্টার (ওয়েব ডেভেলপমেন্ট, ডিজাইন, AI, ইংরেজি), কোর্স সিলেবাস ও প্রিভিউ মডাল, স্টুডেন্ট এনরোলমেন্ট ফর্ম, সাবস্ক্রিপশন প্যাকেজ এবং স্টুডেন্ট লগইন মডাল থাকবে।',
    blueprintPreview:
      'স্কিল একাডেমি ব্যানার, ফিল্টারযোগ্য কোর্স ক্যাটালগ, কোর্স কারিকুলাম মডাল, প্রাইসিং ও এনরোলমেন্ট ফ্লো।',
  },
  {
    id: 'medical-clinic',
    title: 'ডাক্তার ও ক্লিনিক বুকিং',
    badge: 'হেলথ',
    siteName: 'CarePlus Medical Center',
    category: 'clinic',
    designStyle: 'clean-light',
    colorTheme: 'cyan',
    siteLanguage: 'bn+en',
    features: ['hero', 'cards', 'search', 'order-form', 'faq'],
    prompt:
      'একটি আধুনিক ডায়াগনস্টিক ও ডাক্তার অ্যাপয়েন্টমেন্ট বুকিং ওয়েবসাইট তৈরি করো। ডিপার্টমেন্ট অনুযায়ী ডাক্তার তালিকা ও সার্চ, অভিজ্ঞতা ও চেম্বার সময়, অনলাইন অ্যাপয়েন্টমেন্ট বুকিং ফর্ম (তারিখ, সময় ও রোগীর তথ্যসহ) ও জরুরি হেল্পলাইন থাকবে।',
    blueprintPreview:
      'হেলথকেয়ার হিরো সেকশন, বিশেষজ্ঞ ডাক্তার সার্চ ও ফিল্টার কার্ড, এবং তারিখ-সময়সহ সিরিয়াল বুকিং ফর্ম।',
  },
  {
    id: 'saas-ai-landing',
    title: 'AI ও SaaS প্রোডাক্ট',
    badge: 'টেক',
    siteName: 'NovaCloud AI',
    category: 'saas',
    designStyle: 'gradient-tech',
    colorTheme: 'emerald',
    siteLanguage: 'en',
    features: ['hero', 'cards', 'pricing', 'auth-modal', 'faq'],
    prompt:
      'Build a sleek SaaS & AI Software landing page with interactive feature switcher tabs, live ROI/usage calculator slider, monthly/yearly pricing toggle cards, customer testimonials, FAQ accordion, and interactive Start Free Trial modal.',
    blueprintPreview:
      'হাই-কনভার্টিং SaaS হিরো, টগলযোগ্য মাসিক/বাৎসরিক প্রাইসিং প্ল্যান, ইন্টারেক্টিভ ডেমো ট্যাব ও ট্রায়াল সাইন-আপ মডাল।',
  },
  {
    id: 'business-dashboard',
    title: 'বিজনেস ও হিসাব ড্যাশবোর্ড',
    badge: 'অ্যাডমিন',
    siteName: 'BizTrack Pro',
    category: 'dashboard',
    designStyle: 'corporate',
    colorTheme: 'cyan',
    siteLanguage: 'bn+en',
    features: ['cards', 'search', 'order-form'],
    prompt:
      'একটি আধুনিক বিজনেস সেলস, ইনভয়েস ও দৈনিক আয়-ব্যয় ম্যানেজমেন্ট ড্যাশবোর্ড তৈরি করো। উপরে KPI কার্ড (মোট বিক্রি, খরচ, নিট লাভ, অর্ডার সংখ্যা), CSS চার্ট গ্রাফ, নতুন এন্ট্রি যোগ করার ফর্ম এবং ফিল্টারযোগ্য লেনদেন টেবিল (localStorage সেভসহ) থাকবে।',
    blueprintPreview:
      'সাইডবার ও টপ KPI স্ট্যাটাস কার্ড, ভিজ্যুয়াল সেলস বার চার্ট, নতুন এন্ট্রি যোগ ও সার্চযোগ্য হিসাব টেবিল (ব্রাউজার সেভসহ)।',
  },
];

const DEFAULT_STARTER_FILES: ProjectFile[] = [
  {
    path: 'index.html',
    content: `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SAKIB AI PRO Project</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="container">
    <div class="card">
      <h1>স্বাগতম — SAKIB AI PRO</h1>
      <p>এখানে আপনার HTML, CSS, JavaScript অথবা Python কোড লিখুন কিংবা বাম দিক থেকে AI দিয়ে নতুন ওয়েবসাইট তৈরি করুন।</p>
      <button id="demoBtn" type="button">ইন্টারঅ্যাক্টিভ টেস্ট</button>
      <p id="statusText"></p>
    </div>
  </main>
  <script src="script.js"></script>
</body>
</html>`,
  },
  {
    path: 'styles.css',
    content: `* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Segoe UI', system-ui, sans-serif;
  background: linear-gradient(135deg, #0f172a, #1e293b);
  color: #f8fafc;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}
.container { max-width: 640px; width: 100%; }
.card {
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(56, 189, 248, 0.3);
  border-radius: 16px;
  padding: 32px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
}
h1 { font-size: 1.75rem; margin-bottom: 12px; color: #38bdf8; }
p { color: #cbd5e1; line-height: 1.6; margin-bottom: 20px; }
button {
  background: linear-gradient(90deg, #10b981, #06b6d4);
  color: #020617;
  font-weight: 700;
  border: none;
  padding: 12px 20px;
  border-radius: 10px;
  cursor: pointer;
}
#statusText { margin-top: 14px; color: #34d399; font-weight: 600; }`,
  },
  {
    path: 'script.js',
    content: `const btn = document.getElementById('demoBtn');
const status = document.getElementById('statusText');
let clicks = 0;
if (btn && status) {
  btn.addEventListener('click', () => {
    clicks += 1;
    status.textContent = 'বাটন কাজ করছে! মোট ক্লিক: ' + clicks;
  });
}`,
  },
];

function detectMonacoLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.xml') || lower.endsWith('.svg')) return 'xml';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.kt')) return 'kotlin';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.gradle')) return 'groovy';
  return 'plaintext';
}

function buildLivePreviewSrcDoc(files: ProjectFile[]): string {
  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('/index.html')) ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  if (!htmlFile) {
    return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;background:#0f172a;color:#e2e8f0;"><h3>কোনো HTML ফাইল পাওয়া যায়নি</h3><p>Live Preview দেখার জন্য প্রজেক্টে একটি <code>index.html</code> ফাইল যুক্ত করুন।</p></body></html>`;
  }

  let html = htmlFile.content;

  // Inline local CSS & JS references so srcDoc iframe runs self-contained scripts & styles cleanly
  for (const file of files) {
    const baseName = file.path.split('/').pop() || file.path;
    const escapedFull = file.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedBase = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (file.path.toLowerCase().endsWith('.css')) {
      const linkRegex = new RegExp(
        `<link[^>]+href=["'](?:\\.\\/)?(?:${escapedFull}|${escapedBase})["'][^>]*>`,
        'gi'
      );
      if (linkRegex.test(html)) {
        html = html.replace(linkRegex, `<style>\n${file.content}\n</style>`);
      } else if (!html.includes(file.content.slice(0, 60))) {
        html = html.replace('</head>', `<style>\n${file.content}\n</style>\n</head>`);
      }
    }

    if (file.path.toLowerCase().endsWith('.js')) {
      const scriptRegex = new RegExp(
        `<script[^>]+src=["'](?:\\.\\/)?(?:${escapedFull}|${escapedBase})["'][^>]*>\\s*<\\/script>`,
        'gi'
      );
      if (scriptRegex.test(html)) {
        html = html.replace(scriptRegex, `<script>\n${file.content}\n</script>`);
      }
    }
  }

  return html;
}

function extractCodeBlocksFromMarkdown(text: string): Array<{ lang: string; code: string }> {
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  const blocks: Array<{ lang: string; code: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    blocks.push({
      lang: (match[1] || 'txt').toLowerCase(),
      code: match[2].trim(),
    });
  }
  return blocks;
}

function extractWebsiteFilesFromMessage(text: string): ProjectFile[] | null {
  const blocks = extractCodeBlocksFromMarkdown(text);
  const files: ProjectFile[] = [];

  const htmlBlock = blocks.find((b) => b.lang === 'html' || b.lang === 'htm');
  const cssBlock = blocks.find((b) => b.lang === 'css');
  const jsBlock = blocks.find((b) => b.lang === 'js' || b.lang === 'javascript');

  if (htmlBlock && htmlBlock.code.length > 40 && htmlBlock.code.includes('<')) {
    files.push({ path: 'index.html', content: htmlBlock.code });
    if (cssBlock && cssBlock.code) {
      files.push({ path: 'styles.css', content: cssBlock.code });
    }
    if (jsBlock && jsBlock.code) {
      files.push({ path: 'script.js', content: jsBlock.code });
    }
    return files;
  }

  // Fallback for raw HTML outside markdown fences
  const rawMatch = /(?:<!doctype\s+html[\s\S]*?<\/html>|<html[\s\S]*?<\/html>)/i.exec(text);
  if (rawMatch && rawMatch[0].length > 60) {
    files.push({ path: 'index.html', content: rawMatch[0].trim() });
    return files;
  }

  return null;
}

export const AIProWorkspace: React.FC<{ onNotify?: (msg: string) => void }> = ({ onNotify }) => {
  const [section, setSection] = useState<WorkspaceSection>('chat');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem(LOCAL_THEME_KEY);
    if (saved === 'light') return false;
    return true;
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isWorkspaceFullscreen, setIsWorkspaceFullscreen] = useState(false);
  const [fullscreenPreviewModal, setFullscreenPreviewModal] = useState<{
    title: string;
    files: ProjectFile[];
  } | null>(null);
  const [fullscreenPreviewViewport, setFullscreenPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  // Firebase Auth & Cloud Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Server AI Status & Models
  const [models, setModels] = useState<AiModelOption[]>([
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', description: 'ডিফল্ট দ্রুত মডেল', paidTier: false },
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', description: 'হালকা ও দ্রুত', paidTier: false },
    { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Pro)', description: 'প্রো রিজনিং', paidTier: true },
    { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deep)', description: 'ডিপ আর্কিটেকচার', paidTier: true },
  ]);
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(true);
  const [aiServiceEnabled, setAiServiceEnabled] = useState<boolean>(true);
  const [quotaInfo, setQuotaInfo] = useState({ usedToday: 0, dailyLimitPerUser: 100, remainingToday: 100 });
  const [netlifyEnvConfigured, setNetlifyEnvConfigured] = useState(false);
  const [githubEnvConfigured, setGithubEnvConfigured] = useState(false);

  // Chat State
  const [chatSessions, setChatSessions] = useState<CloudChatSession[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_CHATS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });
  const [activeChatId, setActiveChatId] = useState<string>(() => `chat_${Date.now().toString(36)}`);
  const [messages, setMessages] = useState<CloudChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLang, setChatLang] = useState<'auto' | 'bn' | 'en'>('auto');
  const [chatAttachment, setChatAttachment] = useState<File | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Projects State
  const [savedProjects, setSavedProjects] = useState<ActiveProjectState[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_PROJECTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [activeProject, setActiveProject] = useState<ActiveProjectState>({
    name: 'My SAKIB AI Project',
    type: 'website',
    prompt: '',
    files: DEFAULT_STARTER_FILES,
    updatedAt: new Date().toISOString(),
  });
  const [selectedFilePath, setSelectedFilePath] = useState<string>('index.html');
  const [editorLayout, setEditorLayout] = useState<EditorLayout>('split');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [newFileName, setNewFileName] = useState('');
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Website Builder State
  const [webSiteName, setWebSiteName] = useState('');
  const [webCategory, setWebCategory] = useState('ecommerce');
  const [webDesignStyle, setWebDesignStyle] = useState('modern-dark');
  const [webColorTheme, setWebColorTheme] = useState('emerald');
  const [webLanguage, setWebLanguage] = useState('bn+en');
  const [webFeatures, setWebFeatures] = useState<string[]>(['hero', 'cards', 'search', 'order-form', 'faq']);
  const [webIdeaTopic, setWebIdeaTopic] = useState('');
  const [webBlueprintPreview, setWebBlueprintPreview] = useState('');
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [isSuggestingIdea, setIsSuggestingIdea] = useState(false);
  const [webPrompt, setWebPrompt] = useState('');
  const [webIncludeBackend, setWebIncludeBackend] = useState(false);
  const [isBuildingWebsite, setIsBuildingWebsite] = useState(false);
  const [websiteBuildError, setWebsiteBuildError] = useState<string | null>(null);

  // Android App Builder State
  const [appName, setAppName] = useState('');
  const [appPackage, setAppPackage] = useState('');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [appPrompt, setAppPrompt] = useState('');
  const [appLogoFile, setAppLogoFile] = useState<File | null>(null);
  const [appLogoPreview, setAppLogoPreview] = useState<string | null>(null);
  const [isBuildingApp, setIsBuildingApp] = useState(false);
  const [appBuildError, setAppBuildError] = useState<string | null>(null);

  // Code Editor AI Assistant State
  const [codeAssistInstruction, setCodeAssistInstruction] = useState('');
  const [isAssistingCode, setIsAssistingCode] = useState(false);
  const [codeAssistFeedback, setCodeAssistFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Publish Modal State
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishTab, setPublishTab] = useState<PublishTab>('netlify');
  const [netlifyTokenInput, setNetlifyTokenInput] = useState('');
  const [githubTokenInput, setGithubTokenInput] = useState('');
  const [githubRepoName, setGithubRepoName] = useState('');
  const [githubPrivate, setGithubPrivate] = useState(false);
  const [customServerSlug, setCustomServerSlug] = useState('');
  const [publishStatus, setPublishStatus] = useState<'idle' | 'publishing' | 'success' | 'error'>('idle');
  const [publishResult, setPublishResult] = useState<{ url?: string; repoUrl?: string; message: string } | null>(null);

  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasInitializedDefaultModelRef = useRef(false);

  const activeUserId = authUser?.uid || 'guest';
  const activeUserLabel = authUser?.email || authUser?.displayName || 'Guest User';

  // Sync Dark/Light Mode with documentElement
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDarkMode);
      localStorage.setItem(LOCAL_THEME_KEY, isDarkMode ? 'dark' : 'light');
    }
  }, [isDarkMode]);

  // Escape key closes Fullscreen Preview Modal or Fullscreen Workspace
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullscreenPreviewModal) {
          setFullscreenPreviewModal(null);
        } else if (isWorkspaceFullscreen) {
          setIsWorkspaceFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenPreviewModal, isWorkspaceFullscreen]);

  // Fetch AI PRO server status & user projects
  const refreshStatus = async (uid = activeUserId) => {
    try {
      const res = await fetch(`/api/ai-pro/status?userId=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (data.success && data.data) {
        const d = data.data;
        if (Array.isArray(d.models) && d.models.length > 0) setModels(d.models);
        if (d.defaultModel && !hasInitializedDefaultModelRef.current) {
          hasInitializedDefaultModelRef.current = true;
          setSelectedModel(d.defaultModel);
        }
        setGeminiConfigured(Boolean(d.geminiConfigured));
        setAiServiceEnabled(d.enabled !== false);
        setQuotaInfo({
          usedToday: Number(d.usedToday || 0),
          dailyLimitPerUser: Number(d.dailyLimitPerUser || 100),
          remainingToday: Number(d.remainingToday ?? 100),
        });
        setNetlifyEnvConfigured(Boolean(d.netlifyEnvConfigured));
        setGithubEnvConfigured(Boolean(d.githubEnvConfigured));
      }
    } catch {}
  };

  const refreshServerProjects = async (uid = activeUserId) => {
    try {
      const res = await fetch(`/api/ai-pro/projects?userId=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setSavedProjects((prev) => {
          const map = new Map<string, ActiveProjectState>();
          for (const p of data.data) {
            if (p?.id) map.set(p.id, p);
          }
          for (const p of prev) {
            if (p?.id && !map.has(p.id)) map.set(p.id, p);
          }
          return Array.from(map.values()).slice(0, 40);
        });
      }
    } catch {}
  };

  useEffect(() => {
    refreshStatus(activeUserId);
    refreshServerProjects(activeUserId);
  }, [activeUserId]);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = subscribeAuthState(async (user) => {
      setAuthUser(user);
      if (user) {
        try {
          const [cloudChats, cloudProjects] = await Promise.all([
            loadCloudChatSessions(user.uid),
            loadCloudAiProjects(user.uid),
          ]);
          if (cloudChats.length > 0) {
            setChatSessions((prev) => {
              const map = new Map<string, CloudChatSession>();
              for (const c of cloudChats) map.set(c.id, c);
              for (const c of prev) if (!map.has(c.id)) map.set(c.id, c);
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
              );
            });
          }
          if (cloudProjects.length > 0) {
            setSavedProjects((prev) => {
              const map = new Map<string, ActiveProjectState>();
              for (const p of cloudProjects) {
                map.set(p.id, {
                  id: p.id,
                  name: p.name,
                  type: p.type,
                  prompt: p.prompt,
                  files: p.files,
                  publishUrl: p.publishUrl,
                  githubUrl: p.githubUrl,
                  updatedAt: p.updatedAt,
                });
              }
              for (const p of prev) if (p.id && !map.has(p.id)) map.set(p.id, p);
              return Array.from(map.values());
            });
          }
        } catch {}
      }
    });
    return () => unsub();
  }, []);

  // Persist local cache safely
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(chatSessions.slice(0, 30)));
    } catch {}
  }, [chatSessions]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(savedProjects.slice(0, 25)));
    } catch {}
  }, [savedProjects]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const activeFile = useMemo(() => {
    return activeProject.files.find((f) => f.path === selectedFilePath) || activeProject.files[0] || null;
  }, [activeProject.files, selectedFilePath]);

  const previewSrcDoc = useMemo(() => {
    return buildLivePreviewSrcDoc(activeProject.files);
  }, [activeProject.files]);

  const upsertChatSession = (nextMessages: CloudChatMessage[], sessionId = activeChatId) => {
    if (nextMessages.length === 0) return;
    const firstUserMsg = nextMessages.find((m) => m.role === 'user')?.text || 'New Chat';
    const title = firstUserMsg.replace(/\s+/g, ' ').trim().slice(0, 46) || 'নতুন চ্যাট';
    const now = new Date().toISOString();
    const session: CloudChatSession = {
      id: sessionId,
      userId: activeUserId,
      title,
      model: selectedModel,
      messages: nextMessages,
      createdAt: chatSessions.find((c) => c.id === sessionId)?.createdAt || now,
      updatedAt: now,
    };

    setChatSessions((prev) => [session, ...prev.filter((c) => c.id !== sessionId)].slice(0, 35));
    if (authUser) {
      saveCloudChatSession(session).catch(() => {});
    }
  };

  const persistProject = (proj: ActiveProjectState) => {
    const withId: ActiveProjectState = {
      ...proj,
      id: proj.id || `proj_${Date.now().toString(36)}`,
      updatedAt: new Date().toISOString(),
    };
    setActiveProject(withId);
    setSavedProjects((prev) => [withId, ...prev.filter((p) => p.id !== withId.id)].slice(0, 30));
    if (authUser && withId.id) {
      const cloudProj: CloudAiProject = {
        id: withId.id,
        userId: authUser.uid,
        name: withId.name,
        type: withId.type,
        prompt: withId.prompt,
        files: withId.files,
        publishUrl: withId.publishUrl,
        githubUrl: withId.githubUrl,
        apkDownloadUrl: withId.apkBuild?.downloadUrl,
        createdAt: withId.updatedAt,
        updatedAt: withId.updatedAt,
      };
      saveCloudAiProject(cloudProj).catch(() => {});
    }
  };

  const handleGoogleAuth = async () => {
    setAuthLoading(true);
    try {
      if (authUser) {
        await signOutFirebase();
        onNotify?.('সফলভাবে সাইন আউট করা হয়েছে।');
      } else {
        await signInWithGooglePopup();
        onNotify?.('Google অ্যাকাউন্টের সাথে সফলভাবে সংযুক্ত হয়েছে!');
      }
    } catch (err: any) {
      onNotify?.(`Auth ত্রুটি: ${err?.message || 'লগইন সম্পন্ন করা যায়নি।'}`);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleNewChat = () => {
    const newId = `chat_${Date.now().toString(36)}`;
    setActiveChatId(newId);
    setMessages([]);
    setChatAttachment(null);
    setSection('chat');
    setSidebarOpen(false);
  };

  const handleSelectChat = (sess: CloudChatSession) => {
    setActiveChatId(sess.id);
    setMessages(sess.messages);
    if (sess.model) setSelectedModel(sess.model);
    setSection('chat');
    setSidebarOpen(false);
  };

  const handleDeleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setChatSessions((prev) => prev.filter((c) => c.id !== id));
    if (activeChatId === id) {
      handleNewChat();
    }
    if (authUser) {
      deleteCloudChatSession(id).catch(() => {});
    }
  };

  const buildChatRequestInit = (
    prompt: string,
    baseMessages: CloudChatMessage[],
    attachFile: File | null,
    modelId: string,
    signal: AbortSignal
  ): RequestInit => {
    const cleanHistory = baseMessages
      .filter((m) => !m.error && m.text.trim())
      .slice(-20)
      .map((m) => ({ role: m.role, text: m.text }));

    if (!attachFile) {
      return {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          model: modelId,
          language: chatLang,
          userId: activeUserId,
          userLabel: activeUserLabel,
          history: cleanHistory,
        }),
        signal,
      };
    }

    const formData = new FormData();
    formData.append('prompt', prompt);
    formData.append('model', modelId);
    formData.append('language', chatLang);
    formData.append('userId', activeUserId);
    formData.append('userLabel', activeUserLabel);
    formData.append('history', JSON.stringify(cleanHistory));
    formData.append('attachment', attachFile);
    return {
      method: 'POST',
      body: formData,
      signal,
    };
  };

  const fetchStandardChatReply = async (
    prompt: string,
    baseMessages: CloudChatMessage[],
    attachFile: File | null,
    modelId: string,
    signal: AbortSignal
  ) => {
    let lastNetworkErr: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(
          '/api/ai-pro/chat',
          buildChatRequestInit(prompt, baseMessages, attachFile, modelId, signal)
        );
        const rawText = await res.text();
        let data: any = null;
        try {
          data = JSON.parse(rawText);
        } catch {}
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || `AI সার্ভার ত্রুটি (HTTP ${res.status})`);
        }
        return data.data as { reply: string; model?: string; usage?: any };
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err;
        lastNetworkErr = err;
        const msg = String(err?.message || '').toLowerCase();
        if (attempt === 0 && (msg.includes('failed to fetch') || msg.includes('network'))) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        throw err;
      }
    }
    throw lastNetworkErr || new Error('AI অনুরোধ ব্যর্থ হয়েছে।');
  };

  const sendChatPrompt = async (
    promptText: string,
    baseMessages: CloudChatMessage[],
    attachFile: File | null,
    overrideModel?: string
  ) => {
    const trimmed = promptText.trim();
    if (!trimmed && !attachFile) return;

    const activeModel = overrideModel || selectedModel;

    const userMsg: CloudChatMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      text: trimmed || `Uploaded file: ${attachFile?.name}`,
      timestamp: new Date().toISOString(),
      attachmentName: attachFile?.name,
    };

    const assistantId = `m_a_${Date.now() + 1}`;
    const assistantPlaceholder: CloudChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      timestamp: new Date().toISOString(),
      model: activeModel,
    };

    const nextWithUser = [...baseMessages, userMsg];
    setMessages([...nextWithUser, assistantPlaceholder]);
    setIsStreaming(true);

    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const isZip = attachFile?.name.toLowerCase().endsWith('.zip');
      if (isZip) {
        const result = await fetchStandardChatReply(
          userMsg.text,
          baseMessages,
          attachFile,
          activeModel,
          controller.signal
        );
        const finalMessages = nextWithUser.concat({
          ...assistantPlaceholder,
          text: result.reply,
          model: result.model || activeModel,
        });
        setMessages(finalMessages);
        upsertChatSession(finalMessages);
        refreshStatus();
        return;
      }

      let accumulatedText = '';
      let streamError: string | null = null;
      let resolvedModel = activeModel;

      try {
        const res = await fetch(
          '/api/ai-pro/chat/stream',
          buildChatRequestInit(userMsg.text, baseMessages, attachFile, activeModel, controller.signal)
        );

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok && !contentType.includes('text/event-stream')) {
          const errJson = await res.json().catch(() => null);
          throw new Error(errJson?.message || `HTTP ${res.status}`);
        }

        const reader = res.body?.getReader();
        if (reader) {
          const decoder = new TextDecoder();
          let buffer = '';

          const processSseFrame = (frame: string) => {
            const cleanFrame = frame.trim();
            if (!cleanFrame) return;
            const lines = cleanFrame.split(/\r?\n/);
            let evtName = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith(':')) continue;
              if (line.startsWith('event:')) {
                evtName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trimStart());
              }
            }
            const dataLine = dataLines.join('\n').trim();
            if (!dataLine || dataLine === '[DONE]') return;
            try {
              const payload = JSON.parse(dataLine);
              if (evtName === 'chunk' && payload.text) {
                accumulatedText += payload.text;
                if (payload.model) resolvedModel = payload.model;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, text: accumulatedText, model: resolvedModel } : m
                  )
                );
              } else if (evtName === 'error') {
                streamError = payload.message || 'AI উত্তর তৈরিতে ত্রুটি হয়েছে।';
              } else if (evtName === 'done') {
                if (payload.model) resolvedModel = payload.model;
                if (payload.usage) {
                  setQuotaInfo((q) => ({
                    ...q,
                    usedToday: payload.usage.usedToday ?? q.usedToday,
                    dailyLimitPerUser: payload.usage.dailyLimit ?? q.dailyLimitPerUser,
                    remainingToday: payload.usage.remainingToday ?? q.remainingToday,
                  }));
                }
              }
            } catch {}
          };

          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              buffer += decoder.decode();
              break;
            }
            buffer += decoder.decode(value, { stream: true });

            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() || '';
            for (const frame of frames) {
              processSseFrame(frame);
            }
          }

          if (buffer.trim()) {
            for (const frame of buffer.split(/\r?\n\r?\n/)) {
              processSseFrame(frame);
            }
          }
        }
      } catch (streamAttemptErr: any) {
        if (streamAttemptErr?.name === 'AbortError') throw streamAttemptErr;
        // If stream failed before producing text (e.g. network/Failed to fetch/proxy reset), fall back to /api/ai-pro/chat
        if (!accumulatedText.trim()) {
          streamError = null;
        }
      }

      if (streamError && !accumulatedText.trim()) {
        throw new Error(streamError);
      }

      // Automatically use standard JSON /api/ai-pro/chat if SSE returned nothing or failed to fetch
      if (!accumulatedText.trim()) {
        const fallbackData = await fetchStandardChatReply(
          userMsg.text,
          baseMessages,
          attachFile,
          activeModel,
          controller.signal
        );
        accumulatedText = fallbackData.reply;
        if (fallbackData.model) resolvedModel = fallbackData.model;
      }

      const finalMessages = nextWithUser.concat({
        ...assistantPlaceholder,
        text: accumulatedText,
        model: resolvedModel,
      });
      setMessages(finalMessages);
      upsertChatSession(finalMessages);
      refreshStatus();
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      const rawMsg = String(err?.message || '');
      const errText =
        rawMsg.toLowerCase().includes('failed to fetch')
          ? 'সার্ভারের সাথে সংযোগ বিচ্ছিন্ন হয়েছে (Failed to fetch)। অনুগ্রহ করে ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'
          : rawMsg || 'AI অনুরোধ ব্যর্থ হয়েছে।';
      const failedMessages = nextWithUser.concat({
        ...assistantPlaceholder,
        text: errText,
        error: true,
      });
      setMessages(failedMessages);
      refreshStatus();
    } finally {
      setIsStreaming(false);
      chatAbortRef.current = null;
    }
  };

  const handleChatSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    if (!chatInput.trim() && !chatAttachment) return;
    const textToSend = chatInput;
    const fileToSend = chatAttachment;
    setChatInput('');
    setChatAttachment(null);
    sendChatPrompt(textToSend, messages, fileToSend);
  };

  const handleRegenerate = (assistantIdx: number, overrideModel?: string) => {
    if (isStreaming) return;
    // Find nearest preceding user message
    let userIdx = -1;
    for (let i = assistantIdx - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        userIdx = i;
        break;
      }
    }
    if (userIdx === -1) return;
    const priorHistory = messages.slice(0, userIdx);
    const promptToRetry = messages[userIdx].text;
    sendChatPrompt(promptToRetry, priorHistory, null, overrideModel);
  };

  const handleOpenCodeInEditor = (code: string, lang: string) => {
    const extMap: Record<string, string> = {
      html: 'index.html',
      css: 'styles.css',
      javascript: 'script.js',
      js: 'script.js',
      typescript: 'app.ts',
      ts: 'app.ts',
      python: 'main.py',
      py: 'main.py',
      java: 'MainActivity.java',
      xml: 'AndroidManifest.xml',
      json: 'package.json',
    };
    const targetName = extMap[lang] || `snippet.${lang || 'txt'}`;
    const updatedFiles = [...activeProject.files];
    const existingIdx = updatedFiles.findIndex((f) => f.path === targetName);
    if (existingIdx >= 0) {
      updatedFiles[existingIdx] = { path: targetName, content: code };
    } else {
      updatedFiles.unshift({ path: targetName, content: code });
    }
    persistProject({
      ...activeProject,
      type: 'code',
      files: updatedFiles,
    });
    setSelectedFilePath(targetName);
    setSection('editor');
    onNotify?.(`✅ ${targetName} Code Editor-এ লোড হয়েছে!`);
  };

  const handleOpenExtractedWebsiteInEditor = (files: ProjectFile[], title = 'AI Chat Website') => {
    if (!files || files.length === 0) return;
    const nextProj: ActiveProjectState = {
      id: `proj_${Date.now().toString(36)}`,
      name: title,
      type: 'website',
      prompt: 'Generated via AI Chat',
      files,
      updatedAt: new Date().toISOString(),
    };
    persistProject(nextProj);
    setSelectedFilePath(files.find((f) => f.path.endsWith('.html'))?.path || files[0].path);
    setFullscreenPreviewModal(null);
    setSection('editor');
    onNotify?.(`✅ সম্পূর্ণ ওয়েবসাইট (${files.length} ফাইল) Code Editor-এ লোড হয়েছে!`);
  };

  const applyWebsiteIdeaPreset = (preset: WebsiteIdeaPreset) => {
    setSelectedIdeaId(preset.id);
    setWebSiteName(preset.siteName);
    setWebCategory(preset.category);
    setWebDesignStyle(preset.designStyle);
    setWebColorTheme(preset.colorTheme);
    setWebLanguage(preset.siteLanguage);
    setWebFeatures(preset.features);
    setWebPrompt(preset.prompt);
    setWebBlueprintPreview(preset.blueprintPreview);
    setWebsiteBuildError(null);
    onNotify?.(`💡 "${preset.title}" আইডিয়া ফর্মে সেট হয়েছে!`);
  };

  const toggleWebFeature = (featId: string) => {
    setWebFeatures((prev) =>
      prev.includes(featId) ? prev.filter((item) => item !== featId) : [...prev, featId]
    );
  };

  const handleSuggestWebsiteIdea = async () => {
    setIsSuggestingIdea(true);
    setWebsiteBuildError(null);
    try {
      const res = await fetch('/api/ai-pro/suggest-website-idea', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: webIdeaTopic.trim() || webPrompt.trim() || undefined,
          category: webCategory,
          siteLanguage: webLanguage,
          model: selectedModel,
          userId: activeUserId,
          userLabel: activeUserLabel,
        }),
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {}
      if (!res.ok || !data?.success || !data?.data?.idea) {
        throw new Error(data?.message || `আইডিয়া সাজাতে সমস্যা হয়েছে (HTTP ${res.status})।`);
      }

      const idea = data.data.idea;
      setSelectedIdeaId('ai-generated');
      if (idea.siteName) setWebSiteName(idea.siteName);
      if (idea.category && WEBSITE_CATEGORY_OPTIONS.some((c) => c.id === idea.category)) {
        setWebCategory(idea.category);
      }
      if (idea.designStyle && WEBSITE_STYLE_OPTIONS.some((s) => s.id === idea.designStyle)) {
        setWebDesignStyle(idea.designStyle);
      }
      if (idea.colorTheme && WEBSITE_THEME_OPTIONS.some((t) => t.id === idea.colorTheme)) {
        setWebColorTheme(idea.colorTheme);
      }
      if (idea.siteLanguage && WEBSITE_LANGUAGE_OPTIONS.some((l) => l.id === idea.siteLanguage)) {
        setWebLanguage(idea.siteLanguage);
      }
      if (Array.isArray(idea.features) && idea.features.length > 0) {
        const validFeatures = idea.features.filter((f: string) =>
          WEBSITE_FEATURE_OPTIONS.some((opt) => opt.id === f)
        );
        if (validFeatures.length > 0) setWebFeatures(validFeatures);
      }
      if (idea.prompt) setWebPrompt(idea.prompt);
      if (idea.blueprintPreview) setWebBlueprintPreview(idea.blueprintPreview);
      refreshStatus();
      onNotify?.('✨ AI আপনার ফর্মে সম্পূর্ণ ওয়েবসাইট আইডিয়া সাজিয়ে দিয়েছে!');
    } catch (err: any) {
      setWebsiteBuildError(err?.message || 'AI দিয়ে আইডিয়া তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setIsSuggestingIdea(false);
    }
  };

  const activeCategoryLabel =
    WEBSITE_CATEGORY_OPTIONS.find((c) => c.id === webCategory)?.label || 'কাস্টম ওয়েবসাইট';
  const activeStyleLabel =
    WEBSITE_STYLE_OPTIONS.find((s) => s.id === webDesignStyle)?.label || 'মডার্ন ডার্ক';
  const activeThemeLabel =
    WEBSITE_THEME_OPTIONS.find((t) => t.id === webColorTheme)?.label || 'এমেরাল্ড গ্রিন';
  const activeLangLabel =
    WEBSITE_LANGUAGE_OPTIONS.find((l) => l.id === webLanguage)?.label || 'বাংলা + English';
  const activeFeatureLabels = WEBSITE_FEATURE_OPTIONS.filter((f) => webFeatures.includes(f.id)).map(
    (f) => f.label
  );

  // Website Builder Action
  const handleBuildWebsite = async (e: React.FormEvent, useExisting = false) => {
    e.preventDefault();
    if (!webPrompt.trim()) return;
    setIsBuildingWebsite(true);
    setWebsiteBuildError(null);

    try {
      const res = await fetch('/api/ai-pro/build-website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: webPrompt.trim(),
          siteName: webSiteName.trim() || undefined,
          category: webCategory,
          designStyle: webDesignStyle,
          colorTheme: webColorTheme,
          siteLanguage: webLanguage,
          features: webFeatures,
          includeBackend: webIncludeBackend,
          existingFiles: useExisting ? activeProject.files : undefined,
          model: selectedModel,
          userId: activeUserId,
          userLabel: activeUserLabel,
        }),
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {}
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `ওয়েবসাইট তৈরি ব্যর্থ হয়েছে (HTTP ${res.status})।`);
      }

      const proj = data.data.project;
      const newState: ActiveProjectState = {
        id: proj.id,
        name: proj.name,
        type: 'website',
        prompt: proj.prompt,
        files: proj.files,
        zipDownloadUrl: proj.zipDownloadUrl,
        summary: data.data.summary,
        updatedAt: proj.updatedAt,
      };
      persistProject(newState);
      setSelectedFilePath(proj.files.find((f: ProjectFile) => f.path.endsWith('index.html'))?.path || proj.files[0]?.path || 'index.html');
      refreshStatus();
      onNotify?.(`🎉 ওয়েবসাইট "${proj.name}" সফলভাবে তৈরি হয়েছে!`);
    } catch (err: any) {
      setWebsiteBuildError(err?.message || 'ওয়েবসাইট তৈরিতে সমস্যা হয়েছে।');
    } finally {
      setIsBuildingWebsite(false);
    }
  };

  // Android App Builder Action
  const handleBuildAndroidApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appPrompt.trim()) return;
    setIsBuildingApp(true);
    setAppBuildError(null);

    try {
      const fd = new FormData();
      fd.append('prompt', appPrompt.trim());
      fd.append('appName', appName.trim() || 'SAKIB AI App');
      if (appPackage.trim()) fd.append('packageName', appPackage.trim());
      fd.append('versionName', appVersion.trim() || '1.0.0');
      fd.append('model', selectedModel);
      fd.append('userId', activeUserId);
      fd.append('userLabel', activeUserLabel);
      if (appLogoFile) {
        fd.append('iconFile', appLogoFile);
      }

      const res = await fetch('/api/ai-pro/build-app', {
        method: 'POST',
        body: fd,
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {}
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `Android App তৈরি ব্যর্থ হয়েছে (HTTP ${res.status})।`);
      }

      const proj = data.data.project;
      const newState: ActiveProjectState = {
        id: proj.id,
        name: proj.name,
        type: 'android',
        prompt: proj.prompt,
        files: proj.files,
        zipDownloadUrl: proj.zipDownloadUrl,
        apkBuild: data.data.apkBuild || null,
        apkBuildError: data.data.apkBuildError || null,
        summary: data.data.summary,
        updatedAt: proj.updatedAt,
      };
      persistProject(newState);
      setSelectedFilePath(
        proj.files.find((f: ProjectFile) => f.path.endsWith('MainActivity.java'))?.path || proj.files[0]?.path || ''
      );
      refreshStatus();
      if (data.data.apkBuild?.downloadUrl) {
        onNotify?.(`📱 আসল APK ও Android Studio কোড তৈরি হয়েছে: ${data.data.apkBuild.fileName}`);
      } else {
        onNotify?.('📦 Android Studio সোর্স কোড তৈরি হয়েছে, তবে APK বিল্ডে ত্রুটি দেখা দিয়েছে।');
      }
    } catch (err: any) {
      setAppBuildError(err?.message || 'Android App তৈরিতে ত্রুটি হয়েছে।');
    } finally {
      setIsBuildingApp(false);
    }
  };

  // Code Editor AI Assist
  const handleCodeAssist = async (action: 'generate' | 'fix' | 'explain') => {
    if (!activeFile) return;
    setIsAssistingCode(true);
    setCodeAssistFeedback(null);

    try {
      const instruction =
        codeAssistInstruction.trim() ||
        (action === 'fix'
          ? 'Find and fix any bugs, broken buttons, syntax errors, or responsiveness issues in this file.'
          : action === 'explain'
          ? 'Explain how this file works and suggest improvements.'
          : 'Generate clean production code for this file.');

      const res = await fetch('/api/ai-pro/code-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          fileName: activeFile.path,
          code: activeFile.content,
          instruction,
          model: selectedModel,
          userId: activeUserId,
          userLabel: activeUserLabel,
        }),
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {}
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `কোড অ্যাসিস্ট ব্যর্থ হয়েছে (HTTP ${res.status})।`);
      }

      if (action !== 'explain' && typeof data.data.updatedCode === 'string') {
        const updatedFiles = activeProject.files.map((f) =>
          f.path === activeFile.path ? { ...f, content: data.data.updatedCode } : f
        );
        persistProject({ ...activeProject, files: updatedFiles });
      }
      setCodeAssistFeedback({ text: data.data.explanation || 'কোড আপডেট সম্পন্ন হয়েছে!' });
      refreshStatus();
    } catch (err: any) {
      setCodeAssistFeedback({ text: err?.message || 'AI কোড অ্যাসিস্টে সমস্যা হয়েছে।', isError: true });
    } finally {
      setIsAssistingCode(false);
    }
  };

  // File CRUD in Code Editor
  const handleUpdateFileContent = (val: string | undefined) => {
    if (!activeFile || val === undefined) return;
    const updatedFiles = activeProject.files.map((f) =>
      f.path === activeFile.path ? { ...f, content: val } : f
    );
    setActiveProject((prev) => ({ ...prev, files: updatedFiles, updatedAt: new Date().toISOString() }));
  };

  const handleCreateFile = () => {
    const clean = newFileName.trim().replace(/^\/+/, '');
    if (!clean) return;
    if (activeProject.files.some((f) => f.path === clean)) {
      onNotify?.('এই নামে ফাইল ইতিমধ্যেই রয়েছে।');
      return;
    }
    const nextFiles = [...activeProject.files, { path: clean, content: '' }];
    persistProject({ ...activeProject, files: nextFiles });
    setSelectedFilePath(clean);
    setNewFileName('');
    setShowNewFileInput(false);
  };

  const handleConfirmRename = (oldPath: string) => {
    const clean = renameValue.trim().replace(/^\/+/, '');
    setRenamingPath(null);
    if (!clean || clean === oldPath) return;
    if (activeProject.files.some((f) => f.path === clean)) {
      onNotify?.('এই নামে আরেকটি ফাইল আছে।');
      return;
    }
    const nextFiles = activeProject.files.map((f) => (f.path === oldPath ? { ...f, path: clean } : f));
    persistProject({ ...activeProject, files: nextFiles });
    if (selectedFilePath === oldPath) setSelectedFilePath(clean);
  };

  const handleDeleteFile = (targetPath: string) => {
    if (activeProject.files.length <= 1) {
      onNotify?.('প্রজেক্টে অন্তত একটি ফাইল থাকতে হবে।');
      return;
    }
    const nextFiles = activeProject.files.filter((f) => f.path !== targetPath);
    persistProject({ ...activeProject, files: nextFiles });
    if (selectedFilePath === targetPath) {
      setSelectedFilePath(nextFiles[0]?.path || '');
    }
  };

  const handleDownloadProjectZip = async (projectToZip: ActiveProjectState = activeProject) => {
    try {
      const slug =
        projectToZip.name
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '-')
          .replace(/^-|-$/g, '') || 'sakib-ai-project';
      const res = await fetch('/api/ai-pro/package-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: projectToZip.name,
          files: projectToZip.files,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.message || 'ZIP ডাউনলোড ব্যর্থ');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onNotify?.(`✅ ${slug}.zip ডাউনলোড হয়েছে!`);
    } catch (err: any) {
      onNotify?.(`❌ ZIP ডাউনলোড ব্যর্থ: ${err?.message || 'ত্রুটি'}`);
    }
  };

  // Real Publish Actions
  const handlePublishNetlify = async () => {
    setPublishStatus('publishing');
    setPublishResult(null);
    try {
      const res = await fetch('/api/ai-pro/publish/netlify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          projectName: activeProject.name,
          files: activeProject.files,
          netlifyToken: netlifyTokenInput.trim() || undefined,
          userId: activeUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'Netlify Publish ব্যর্থ হয়েছে।');
      }
      const liveUrl = data.data?.liveUrl;
      setPublishStatus('success');
      setPublishResult({
        url: liveUrl,
        message: 'Netlify-তে সফলভাবে Publish হয়েছে!',
      });
      persistProject({ ...activeProject, publishUrl: liveUrl });
    } catch (err: any) {
      setPublishStatus('error');
      setPublishResult({ message: err?.message || 'Netlify Publish ব্যর্থ হয়েছে।' });
    }
  };

  const handlePublishGithub = async () => {
    setPublishStatus('publishing');
    setPublishResult(null);
    try {
      const res = await fetch('/api/ai-pro/publish/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          projectName: activeProject.name,
          repoName: githubRepoName.trim() || activeProject.name,
          files: activeProject.files,
          githubToken: githubTokenInput.trim() || undefined,
          isPrivate: githubPrivate,
          userId: activeUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'GitHub Publish ব্যর্থ হয়েছে।');
      }
      const repoUrl = data.data?.repoUrl || data.data?.liveUrl;
      setPublishStatus('success');
      setPublishResult({
        repoUrl,
        url: repoUrl,
        message: 'GitHub Repository-তে সফলভাবে Push হয়েছে!',
      });
      persistProject({ ...activeProject, githubUrl: repoUrl });
    } catch (err: any) {
      setPublishStatus('error');
      setPublishResult({ message: err?.message || 'GitHub Push ব্যর্থ হয়েছে।' });
    }
  };

  const handlePublishServer = async () => {
    setPublishStatus('publishing');
    setPublishResult(null);
    try {
      const res = await fetch('/api/ai-pro/publish/server', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          projectName: activeProject.name,
          files: activeProject.files,
          customSlug: customServerSlug.trim() || undefined,
          userId: activeUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'সার্ভার হোস্টিং ব্যর্থ হয়েছে।');
      }
      const liveUrl = data.data?.hosted?.liveUrl || data.data?.record?.liveUrl;
      setPublishStatus('success');
      setPublishResult({
        url: liveUrl,
        message: 'ওয়েবসাইটটি লাইভ সার্ভারে সফলভাবে Publish হয়েছে!',
      });
      persistProject({ ...activeProject, publishUrl: liveUrl });
    } catch (err: any) {
      setPublishStatus('error');
      setPublishResult({ message: err?.message || 'সার্ভার Publish ব্যর্থ হয়েছে।' });
    }
  };

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const renderMessageContent = (msg: CloudChatMessage, msgIdx: number) => {
    if (msg.error) {
      return (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs space-y-2.5">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{msg.text}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleRegenerate(msgIdx)}
              className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 font-bold cursor-pointer flex items-center gap-1"
            >
              <RotateCw className="w-3 h-3" />
              <span>আবার চেষ্টা করুন</span>
            </button>
            {selectedModel !== 'gemini-3.1-flash-lite' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedModel('gemini-3.1-flash-lite');
                  handleRegenerate(msgIdx, 'gemini-3.1-flash-lite');
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 font-bold cursor-pointer flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                <span>Flash Lite দিয়ে উত্তর নিন</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    const blocks = extractCodeBlocksFromMarkdown(msg.text);
    const parts = msg.text.split(/(```[a-zA-Z0-9_-]*\n[\s\S]*?```)/g);

    const extractedSiteFiles =
      msg.role === 'assistant' ? extractWebsiteFilesFromMessage(msg.text) : null;
    const canShowInlinePreview =
      Boolean(extractedSiteFiles && extractedSiteFiles.length > 0) &&
      (!isStreaming ||
        msgIdx < messages.length - 1 ||
        msg.text.toLowerCase().includes('</html>'));

    return (
      <div className="space-y-3 text-sm leading-relaxed">
        {parts.map((part, idx) => {
          const match = /^```([a-zA-Z0-9_-]*)\n([\s\S]*?)```$/.exec(part);
          if (match) {
            const lang = (match[1] || 'code').toLowerCase();
            const code = match[2].trim();
            const codeId = `${msg.id}_code_${idx}`;
            return (
              <div
                key={idx}
                className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-900 text-slate-100"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-800 border-b border-slate-700 text-[11px] font-mono text-slate-300">
                  <span className="uppercase">{lang}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenCodeInEditor(code, lang)}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 transition-colors cursor-pointer"
                    >
                      <Code2 className="w-3 h-3" />
                      <span>Editor-এ খুলুন</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(codeId, code)}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 transition-colors cursor-pointer"
                    >
                      {copiedId === codeId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === codeId ? 'কপি হয়েছে' : 'কপি'}</span>
                    </button>
                  </div>
                </div>
                <pre className="p-3.5 overflow-x-auto text-xs font-mono leading-relaxed text-slate-100 max-h-96">
                  <code>{code}</code>
                </pre>
              </div>
            );
          }

          if (!part.trim()) return null;
          return (
            <div key={idx} className="whitespace-pre-wrap break-words">
              {part}
            </div>
          );
        })}

        {canShowInlinePreview && extractedSiteFiles && (
          <div className="rounded-2xl overflow-hidden border border-emerald-500/40 bg-slate-950 shadow-xl">
            <div className="px-3 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                <Globe className="w-4 h-4 shrink-0" />
                <span>Live Website Preview</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setFullscreenPreviewViewport('desktop');
                    setFullscreenPreviewModal({
                      title: 'AI Chat Website — Live Preview',
                      files: extractedSiteFiles,
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1 cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>বড় করে দেখুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenExtractedWebsiteInEditor(extractedSiteFiles)}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 flex items-center gap-1 cursor-pointer"
                >
                  <Code2 className="w-3 h-3" />
                  <span>Editor</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProjectZip({
                      name: 'sakib-ai-website',
                      type: 'website',
                      prompt: 'AI Chat Website',
                      files: extractedSiteFiles,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>ZIP</span>
                </button>
              </div>
            </div>
            <iframe
              title={`Chat Live Preview ${msg.id}`}
              srcDoc={buildLivePreviewSrcDoc(extractedSiteFiles)}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-full h-[300px] sm:h-[360px] bg-white border-0"
            />
          </div>
        )}

        {blocks.length === 0 && msg.text.includes('<html') && !canShowInlinePreview && (
          <button
            type="button"
            onClick={() => handleOpenCodeInEditor(msg.text, 'html')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 text-xs font-semibold cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>HTML Code Editor-এ খুলুন</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className={`${
        isWorkspaceFullscreen
          ? 'fixed inset-0 z-50 h-[100dvh] w-screen rounded-none border-0'
          : 'rounded-2xl border min-h-[80dvh] h-[calc(100dvh-130px)] sm:h-[calc(100dvh-110px)]'
      } overflow-hidden shadow-2xl flex flex-col transition-all ${
        isDarkMode
          ? 'bg-slate-950 border-slate-800 text-slate-100'
          : 'bg-slate-50 border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Workspace Header */}
      <header
        className={`h-14 px-3 sm:px-4 border-b flex items-center justify-between gap-2 shrink-0 ${
          isDarkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className={`lg:hidden p-2 rounded-lg border cursor-pointer ${
              isDarkMode
                ? 'bg-slate-800 border-slate-700 text-slate-200'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
            aria-label="Toggle Sidebar"
          >
            {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 via-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-md">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="leading-tight">
              <div className="font-extrabold text-sm tracking-tight flex items-center gap-1.5">
                <span>SAKIB AI</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  AI PRO
                </span>
              </div>
              <div className="hidden sm:block text-[10px] text-slate-400">
                Website &amp; Android App Builder
              </div>
            </div>
          </div>

          {/* Model Selector */}
          <div className="ml-1 sm:ml-3">
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className={`text-xs font-semibold rounded-xl px-2.5 py-1.5 border outline-none cursor-pointer max-w-[165px] sm:max-w-[220px] ${
                isDarkMode
                  ? 'bg-slate-950 border-slate-700 text-slate-100'
                  : 'bg-slate-100 border-slate-300 text-slate-900'
              }`}
              title="AI Model Selector"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsWorkspaceFullscreen((prev) => !prev)}
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
              isWorkspaceFullscreen
                ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                : isDarkMode
                ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
            }`}
            title={isWorkspaceFullscreen ? 'ছোট করুন' : 'বড় করে দেখুন (Fullscreen)'}
          >
            {isWorkspaceFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ছোট করুন</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">বড় করুন</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setPublishStatus('idle');
              setPublishResult(null);
              setShowPublishModal(true);
            }}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Publish</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            className={`p-2 rounded-xl border cursor-pointer transition-colors ${
              isDarkMode
                ? 'bg-slate-800 border-slate-700 text-amber-300 hover:bg-slate-700'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
            title={isDarkMode ? 'Light Mode' : 'Dark Mode'}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={authLoading}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              authUser
                ? isDarkMode
                  ? 'bg-slate-800 border-slate-700 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : isDarkMode
                ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
            }`}
            title={authUser ? `${authUser.email} — Sign Out` : 'Google দিয়ে Sign In করুন'}
          >
            {authUser ? (
              <>
                <UserIcon className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {authUser.displayName || authUser.email?.split('@')[0]}
                </span>
                <LogOut className="w-3 h-3 text-slate-400" />
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign In</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Quick Mode Bar (Mobile & Desktop Direct Access) */}
      <div
        className={`flex items-center gap-1.5 px-3 py-2 border-b overflow-x-auto no-scrollbar shrink-0 ${
          isDarkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        {[
          { id: 'chat' as const, label: 'AI Chat', icon: MessageSquare },
          { id: 'website' as const, label: 'Website ফর্ম ও আইডিয়া', icon: Globe },
          { id: 'android' as const, label: 'App Builder (APK)', icon: Smartphone },
          { id: 'editor' as const, label: 'Code Editor & Preview', icon: Code2 },
          { id: 'settings' as const, label: 'Settings', icon: Settings },
        ].map((tab) => {
          const TabIcon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : isDarkMode
                  ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body Split: Left Sidebar + Center Main Workspace */}
      <div className="flex flex-1 min-h-0 relative">
        {/* Left Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden lg:flex'
          } w-64 shrink-0 flex-col border-r overflow-hidden ${
            isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          {/* New Chat & Tool Navigation */}
          <div className="p-3 space-y-1.5 border-b border-slate-800/40 dark:border-slate-800">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Chat</span>
            </button>

            <nav className="pt-2 space-y-1 text-xs font-semibold">
              {[
                { id: 'chat' as const, label: 'AI Chat (SAKIB AI)', icon: MessageSquare },
                { id: 'website' as const, label: 'Website Builder', icon: Globe },
                { id: 'android' as const, label: 'App Builder (APK)', icon: Smartphone },
                { id: 'editor' as const, label: 'Code Editor & Preview', icon: Code2 },
                { id: 'settings' as const, label: 'Settings', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all cursor-pointer text-left ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                        : isDarkMode
                        ? 'text-slate-300 hover:bg-slate-800/70'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Scrollable Chat History & My Projects */}
          <div className="flex-1 overflow-y-auto p-3 space-y-5">
            {/* Chat History */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-1">
                <span>Chat History</span>
                <span className="tabular-nums">{chatSessions.length}</span>
              </div>
              {chatSessions.length === 0 ? (
                <p className="text-[11px] text-slate-500 px-2">কোনো সংরক্ষিত চ্যাট নেই</p>
              ) : (
                <div className="space-y-1">
                  {chatSessions.slice(0, 15).map((sess) => (
                    <div
                      key={sess.id}
                      onClick={() => handleSelectChat(sess)}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                        activeChatId === sess.id && section === 'chat'
                          ? isDarkMode
                            ? 'bg-slate-800 text-white font-semibold'
                            : 'bg-slate-200 text-slate-900 font-semibold'
                          : isDarkMode
                          ? 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{sess.title}</span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteChat(sess.id, e)}
                        className="opacity-60 group-hover:opacity-100 text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                        title="Delete Chat"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* My Projects */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-1">
                <span className="flex items-center gap-1">
                  <FolderKanban className="w-3.5 h-3.5" />
                  <span>My Projects</span>
                </span>
                <span className="tabular-nums">{savedProjects.length}</span>
              </div>
              {savedProjects.length === 0 ? (
                <p className="text-[11px] text-slate-500 px-2">এখনো কোনো প্রজেক্ট তৈরি হয়নি</p>
              ) : (
                <div className="space-y-1">
                  {savedProjects.slice(0, 15).map((proj, idx) => (
                    <button
                      key={proj.id || idx}
                      type="button"
                      onClick={() => {
                        setActiveProject(proj);
                        setSelectedFilePath(proj.files[0]?.path || 'index.html');
                        setSection('editor');
                        setSidebarOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        activeProject.id === proj.id && section === 'editor'
                          ? isDarkMode
                            ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            : 'bg-cyan-50 text-cyan-700 border border-cyan-200'
                          : isDarkMode
                          ? 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{proj.name}</span>
                      <span className="text-[10px] font-mono uppercase opacity-75 shrink-0">
                        {proj.type}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sidebar Quota Footer */}
          <div
            className={`p-3 border-t text-[11px] ${
              isDarkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span>আজকের AI কোটা</span>
              <span className="font-mono font-semibold tabular-nums">
                {quotaInfo.usedToday} / {quotaInfo.dailyLimitPerUser}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{
                  width: `${Math.min(100, (quotaInfo.usedToday / Math.max(1, quotaInfo.dailyLimitPerUser)) * 100)}%`,
                }}
              />
            </div>
          </div>
        </aside>

        {/* Center Main Workspace */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {/* Missing Gemini Key or Disabled Notice */}
          {(!geminiConfigured || !aiServiceEnabled) && (
            <div className="mx-4 mt-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-xs flex items-center gap-2 shrink-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {!aiServiceEnabled
                  ? 'অ্যাডমিন সাময়িকভাবে AI PRO সার্ভিস বন্ধ রেখেছেন।'
                  : 'Gemini API Key সেট করা নেই। অনুগ্রহ করে আপনার ওয়েবসাইটের Settings > Secrets প্যানেলে GEMINI_API_KEY যুক্ত করুন।'}
              </span>
            </div>
          )}

          {/* ================= 1. AI CHAT VIEW ================= */}
          {section === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                {messages.length === 0 ? (
                  <div className="max-w-3xl mx-auto py-8 text-center space-y-6">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 via-cyan-500 to-blue-600 flex items-center justify-center text-white shadow-xl">
                      <Sparkles className="w-7 h-7" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-extrabold tracking-tight">
                        SAKIB AI — আপনার পূর্ণাঙ্গ AI Workspace
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-xl mx-auto leading-relaxed">
                        বাংলা বা ইংরেজিতে যেকোনো প্রশ্ন করুন, প্রোগ্রামিং কোড (HTML, CSS, JS, Python) লিখুন ও ভুল ঠিক করুন, অথবা এক ক্লিকেই Website ও Android APK তৈরি করুন।
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                      {[
                        {
                          title: '🌐 Professional Website তৈরি',
                          prompt: 'আমার জন্য একটি আধুনিক ও Professional Portfolio Website-এর সম্পূর্ণ HTML, CSS এবং JavaScript কোড লিখে দাও।',
                          action: () => setSection('website'),
                        },
                        {
                          title: '📱 Android App & APK তৈরি',
                          prompt: 'একটি সুন্দর Android App বানাতে চাই',
                          action: () => setSection('android'),
                        },
                        {
                          title: '💻 প্রোগ্রামিং ও বাগ ফিক্স',
                          prompt: 'Python এবং JavaScript-এ একটি ফাস্ট API ও ডেটা প্রসেসিং স্ক্রিপ্ট লিখে দাও।',
                          action: null,
                        },
                        {
                          title: '💡 নতুন আইডিয়া ও প্রশ্নোত্তর',
                          prompt: 'বাংলায় একটি সফল টেক স্টার্টআপ ওয়েবসাইট তৈরির সম্পূর্ণ রোডম্যাপ দাও।',
                          action: null,
                        },
                      ].map((card, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (card.action) {
                              card.action();
                            } else {
                              sendChatPrompt(card.prompt, [], null);
                            }
                          }}
                          className={`p-4 rounded-xl border text-left transition-all cursor-pointer group ${
                            isDarkMode
                              ? 'bg-slate-900/70 border-slate-800 hover:border-emerald-500/40'
                              : 'bg-white border-slate-200 hover:border-emerald-500/50 shadow-sm'
                          }`}
                        >
                          <div className="text-xs font-bold flex items-center justify-between">
                            <span>{card.title}</span>
                            <ArrowRight className="w-3.5 h-3.5 opacity-50 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{card.prompt}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="max-w-4xl mx-auto space-y-5">
                    {messages.map((msg, idx) => (
                      <div
                        key={msg.id}
                        className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 border ${
                            msg.role === 'user'
                              ? 'bg-emerald-500/15 border-emerald-500/30'
                              : isDarkMode
                              ? 'bg-slate-900/90 border-slate-800'
                              : 'bg-white border-slate-200 shadow-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 mb-1.5 text-[11px] text-slate-400">
                            <span className="font-bold text-emerald-500">
                              {msg.role === 'user' ? 'আপনি' : `SAKIB AI (${msg.model || selectedModel})`}
                            </span>
                            {msg.attachmentName && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                📎 {msg.attachmentName}
                              </span>
                            )}
                          </div>

                          {msg.text ? (
                            renderMessageContent(msg, idx)
                          ) : (
                            <div className="flex items-center gap-2 text-xs text-slate-400 py-1">
                              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                              <span>SAKIB AI চিন্তা করছে...</span>
                            </div>
                          )}

                          {msg.role === 'assistant' && msg.text && !isStreaming && (
                            <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-800/30 dark:border-slate-800 text-[11px]">
                              <button
                                type="button"
                                onClick={() => handleCopy(msg.id, msg.text)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800/40 text-slate-400 hover:text-emerald-400 cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedId === msg.id ? 'কপি হয়েছে' : 'Copy'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerate(idx)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800/40 text-slate-400 hover:text-cyan-400 cursor-pointer"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                                <span>Regenerate</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                    <div ref={chatBottomRef} />
                  </div>
                )}
              </div>

              {/* Bottom Chat Input Dock */}
              <form
                onSubmit={handleChatSubmit}
                className={`p-3 sm:p-4 border-t shrink-0 ${
                  isDarkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div className="max-w-4xl mx-auto space-y-2">
                  {chatAttachment && (
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 text-xs">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[220px]">{chatAttachment.name}</span>
                      <button
                        type="button"
                        onClick={() => setChatAttachment(null)}
                        className="hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div
                    className={`flex items-end gap-2 p-2 rounded-2xl border ${
                      isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      accept=".html,.htm,.css,.js,.ts,.tsx,.py,.json,.xml,.java,.kt,.txt,.md,.zip,.pdf,image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setChatAttachment(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-2.5 rounded-xl text-slate-400 hover:text-emerald-400 hover:bg-slate-800/50 transition-colors cursor-pointer shrink-0"
                      title="ফাইল বা ছবি আপলোড করুন"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    <textarea
                      rows={2}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleChatSubmit();
                        }
                      }}
                      placeholder="SAKIB AI-কে বাংলা বা ইংরেজিতে যেকোনো প্রশ্ন বা কোডের নির্দেশ দিন..."
                      className="flex-1 bg-transparent resize-none outline-none text-sm leading-relaxed py-2 px-1 min-h-[44px] max-h-36"
                    />

                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={() => {
                          chatAbortRef.current?.abort();
                          setIsStreaming(false);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        Stop
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!chatInput.trim() && !chatAttachment}
                        className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold transition-colors cursor-pointer shrink-0"
                        title="Send"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </>
          )}

          {/* ================= 2. AI WEBSITE BUILDER VIEW ================= */}
          {section === 'website' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              <div className="max-w-5xl mx-auto space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold flex items-center gap-2">
                      <Globe className="w-5 h-5 text-cyan-400" />
                      <span>AI Website Builder — ফর্ম ও আইডিয়া স্টুডিও</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      রেডি-মেড আইডিয়া সিলেক্ট করুন অথবা AI-কে টপিক বলে ফর্ম সাজান — তারপর ফর্ম সাবমিট করলেই AI পূর্ণাঙ্গ ওয়েবসাইট বানিয়ে দেবে।
                    </p>
                  </div>
                  {activeProject.type === 'website' && activeProject.files.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSection('editor')}
                        className="px-3 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-xs font-bold cursor-pointer flex items-center gap-1.5"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>Code Editor &amp; Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadProjectZip(activeProject)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-bold cursor-pointer flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>ZIP ডাউনলোড</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Section 1: Quick Website Ideas & AI Auto-Idea Fill */}
                <div
                  className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
                    isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <Lightbulb className="w-4 h-4 text-amber-400" />
                        <span>১. ওয়েবসাইট আইডিয়া (এক ক্লিকেই ফর্মে বসবে)</span>
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        নিচের যেকোনো আইডিয়ায় ক্লিক করুন অথবা আপনার বিষয় লিখে AI দিয়ে সম্পূর্ণ ফর্ম অটো-ফিল করুন।
                      </p>
                    </div>
                  </div>

                  {/* AI Auto-Idea Topic Box */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={webIdeaTopic}
                      onChange={(e) => setWebIdeaTopic(e.target.value)}
                      placeholder="যেকোনো টপিক লিখুন (যেমন: কসমেটিক শপ, ট্রাভেল এজেন্সি, জিম, ফটোগ্রাফি)..."
                      className={`flex-1 rounded-xl px-3.5 py-2 text-xs sm:text-sm border outline-none ${
                        isDarkMode
                          ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleSuggestWebsiteIdea}
                      disabled={isSuggestingIdea}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      {isSuggestingIdea ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>আইডিয়া সাজাচ্ছে...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>✨ AI দিয়ে ফর্মে আইডিয়া সাজান</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* 8 Clickable Idea Preset Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {WEBSITE_IDEA_PRESETS.map((preset) => {
                      const isSelected = selectedIdeaId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyWebsiteIdeaPreset(preset)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500/40'
                              : isDarkMode
                              ? 'bg-slate-950/70 border-slate-800 hover:border-cyan-500/40'
                              : 'bg-slate-50 border-slate-200 hover:border-cyan-500/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold leading-snug">{preset.title}</span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-400 shrink-0">
                              {preset.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                            {preset.blueprintPreview}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 2: Structured Website Form + Live Blueprint Preview */}
                <form
                  onSubmit={(e) => handleBuildWebsite(e, false)}
                  className={`p-5 rounded-2xl border space-y-5 ${
                    isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-slate-800/40 dark:border-slate-800 pb-3">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <LayoutGrid className="w-4 h-4 text-emerald-400" />
                      <span>২. ওয়েবসাইট তৈরির ফর্ম (ফর্ম পূরণ করলেই AI সাইট বানাবে)</span>
                    </h3>
                  </div>

                  {/* Row 1: Name + Category */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        ওয়েবসাইটের নাম (Website Name)
                      </label>
                      <input
                        type="text"
                        value={webSiteName}
                        onChange={(e) => setWebSiteName(e.target.value)}
                        placeholder="যেমন: Sakib Gadget Mart / Dhaka Kitchen"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        ওয়েবসাইটের ধরন (Category)
                      </label>
                      <select
                        value={webCategory}
                        onChange={(e) => setWebCategory(e.target.value)}
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none cursor-pointer ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      >
                        {WEBSITE_CATEGORY_OPTIONS.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Row 2: Design Style + Color Theme + Language */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        ডিজাইন স্টাইল (Design Style)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {WEBSITE_STYLE_OPTIONS.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setWebDesignStyle(st.id)}
                            className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              webDesignStyle === st.id
                                ? 'bg-cyan-500/20 border-cyan-500 text-cyan-400'
                                : isDarkMode
                                ? 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-emerald-400" />
                        <span>মূল কালার থিম (Color Theme)</span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {WEBSITE_THEME_OPTIONS.map((theme) => (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => setWebColorTheme(theme.id)}
                            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              webColorTheme === theme.id
                                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400'
                                : isDarkMode
                                ? 'bg-slate-950 border-slate-800 text-slate-300'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <span className={`w-3 h-3 rounded-full ${theme.swatch}`} />
                            <span>{theme.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        ওয়েবসাইটের ভাষা (Language)
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {WEBSITE_LANGUAGE_OPTIONS.map((lang) => (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() => setWebLanguage(lang.id)}
                            className={`px-2 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              webLanguage === lang.id
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                                : isDarkMode
                                ? 'bg-slate-950 border-slate-800 text-slate-300'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            {lang.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Interactive Feature Checkboxes */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2">
                      সাইটে কী কী সেকশন ও ফিচার থাকবে? (ক্লিক করে সিলেক্ট করুন)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {WEBSITE_FEATURE_OPTIONS.map((feat) => {
                        const checked = webFeatures.includes(feat.id);
                        return (
                          <button
                            key={feat.id}
                            type="button"
                            onClick={() => toggleWebFeature(feat.id)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              checked
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                                : isDarkMode
                                ? 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                                : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                          >
                            {checked ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <span className="w-3.5 h-3.5 rounded-full border border-slate-500/50 shrink-0" />
                            )}
                            <span>{feat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 4: Detailed Prompt + Backend Option */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      বিস্তারিত নির্দেশনা (Prompt)
                    </label>
                    <textarea
                      rows={4}
                      value={webPrompt}
                      onChange={(e) => setWebPrompt(e.target.value)}
                      placeholder="আপনি কেমন ওয়েবসাইট চান বিস্তারিত লিখুন, অথবা উপরের যেকোনো আইডিয়ায় ক্লিক করুন..."
                      className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none ${
                        isDarkMode
                          ? 'bg-slate-950 border-slate-700 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>

                  <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={webIncludeBackend}
                      onChange={(e) => setWebIncludeBackend(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500 rounded"
                    />
                    <span>প্রয়োজনীয় Backend API (Netlify Functions) ফাইলসহ তৈরি করুন</span>
                  </label>

                  {/* Live Blueprint Preview Box: "AI যেরকম সাইট বানাবে" */}
                  <div
                    className={`p-4 rounded-xl border space-y-2 ${
                      isDarkMode
                        ? 'bg-slate-950/80 border-cyan-500/30'
                        : 'bg-cyan-50/70 border-cyan-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-extrabold flex items-center gap-1.5 ${
                          isDarkMode ? 'text-cyan-400' : 'text-cyan-700'
                        }`}
                      >
                        <Eye className="w-4 h-4" />
                        <span>AI যেরকম সাইট বানাবে (Live Blueprint Preview)</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        HTML + CSS + JS{webIncludeBackend ? ' + Backend' : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1">
                      <div
                        className={`p-2 rounded-lg border ${
                          isDarkMode ? 'bg-slate-900/60 border-slate-800/70' : 'bg-white border-cyan-100'
                        }`}
                      >
                        <span className="text-slate-400 block">প্রজেক্ট</span>
                        <span
                          className={`font-bold truncate block ${
                            isDarkMode ? 'text-slate-100' : 'text-slate-900'
                          }`}
                        >
                          {webSiteName.trim() || 'SAKIB AI Website'}
                        </span>
                      </div>
                      <div
                        className={`p-2 rounded-lg border ${
                          isDarkMode ? 'bg-slate-900/60 border-slate-800/70' : 'bg-white border-cyan-100'
                        }`}
                      >
                        <span className="text-slate-400 block">ক্যাটাগরি</span>
                        <span
                          className={`font-bold truncate block ${
                            isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                          }`}
                        >
                          {activeCategoryLabel}
                        </span>
                      </div>
                      <div
                        className={`p-2 rounded-lg border ${
                          isDarkMode ? 'bg-slate-900/60 border-slate-800/70' : 'bg-white border-cyan-100'
                        }`}
                      >
                        <span className="text-slate-400 block">ডিজাইন ও থিম</span>
                        <span
                          className={`font-bold truncate block ${
                            isDarkMode ? 'text-cyan-400' : 'text-cyan-700'
                          }`}
                        >
                          {activeStyleLabel} · {activeThemeLabel}
                        </span>
                      </div>
                      <div
                        className={`p-2 rounded-lg border ${
                          isDarkMode ? 'bg-slate-900/60 border-slate-800/70' : 'bg-white border-cyan-100'
                        }`}
                      >
                        <span className="text-slate-400 block">ভাষা</span>
                        <span
                          className={`font-bold truncate block ${
                            isDarkMode ? 'text-amber-300' : 'text-amber-700'
                          }`}
                        >
                          {activeLangLabel}
                        </span>
                      </div>
                    </div>
                    <p
                      className={`text-xs leading-relaxed pt-1 ${
                        isDarkMode ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      <strong className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>
                        সাইটের কাঠামো:{' '}
                      </strong>
                      {webBlueprintPreview
                        ? webBlueprintPreview
                        : `AI আপনার জন্য "${activeCategoryLabel}" ধরনের একটি মোবাইল ও ডেস্কটপ রেসপনসিভ ওয়েবসাইট (${activeStyleLabel}, ${activeThemeLabel} থিমে, ${activeLangLabel} ভাষায়) তৈরি করবে।`}
                      {activeFeatureLabels.length > 0 && (
                        <> এতে যুক্ত থাকবে: {activeFeatureLabels.join(' • ')}।</>
                      )}
                    </p>
                  </div>

                  {websiteBuildError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{websiteBuildError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={isBuildingWebsite || !webPrompt.trim()}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-2 cursor-pointer shadow-lg"
                    >
                      {isBuildingWebsite ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>ওয়েবসাইট তৈরি হচ্ছে...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>নতুন ওয়েবসাইট তৈরি করুন</span>
                        </>
                      )}
                    </button>

                    {activeProject.type === 'website' && activeProject.files.length > 0 && (
                      <button
                        type="button"
                        disabled={isBuildingWebsite || !webPrompt.trim()}
                        onClick={(e) => handleBuildWebsite(e, true)}
                        className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        বর্তমান প্রজেক্ট AI দিয়ে আপডেট করুন
                      </button>
                    )}
                  </div>
                </form>

                {/* Live Result Preview Card */}
                {activeProject.type === 'website' && activeProject.files.length > 0 && (
                  <div
                    className={`rounded-2xl border overflow-hidden ${
                      isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                    }`}
                  >
                    <div className="px-4 py-3 border-b border-slate-800/40 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold">{activeProject.name} — Live Preview</div>
                        {activeProject.summary && (
                          <p className="text-xs text-slate-400 mt-0.5">{activeProject.summary}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setFullscreenPreviewViewport('desktop');
                            setFullscreenPreviewModal({
                              title: `${activeProject.name} — Live Preview`,
                              files: activeProject.files,
                            });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer flex items-center gap-1.5"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>বড় করে দেখুন</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('editor')}
                          className="px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-300 border border-blue-500/30 font-semibold cursor-pointer"
                        >
                          কোড Edit করুন ({activeProject.files.length} ফাইল)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPublishStatus('idle');
                            setShowPublishModal(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold cursor-pointer"
                        >
                          Publish / Host
                        </button>
                      </div>
                    </div>
                    <iframe
                      title="Website Live Preview"
                      srcDoc={previewSrcDoc}
                      sandbox="allow-scripts allow-forms allow-modals"
                      className="w-full h-[460px] sm:h-[560px] bg-white border-0"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= 3. AI ANDROID APP BUILDER VIEW ================= */}
          {section === 'android' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              <div className="max-w-5xl mx-auto space-y-6">
                <div>
                  <h2 className="text-xl font-extrabold flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-emerald-400" />
                    <span>AI Android App Builder (Real APK + Android Studio Project)</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    অ্যাপের নাম, লোগো ও ডিজাইন লিখে দিন — AI সম্পূর্ণ Android Studio প্রজেক্ট ও আমাদের বিল্ড সার্ভার থেকে আসল APK তৈরি করবে।
                  </p>
                </div>

                <form
                  onSubmit={handleBuildAndroidApp}
                  className={`p-5 rounded-2xl border space-y-4 ${
                    isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        অ্যাপের নাম (App Name)
                      </label>
                      <input
                        type="text"
                        value={appName}
                        onChange={(e) => setAppName(e.target.value)}
                        placeholder="যেমন: Sakib AI Wallet"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        প্যাকেজ নাম (Package Name - ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={appPackage}
                        onChange={(e) => setAppPackage(e.target.value)}
                        placeholder="com.sakibai.myapp"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-mono border outline-none ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        ভার্সন (Version)
                      </label>
                      <input
                        type="text"
                        value={appVersion}
                        onChange={(e) => setAppVersion(e.target.value)}
                        placeholder="1.0.0"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-mono border outline-none ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        অ্যাপের লোগো (App Logo PNG/JPG)
                      </label>
                      <label
                        className={`flex items-center gap-3 p-3 rounded-xl border border-dashed cursor-pointer ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 hover:border-emerald-500/50'
                            : 'bg-slate-50 border-slate-300 hover:border-emerald-500'
                        }`}
                      >
                        {appLogoPreview ? (
                          <img
                            src={appLogoPreview}
                            alt="App Logo"
                            className="w-11 h-11 rounded-xl object-cover border border-emerald-500/30"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                            <ImageIcon className="w-5 h-5" />
                          </div>
                        )}
                        <div className="text-xs min-w-0">
                          <div className="font-bold truncate">
                            {appLogoFile ? appLogoFile.name : 'লোগো সিলেক্ট করুন'}
                          </div>
                          <div className="text-[11px] text-slate-400">PNG / JPG আইকন</div>
                        </div>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            setAppLogoFile(f);
                            if (f) {
                              const reader = new FileReader();
                              reader.onload = () => setAppLogoPreview(String(reader.result || ''));
                              reader.readAsDataURL(f);
                            } else {
                              setAppLogoPreview(null);
                            }
                          }}
                        />
                      </label>
                    </div>

                    <div className="sm:col-span-8">
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        অ্যাপের ডিজাইন ও ফিচার বর্ণনা (App Prompt)
                      </label>
                      <textarea
                        rows={3}
                        value={appPrompt}
                        onChange={(e) => setAppPrompt(e.target.value)}
                        placeholder="যেমন: একটি আধুনিক দৈনিক হিসাব ও বাজেট ট্র্যাকার Android App তৈরি করো যাতে ডার্ক থিম, ইনকাম-খরচ চার্ট ও অফলাইন ডাটা সেভ সুবিধা থাকবে।"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border outline-none ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  {appBuildError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{appBuildError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isBuildingApp || !appPrompt.trim()}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:opacity-95 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-2 cursor-pointer shadow-lg"
                  >
                    {isBuildingApp ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>AI সোর্স কোড ও APK তৈরি হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="w-4 h-4" />
                        <span>Android App ও আসল APK তৈরি করুন</span>
                      </>
                    )}
                  </button>
                </form>

                {/* Android App Output Card (Strictly Truthful APK Status!) */}
                {activeProject.type === 'android' && activeProject.files.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Real APK Build Card */}
                    <div
                      className={`p-5 rounded-2xl border space-y-4 ${
                        isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <Smartphone className="w-4 h-4 text-emerald-400" />
                        <span>APK Build Server আউটপুট</span>
                      </h3>

                      {activeProject.apkBuild?.downloadUrl ? (
                        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>আসল Android APK সফলভাবে বিল্ড ও সাইন হয়েছে!</span>
                          </div>
                          <div className="text-xs space-y-1 font-mono text-slate-300">
                            <div>File: {activeProject.apkBuild.fileName}</div>
                            <div>Package: {activeProject.apkBuild.packageName}</div>
                            <div>Size: {activeProject.apkBuild.fileSizeFormatted}</div>
                            <div className="truncate text-[10px] text-slate-400">
                              SHA-256: {activeProject.apkBuild.sha256}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              downloadViaBlobSafe(
                                activeProject.apkBuild!.downloadUrl,
                                activeProject.apkBuild!.fileName
                              )
                            }
                            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            <span>Download Real APK ({activeProject.apkBuild.fileSizeFormatted})</span>
                          </button>
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-3">
                          <div className="flex items-center gap-2 text-rose-400 font-bold text-xs">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>APK বিল্ড সম্পন্ন হয়নি (ভুয়া ডাউনলোড লিংক দেখানো হবে না)</span>
                          </div>
                          <p className="text-xs text-rose-300 leading-relaxed">
                            কারণ: {activeProject.apkBuildError || 'সার্ভারে Android Build টুলস অনুপলব্ধ বা বিল্ড এরর হয়েছে।'}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSection('chat');
                              sendChatPrompt(
                                `আমার Android App "${activeProject.name}" তৈরি করতে গিয়ে এই Build Error এসেছে:\n${activeProject.apkBuildError || 'APK build failed'}\nঅনুগ্রহ করে কারণ ও সমাধান বুঝিয়ে দাও।`,
                                messages,
                                null
                              );
                            }}
                            className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-xs font-bold cursor-pointer flex items-center gap-1.5"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>AI দিয়ে Build Error সমাধান করুন</span>
                          </button>
                        </div>
                      )}

                      {activeProject.summary && (
                        <p className="text-xs text-slate-400 leading-relaxed">{activeProject.summary}</p>
                      )}
                    </div>

                    {/* Android Studio Source Code Card */}
                    <div
                      className={`p-5 rounded-2xl border space-y-4 ${
                        isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <FileCode className="w-4 h-4 text-cyan-400" />
                          <span>Android Studio Compatible Project</span>
                        </h3>
                        <span className="text-[11px] font-mono text-slate-400">
                          {activeProject.files.length} files
                        </span>
                      </div>

                      <div className="max-h-48 overflow-y-auto space-y-1 pr-1 font-mono text-[11px]">
                        {activeProject.files.map((f) => (
                          <button
                            key={f.path}
                            type="button"
                            onClick={() => {
                              setSelectedFilePath(f.path);
                              setSection('editor');
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer ${
                              isDarkMode ? 'bg-slate-950/80 hover:bg-slate-800 text-slate-300' : 'bg-slate-100 hover:bg-slate-200'
                            }`}
                          >
                            <span className="truncate">{f.path}</span>
                            <span className="text-[10px] text-cyan-400">Edit</span>
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadProjectZip(activeProject)}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Android Studio ZIP ডাউনলোড</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('editor')}
                          className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Editor-এ খুলুন
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= 4. AI CODE EDITOR & LIVE PREVIEW VIEW ================= */}
          {section === 'editor' && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Editor Toolbar */}
              <div
                className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
                  isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold truncate max-w-[180px]">{activeProject.name}</span>
                  <span className="text-[11px] font-mono text-slate-400">({activeFile?.path})</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <div
                    className={`flex items-center rounded-lg p-0.5 border ${
                      isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    {[
                      { id: 'code' as const, label: 'Code', icon: Code2 },
                      { id: 'split' as const, label: 'Split', icon: SplitSquareHorizontal },
                      { id: 'preview' as const, label: 'Preview', icon: Eye },
                    ].map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setEditorLayout(m.id)}
                          className={`px-2.5 py-1 rounded-md flex items-center gap-1 font-semibold cursor-pointer ${
                            editorLayout === m.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {editorLayout !== 'code' && (
                    <button
                      type="button"
                      onClick={() => setPreviewViewport(previewViewport === 'desktop' ? 'mobile' : 'desktop')}
                      className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1 ${
                        isDarkMode
                          ? 'bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-slate-100 border-slate-300 text-slate-800'
                      }`}
                    >
                      {previewViewport === 'desktop' ? (
                        <>
                          <Monitor className="w-3.5 h-3.5" />
                          <span>Desktop</span>
                        </>
                      ) : (
                        <>
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Mobile</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setFullscreenPreviewViewport(previewViewport);
                      setFullscreenPreviewModal({
                        title: `${activeProject.name} — Live Preview`,
                        files: activeProject.files,
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-400 border border-cyan-500/30 font-bold flex items-center gap-1 cursor-pointer"
                    title="বড় স্ক্রিনে ওয়েবসাইট দেখুন"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>বড় করে দেখুন</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadProjectZip(activeProject)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ZIP</span>
                  </button>
                </div>
              </div>

              {/* AI Code Assistant Bar */}
              <div
                className={`px-3 py-2 border-b flex flex-wrap items-center gap-2 shrink-0 ${
                  isDarkMode ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <input
                  type="text"
                  value={codeAssistInstruction}
                  onChange={(e) => setCodeAssistInstruction(e.target.value)}
                  placeholder="AI-কে বলুন এই ফাইলে কী কোড তৈরি বা ঠিক করতে হবে (যেমন: বাটন রেসপনসিভ করো / Python ফাংশন লিখো)..."
                  className={`flex-1 min-w-[200px] text-xs px-3 py-1.5 rounded-lg border outline-none ${
                    isDarkMode
                      ? 'bg-slate-900 border-slate-700 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <button
                  type="button"
                  disabled={isAssistingCode}
                  onClick={() => handleCodeAssist('generate')}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI কোড তৈরি</span>
                </button>
                <button
                  type="button"
                  disabled={isAssistingCode}
                  onClick={() => handleCodeAssist('fix')}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>ভুল ঠিক করুন</span>
                </button>
                <button
                  type="button"
                  disabled={isAssistingCode}
                  onClick={() => handleCodeAssist('explain')}
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>ব্যাখ্যা</span>
                </button>
              </div>

              {codeAssistFeedback && (
                <div
                  className={`px-4 py-2 text-xs border-b flex items-center justify-between gap-2 shrink-0 ${
                    codeAssistFeedback.isError
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  }`}
                >
                  <span className="truncate">{codeAssistFeedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setCodeAssistFeedback(null)}
                    className="cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Explorer + Monaco Editor + Live Preview Split */}
              <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
                {/* Mobile Horizontal File Tabs Strip */}
                <div
                  className={`md:hidden border-b px-2.5 py-2 space-y-2 shrink-0 ${
                    isDarkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {activeProject.files.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => setSelectedFilePath(f.path)}
                        className={`px-2.5 py-1 rounded-lg font-mono text-[11px] shrink-0 border cursor-pointer transition-colors ${
                          activeFile?.path === f.path
                            ? 'bg-emerald-500 text-slate-950 border-emerald-500 font-bold'
                            : isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-slate-300'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        {f.path}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowNewFileInput(!showNewFileInput)}
                      className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold shrink-0 flex items-center gap-1 cursor-pointer"
                      title="নতুন ফাইল তৈরি করুন"
                    >
                      <FilePlus className="w-3 h-3" />
                      <span>+ ফাইল</span>
                    </button>
                  </div>
                  {showNewFileInput && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newFileName}
                        onChange={(e) => setNewFileName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleCreateFile()}
                        placeholder="app.py / page.html"
                        className="flex-1 text-xs px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCreateFile}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        তৈরি
                      </button>
                    </div>
                  )}
                </div>

                {/* File Tree Explorer (Desktop Sidebar) */}
                <div
                  className={`hidden md:flex md:w-52 shrink-0 border-r flex-col overflow-hidden ${
                    isDarkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="px-2.5 py-2 border-b border-slate-800/40 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Files</span>
                    <button
                      type="button"
                      onClick={() => setShowNewFileInput(!showNewFileInput)}
                      className="p-1 rounded hover:bg-slate-800/50 text-emerald-400 cursor-pointer"
                      title="নতুন ফাইল তৈরি করুন"
                    >
                      <FilePlus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {showNewFileInput && (
                    <div className="p-2 border-b border-slate-800 flex gap-1">
                      <input
                        type="text"
                        value={newFileName}
                        onChange={(e) => setNewFileName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleCreateFile()}
                        placeholder="app.py / page.html"
                        className="w-full text-[11px] px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCreateFile}
                        className="px-2 py-1 rounded bg-emerald-500 text-slate-950 text-[11px] font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
                    {activeProject.files.map((f) => (
                      <div
                        key={f.path}
                        className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                          activeFile?.path === f.path
                            ? isDarkMode
                              ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                              : 'bg-emerald-50 text-emerald-700 font-semibold'
                            : isDarkMode
                            ? 'text-slate-400 hover:bg-slate-800/60'
                            : 'text-slate-700 hover:bg-slate-200/70'
                        }`}
                        onClick={() => setSelectedFilePath(f.path)}
                      >
                        {renamingPath === f.path ? (
                          <input
                            type="text"
                            value={renameValue}
                            autoFocus
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => handleConfirmRename(f.path)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleConfirmRename(f.path);
                              if (e.key === 'Escape') setRenamingPath(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full text-[11px] px-1 py-0.5 rounded bg-slate-950 border border-emerald-500 text-white outline-none"
                          />
                        ) : (
                          <>
                            <span className="truncate font-mono text-[11px]">{f.path}</span>
                            <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingPath(f.path);
                                  setRenameValue(f.path);
                                }}
                                className="text-slate-400 hover:text-cyan-400 cursor-pointer"
                                title="Rename"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteFile(f.path);
                                }}
                                className="text-slate-400 hover:text-rose-400 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Monaco Code Editor Pane */}
                {editorLayout !== 'preview' && activeFile && (
                  <div
                    className={`${
                      editorLayout === 'split'
                        ? 'w-full h-1/2 min-h-[210px] border-b md:border-b-0 md:border-r md:h-full md:w-1/2'
                        : 'flex-1 w-full h-full min-h-[320px] md:border-r'
                    } min-w-0 border-slate-800/50`}
                  >
                    <Editor
                      height="100%"
                      language={detectMonacoLanguage(activeFile.path)}
                      value={activeFile.content}
                      theme={isDarkMode ? 'vs-dark' : 'light'}
                      onChange={handleUpdateFileContent}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 13,
                        wordWrap: 'on',
                        automaticLayout: true,
                        scrollBeyondLastLine: false,
                      }}
                    />
                  </div>
                )}

                {/* Website Live Preview Pane */}
                {editorLayout !== 'code' && (
                  <div
                    className={`${
                      editorLayout === 'split'
                        ? 'w-full h-1/2 min-h-[210px] md:h-full md:w-1/2'
                        : 'flex-1 w-full h-full min-h-[340px]'
                    } min-w-0 bg-slate-200 dark:bg-slate-950 flex items-center justify-center overflow-auto p-1.5 sm:p-2`}
                  >
                    <iframe
                      title="Live Editor Preview"
                      srcDoc={previewSrcDoc}
                      sandbox="allow-scripts allow-forms allow-modals"
                      className={`bg-white border border-slate-700 rounded-xl shadow-xl transition-all ${
                        previewViewport === 'mobile' ? 'w-[375px] max-w-full h-full' : 'w-full h-full'
                      }`}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= 5. WORKSPACE SETTINGS VIEW ================= */}
          {section === 'settings' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="max-w-3xl mx-auto space-y-5">
                <h2 className="text-xl font-extrabold flex items-center gap-2">
                  <Settings className="w-5 h-5 text-emerald-400" />
                  <span>AI PRO Workspace Settings</span>
                </h2>

                <div
                  className={`p-5 rounded-2xl border space-y-4 ${
                    isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-400 mb-2">
                      ডিফল্ট উত্তর প্রদানের ভাষা (AI Language)
                    </label>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {[
                        { id: 'auto' as const, label: 'Auto (বাংলা ও ইংরেজি)' },
                        { id: 'bn' as const, label: 'বাংলা (Bengali)' },
                        { id: 'en' as const, label: 'English' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setChatLang(opt.id)}
                          className={`px-3.5 py-2 rounded-xl border font-semibold cursor-pointer ${
                            chatLang === opt.id
                              ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                              : isDarkMode
                              ? 'bg-slate-950 border-slate-700 text-slate-300'
                              : 'bg-slate-100 border-slate-300 text-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-800/40 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <div className="text-slate-400">নির্বাচিত Gemini মডেল</div>
                      <div className="font-bold font-mono text-emerald-400 mt-1">{selectedModel}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">আজকের দৈনিক কোটা ব্যবহার</div>
                      <div className="font-bold font-mono tabular-nums mt-1">
                        {quotaInfo.usedToday} / {quotaInfo.dailyLimitPerUser} (বাকি {quotaInfo.remainingToday})
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-800/40 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold">Cloud Sync (Firebase Google Account)</div>
                      <div className="text-[11px] text-slate-400">
                        {authUser
                          ? `সংযুক্ত: ${authUser.email} — চ্যাট ও প্রজেক্ট ক্লাউডে সংরক্ষিত হচ্ছে`
                          : 'চ্যাট ও প্রজেক্ট ক্লাউডে সেভ রাখতে Google অ্যাকাউন্ট দিয়ে Sign In করুন'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleGoogleAuth}
                      disabled={authLoading}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                    >
                      {authUser ? 'Sign Out' : 'Google Sign In'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ================= PUBLISH MODAL (NETLIFY, GITHUB, LIVE SERVER, ZIP) ================= */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ${
              isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="px-5 py-4 border-b border-slate-800/50 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Rocket className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-extrabold">Publish Project — {activeProject.name}</h3>
                  <p className="text-[11px] text-slate-400">
                    Netlify, GitHub Repository, Live Server অথবা ZIP ডাউনলোড
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Publish Provider Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs font-bold">
                {[
                  { id: 'netlify' as const, label: 'Netlify', icon: Globe },
                  { id: 'github' as const, label: 'GitHub Repo', icon: Github },
                  { id: 'server' as const, label: 'Live Server', icon: CloudUpload },
                  { id: 'zip' as const, label: 'Project ZIP', icon: Download },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setPublishTab(t.id);
                        setPublishStatus('idle');
                        setPublishResult(null);
                      }}
                      className={`py-2 px-2.5 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer ${
                        publishTab === t.id
                          ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                          : isDarkMode
                          ? 'bg-slate-950 border-slate-800 text-slate-300'
                          : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {publishTab === 'netlify' && (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-400 leading-relaxed">
                    সরাসরি Netlify REST API ব্যবহার করে আপনার ওয়েবসাইটটি লাইভ Netlify সাবডোমেইনে Publish করুন।
                  </p>
                  <div>
                    <label className="block font-semibold text-slate-400 mb-1">
                      Netlify Personal Access Token {netlifyEnvConfigured ? '(সার্ভারে সেট করা আছে — চাইলে নতুন দিন)' : '(আবশ্যক)'}
                    </label>
                    <input
                      type="password"
                      value={netlifyTokenInput}
                      onChange={(e) => setNetlifyTokenInput(e.target.value)}
                      placeholder="nfp_xxxxxxxxxxxxxxxxxxxx"
                      className={`w-full px-3.5 py-2.5 rounded-xl border font-mono outline-none ${
                        isDarkMode
                          ? 'bg-slate-950 border-slate-700 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={publishStatus === 'publishing'}
                    onClick={handlePublishNetlify}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {publishStatus === 'publishing' ? 'Netlify-তে আপলোড হচ্ছে...' : 'Publish to Netlify'}
                  </button>
                </div>
              )}

              {publishTab === 'github' && (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-400 leading-relaxed">
                    আপনার GitHub অ্যাকাউন্টে নতুন Repository তৈরি করে প্রজেক্টের সব ফাইল সরাসরি Push করুন।
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-400 mb-1">Repository Name</label>
                      <input
                        type="text"
                        value={githubRepoName}
                        onChange={(e) => setGithubRepoName(e.target.value)}
                        placeholder={activeProject.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}
                        className={`w-full px-3 py-2 rounded-xl border font-mono outline-none ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-white'
                            : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="flex items-center gap-2 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={githubPrivate}
                          onChange={(e) => setGithubPrivate(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        <span>Private Repository তৈরি করুন</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-400 mb-1">
                      GitHub Personal Access Token (repo scope) {githubEnvConfigured ? '(সার্ভারে সেট আছে)' : ''}
                    </label>
                    <input
                      type="password"
                      value={githubTokenInput}
                      onChange={(e) => setGithubTokenInput(e.target.value)}
                      placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                      className={`w-full px-3.5 py-2.5 rounded-xl border font-mono outline-none ${
                        isDarkMode
                          ? 'bg-slate-950 border-slate-700 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={publishStatus === 'publishing'}
                    onClick={handlePublishGithub}
                    className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {publishStatus === 'publishing' ? 'GitHub-এ Push হচ্ছে...' : 'Connect & Push to GitHub'}
                  </button>
                </div>
              )}

              {publishTab === 'server' && (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-400 leading-relaxed">
                    কোনো টোকেন ছাড়াই আমাদের বিল্ট-ইন হোস্টিং সার্ভারে সাথে সাথে লাইভ ওয়েবসাইট লিংক তৈরি করুন।
                  </p>
                  <div>
                    <label className="block font-semibold text-slate-400 mb-1">Custom URL Slug (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={customServerSlug}
                      onChange={(e) => setCustomServerSlug(e.target.value)}
                      placeholder="my-ai-site"
                      className={`w-full px-3.5 py-2.5 rounded-xl border font-mono outline-none ${
                        isDarkMode
                          ? 'bg-slate-950 border-slate-700 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={publishStatus === 'publishing'}
                    onClick={handlePublishServer}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {publishStatus === 'publishing' ? 'লাইভ হচ্ছে...' : 'Publish Live Now'}
                  </button>
                </div>
              )}

              {publishTab === 'zip' && (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-400">
                    সম্পূর্ণ প্রজেক্টের {activeProject.files.length}টি ফাইল একটি রেডি-টু-হোস্ট ZIP প্যাকেজ হিসেবে ডাউনলোড করুন।
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownloadProjectZip(activeProject)}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Project ZIP</span>
                  </button>
                </div>
              )}

              {/* Publish Status Feedback */}
              {publishResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    publishStatus === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    {publishStatus === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{publishResult.message}</span>
                  </div>
                  {publishResult.url && (
                    <a
                      href={publishResult.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono underline text-cyan-400 break-all"
                    >
                      <span>{publishResult.url}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ================= FULLSCREEN LIVE WEBSITE PREVIEW MODAL ================= */}
      {fullscreenPreviewModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/95 backdrop-blur-sm flex flex-col">
          <div className="px-3 sm:px-5 py-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                {fullscreenPreviewModal.title}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
              <div className="flex items-center rounded-lg p-0.5 bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setFullscreenPreviewViewport('desktop')}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1 font-semibold cursor-pointer ${
                    fullscreenPreviewViewport === 'desktop'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenPreviewViewport('mobile')}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1 font-semibold cursor-pointer ${
                    fullscreenPreviewViewport === 'mobile'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  handleOpenExtractedWebsiteInEditor(
                    fullscreenPreviewModal.files,
                    fullscreenPreviewModal.title.replace(/\s+—\s+Live Preview$/i, '')
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Code Editor</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleDownloadProjectZip({
                    name: fullscreenPreviewModal.title.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'sakib-ai-site',
                    type: 'website',
                    prompt: '',
                    files: fullscreenPreviewModal.files,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ZIP</span>
              </button>

              <button
                type="button"
                onClick={() => setFullscreenPreviewModal(null)}
                className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>বন্ধ করুন</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto p-2 sm:p-4 flex items-center justify-center bg-slate-950">
            <iframe
              title="Fullscreen Live Website Preview"
              srcDoc={buildLivePreviewSrcDoc(fullscreenPreviewModal.files)}
              sandbox="allow-scripts allow-forms allow-modals"
              className={`bg-white border border-slate-700 rounded-xl shadow-2xl transition-all ${
                fullscreenPreviewViewport === 'mobile' ? 'w-[375px] max-w-full h-full' : 'w-full h-full'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
