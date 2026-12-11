import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Palette,
  Search,
  Check,
  Sparkles,
  Save,
  Shuffle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Bookmark,
  Paintbrush,
  Zap,
} from 'lucide-react';
import { BENGALI_COLORS_500, type BengaliColorItem } from '../../data/bengaliColors500.ts';
import {
  applySiteColorToDocument,
  computeSitePalette,
  hexToRgbString,
  loadSavedSiteColorFromLocal,
  normalizeHex,
  parseAnyColorCode,
} from '../../utils/siteColorTheme.ts';

interface SiteColorSystemTabProps {
  authToken: string;
}

const SAVED_FAVORITES_KEY = 'admin_saved_favorite_colors_v1';

type ColorFamilyFilter = 'all' | 'red-pink' | 'orange-yellow' | 'green-cyan' | 'blue-purple' | 'brown-gold' | 'mono';

function getColorFamily(item: BengaliColorItem): ColorFamilyFilter {
  const n = item.name;
  if (/সাদা|কালো|ধূসর|ছাই|রুপালি|চারকোল|গ্রাফাইট|স্লেট|মেটালিক কালো|মেটালিক সাদা|ক্রোম|প্লাটিনাম|লবণ/.test(n)) {
    return 'mono';
  }
  if (/লাল|গোলাপি|মেরুন|বারগান্ডি|ওয়াইন|রুবি|চেরি|টমেটো|প্রবাল|স্যালমন|তরমুজ|স্ট্রবেরি|রাস্পবেরি|ক্রিমসন|স্কারলেট|কারমাইন|ফুশিয়া|ম্যাজেন্টা|জবা|গোলাপ|পদ্ম|ডালিম|লিচু/.test(n)) {
    return 'red-pink';
  }
  if (/কমলা|হলুদ|সোনালি|পিচ|অ্যাম্বার|মধু|সরিষা|কেশরী|জাফরান|আম|পেঁপে|কুমড়া|গাঁদা|বাটার|ভ্যানিলা|কলা|আনারস|শনি|বৃহস্পতি|পনির|মাখন/.test(n)) {
    return 'orange-yellow';
  }
  if (/সবুজ|পুদিনা|মিন্ট|পান্না|জলপাই|অ্যাভোকাডো|ফার্ন|শ্যাওলা|পিস্তাচিও|জেড|ফিরোজা|টারকয়েজ|অ্যাকোয়া|সায়ান|টিল|কাঁচা|ধান|তুলসী|নিম|এলাচ/.test(n)) {
    return 'green-cyan';
  }
  if (/নীল|বেগুনি|ল্যাভেন্ডার|ইন্ডিগো|অ্যামেথিস্ট|প্লাম|লাইলাক|অর্কিড|মভ|অপরাজিতা|ব্লুবেরি|স্যাফায়ার|নেপচুন|নক্ষত্র/.test(n)) {
    return 'blue-purple';
  }
  if (/বাদামি|চকলেট|কফি|তামা|ব্রোঞ্জ|ক্যারামেল|মেহগনি|বেইজ|খাকি|ট্যান|আইভরি|ক্রিম|সিয়েনা|মোচা|কোকো|বালি|গম|কাঠ|টফি|কুকি|বিস্কুট/.test(n)) {
    return 'brown-gold';
  }
  return 'all';
}

export const SiteColorSystemTab: React.FC<SiteColorSystemTabProps> = ({ authToken }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [familyFilter, setFamilyFilter] = useState<ColorFamilyFilter>('all');
  const [selectedColor, setSelectedColor] = useState<BengaliColorItem>(BENGALI_COLORS_500[0]);
  const [activeSiteColor, setActiveSiteColor] = useState<{
    id?: number;
    name: string;
    hex: string;
  } | null>(() => loadSavedSiteColorFromLocal());
  const [customHexInput, setCustomHexInput] = useState(BENGALI_COLORS_500[0].hex);
  const [savedFavorites, setSavedFavorites] = useState<BengaliColorItem[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_FAVORITES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isBusy, setIsBusy] = useState(false);
  const [autoApplyOnCode, setAutoApplyOnCode] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const codeApplyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/public/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (!mounted || !data?.success) return;
        const hex = normalizeHex(data.siteColorHex);
        if (hex) {
          const matched =
            BENGALI_COLORS_500.find((c) => c.id === Number(data.siteColorId)) ||
            BENGALI_COLORS_500.find((c) => c.hex.toUpperCase() === hex) || {
              id: Number(data.siteColorId || 0),
              name: data.siteColorName || hex,
              hex,
            };
          setSelectedColor(matched);
          setCustomHexInput(hex);
          setActiveSiteColor({
            id: matched.id,
            name: data.siteColorName || matched.name,
            hex,
          });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
      if (codeApplyTimerRef.current) {
        clearTimeout(codeApplyTimerRef.current);
      }
    };
  }, []);

  const filteredColors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BENGALI_COLORS_500.filter((item) => {
      if (familyFilter !== 'all' && getColorFamily(item) !== familyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.hex.toLowerCase().includes(q) ||
        String(item.id) === q ||
        `#${item.id}` === q
      );
    });
  }, [searchQuery, familyFilter]);

  const previewPalette = useMemo(
    () => computeSitePalette(selectedColor.hex),
    [selectedColor.hex]
  );

  const resolveColorFromInput = (raw: string, allowShortHex = true): BengaliColorItem | null => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;

    // 1. Numeric ID 1..500 (e.g., "25" without "#" so "#123" stays a valid 3-digit HEX)
    if (/^\d{1,3}$/.test(trimmed)) {
      const numId = Number(trimmed);
      if (numId >= 1 && numId <= BENGALI_COLORS_500.length) {
        return BENGALI_COLORS_500[numId - 1];
      }
    }

    // 2. If not allowing 3-digit shorthand mid-typing, wait for full 6-digit hex or rgb/hsl/name
    if (!allowShortHex && /^#?[0-9a-fA-F]{3}$/.test(trimmed)) {
      return null;
    }

    const parsed = parseAnyColorCode(trimmed);
    if (parsed) {
      const existing = BENGALI_COLORS_500.find((c) => c.hex.toUpperCase() === parsed.hex);
      return (
        existing || {
          id: 0,
          name: `কালার কোড (${parsed.hex})`,
          hex: parsed.hex,
        }
      );
    }

    // 3. Exact Bengali color name match
    const byName = BENGALI_COLORS_500.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    return byName || null;
  };

  const scheduleAutoApplyColor = (target: BengaliColorItem, delayMs = 420) => {
    if (codeApplyTimerRef.current) {
      clearTimeout(codeApplyTimerRef.current);
    }
    applySiteColorToDocument(target, true);
    setActiveSiteColor({
      id: target.id,
      name: target.name,
      hex: target.hex,
    });
    codeApplyTimerRef.current = setTimeout(() => {
      persistColorToServer('apply', target);
    }, delayMs);
  };

  const handleSelectColor = (color: BengaliColorItem) => {
    setSelectedColor(color);
    setCustomHexInput(color.hex);
    setBanner(null);
  };

  const handleColorCodeTextChange = (value: string) => {
    setCustomHexInput(value);
    const resolved = resolveColorFromInput(value, false);
    if (resolved) {
      setSelectedColor(resolved);
      if (autoApplyOnCode) {
        scheduleAutoApplyColor(resolved, 450);
      }
    }
  };

  const handleSelectCustomHex = (overrideRaw?: string) => {
    if (codeApplyTimerRef.current) {
      clearTimeout(codeApplyTimerRef.current);
    }
    const targetRaw = overrideRaw !== undefined ? overrideRaw : customHexInput;
    const resolved = resolveColorFromInput(targetRaw, true);
    if (!resolved) {
      setBanner({
        type: 'error',
        text: 'সঠিক রঙ কোড দিন — যেমন: #EF4444, #F00, rgb(239, 68, 68), red অথবা ১-৫০০ নম্বর।',
      });
      return;
    }
    setSelectedColor(resolved);
    setCustomHexInput(resolved.hex);
    if (autoApplyOnCode) {
      applySiteColorToDocument(resolved, true);
      setActiveSiteColor({ id: resolved.id, name: resolved.name, hex: resolved.hex });
      persistColorToServer('apply', resolved);
    } else {
      setBanner({
        type: 'success',
        text: `রঙ কোড ${resolved.hex} (${resolved.name}) নির্বাচন করা হয়েছে! এখন "Apply All Colors" ক্লিক করুন।`,
      });
    }
  };

  const persistColorToServer = async (
    action: 'apply' | 'save' | 'reset',
    targetColor?: BengaliColorItem
  ) => {
    setIsBusy(true);
    setBanner(null);
    try {
      const payload =
        action === 'reset'
          ? { action: 'reset' }
          : {
              action,
              hex: targetColor?.hex || selectedColor.hex,
              name: targetColor?.name || selectedColor.name,
              id: targetColor?.id ?? selectedColor.id,
            };

      const res = await fetch('/api/admin/settings/color', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        window.dispatchEvent(new Event('admin-session-expired'));
        return;
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'রং সেভ করা যায়নি।');
      }

      if (action === 'reset') {
        applySiteColorToDocument(null, true);
        setActiveSiteColor(null);
        window.dispatchEvent(
          new CustomEvent('site-settings-updated', {
            detail: { siteColorHex: '', siteColorName: '', siteColorId: 0 },
          })
        );
      } else {
        const applied = {
          id: Number(data.data?.siteColorId || targetColor?.id || selectedColor.id || 0),
          name: data.data?.siteColorName || targetColor?.name || selectedColor.name,
          hex: data.data?.siteColorHex || targetColor?.hex || selectedColor.hex,
        };
        applySiteColorToDocument(applied, true);
        setActiveSiteColor(applied);
        window.dispatchEvent(
          new CustomEvent('site-settings-updated', {
            detail: {
              siteColorHex: applied.hex,
              siteColorName: applied.name,
              siteColorId: applied.id,
            },
          })
        );
      }

      setBanner({ type: 'success', text: data.message });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'সার্ভারে রং আপডেট করতে সমস্যা হয়েছে।' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleApplyAllColors = () => {
    persistColorToServer('apply', selectedColor);
  };

  const handleSaveColor = async () => {
    setSavedFavorites((prev) => {
      const filtered = prev.filter((c) => c.hex.toUpperCase() !== selectedColor.hex.toUpperCase());
      const next = [selectedColor, ...filtered].slice(0, 24);
      try {
        localStorage.setItem(SAVED_FAVORITES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    await persistColorToServer('save', selectedColor);
  };

  const handleRandomColor = () => {
    const idx = Math.floor(Math.random() * BENGALI_COLORS_500.length);
    const chosen = BENGALI_COLORS_500[idx];
    setSelectedColor(chosen);
    setCustomHexInput(chosen.hex);
    persistColorToServer('apply', chosen);
  };

  const handlePreviousColor = () => {
    const currentIdx = BENGALI_COLORS_500.findIndex((c) => c.id === selectedColor.id);
    const prevIdx =
      currentIdx <= 0 ? BENGALI_COLORS_500.length - 1 : currentIdx - 1;
    const chosen = BENGALI_COLORS_500[prevIdx];
    setSelectedColor(chosen);
    setCustomHexInput(chosen.hex);
    persistColorToServer('apply', chosen);
  };

  const handleNextColor = () => {
    const currentIdx = BENGALI_COLORS_500.findIndex((c) => c.id === selectedColor.id);
    const nextIdx =
      currentIdx === -1 || currentIdx >= BENGALI_COLORS_500.length - 1
        ? 0
        : currentIdx + 1;
    const chosen = BENGALI_COLORS_500[nextIdx];
    setSelectedColor(chosen);
    setCustomHexInput(chosen.hex);
    persistColorToServer('apply', chosen);
  };

  const handleResetDefault = () => {
    persistColorToServer('reset');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
            <Palette className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white">
              Website Full Color Change System (৫০০টি বাংলা রঙ)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              যেকোনো একটি রঙ বেছে নিয়ে <strong>Apply All Colors</strong> চাপলেই পুরো ওয়েবসাইটের ব্যাকগ্রাউন্ড, হেডার, ফুটার, কার্ড, বাটন, টেক্সট, ইনপুট, লগইন পেজ ও অ্যাডমিন প্যানেলের রং বদলে যাবে।
            </p>
          </div>
        </div>

        <div className="text-xs px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 shrink-0">
          <span className="text-slate-400 block text-[11px]">বর্তমান লাইভ সাইট রঙ:</span>
          {activeSiteColor ? (
            <div className="flex items-center gap-2 mt-0.5 font-bold text-white">
              <span
                data-swatch-true-color="true"
                className="w-3.5 h-3.5 rounded-sm border border-white/30 inline-block shrink-0"
                style={{ backgroundColor: activeSiteColor.hex }}
              />
              <span>
                {activeSiteColor.id ? `#${activeSiteColor.id} ` : ''}
                {activeSiteColor.name} ({activeSiteColor.hex})
              </span>
            </div>
          ) : (
            <span className="font-bold text-emerald-400">ডিফল্ট থিম (Default)</span>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Selected Color + Live Mini Preview + Custom Picker + 7 Control Buttons */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Selected Color Summary */}
          <div className="lg:col-span-5 flex items-center gap-4">
            <div
              data-swatch-true-color="true"
              className="w-20 h-20 rounded-2xl border-2 border-white/25 shadow-xl shrink-0 flex items-end justify-end p-1.5"
              style={{ backgroundColor: selectedColor.hex }}
            >
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/65 text-white">
                #{selectedColor.id || 'Custom'}
              </span>
            </div>
            <div className="min-w-0 space-y-1">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                নির্বাচিত রঙ (Selected Color)
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-white truncate">
                {selectedColor.id ? `${selectedColor.id}. ` : ''}
                {selectedColor.name}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-cyan-300">
                  {selectedColor.hex}
                </span>
                <span className="text-[11px] text-slate-400">
                  ({previewPalette.isLight ? 'লাইট থিম' : 'ডার্ক থিম'})
                </span>
              </div>
            </div>
          </div>

          {/* Direct Color Code Changer + Color Picker + Select Color */}
          <div className="lg:col-span-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-300">
                রঙ কোড দিন (HEX / RGB / HSL / ১-৫০০)
              </label>
              <button
                type="button"
                data-color-control="true"
                onClick={() => setAutoApplyOnCode((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                  autoApplyOnCode
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                }`}
                title="চালু থাকলে রঙ কোড লেখার সাথে সাথে পুরো সাইট বদলে যাবে"
              >
                <Zap className="w-3 h-3" />
                <span>{autoApplyOnCode ? 'কোড দিলেই সাইট পরিবর্তন: চালু' : 'ম্যানুয়াল সিলেক্ট'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={normalizeHex(customHexInput) || selectedColor.hex}
                onChange={(e) => {
                  const hex = e.target.value.toUpperCase();
                  setCustomHexInput(hex);
                  const found = BENGALI_COLORS_500.find((c) => c.hex.toUpperCase() === hex);
                  const target = found || { id: 0, name: `কালার কোড (${hex})`, hex };
                  setSelectedColor(target);
                  if (autoApplyOnCode) {
                    scheduleAutoApplyColor(target, 380);
                  }
                }}
                className="w-11 h-10 rounded-xl cursor-pointer border border-slate-700 bg-slate-950 p-1 shrink-0"
                title="কালার পিকার থেকে রঙ বাছুন"
              />
              <input
                type="text"
                value={customHexInput}
                onChange={(e) => handleColorCodeTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSelectCustomHex();
                  }
                }}
                placeholder="#EF4444 বা rgb(239,68,68)"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white outline-none"
              />
              <button
                type="button"
                data-color-control="true"
                onClick={() => handleSelectCustomHex()}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-600 cursor-pointer shrink-0"
              >
                Select Color
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-slate-400 font-mono mr-1">
                {hexToRgbString(selectedColor.hex)}
              </span>
              {['#EF4444', '#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EC4899', '#000000', '#FFFFFF'].map(
                (presetHex) => (
                  <button
                    key={presetHex}
                    type="button"
                    data-swatch-true-color="true"
                    onClick={() => {
                      const existing = BENGALI_COLORS_500.find(
                        (c) => c.hex.toUpperCase() === presetHex
                      );
                      const target = existing || {
                        id: 0,
                        name: `কালার কোড (${presetHex})`,
                        hex: presetHex,
                      };
                      setSelectedColor(target);
                      setCustomHexInput(presetHex);
                      if (codeApplyTimerRef.current) clearTimeout(codeApplyTimerRef.current);
                      applySiteColorToDocument(target, true);
                      setActiveSiteColor({ id: target.id, name: target.name, hex: target.hex });
                      persistColorToServer('apply', target);
                    }}
                    className="w-5 h-5 rounded-md border border-white/25 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: presetHex }}
                    title={`কোড ${presetHex} প্রয়োগ করুন`}
                  />
                )
              )}
            </div>
          </div>

          {/* Live Mini Theme Preview Card */}
          <div className="lg:col-span-3">
            <div
              data-swatch-true-color="true"
              className="rounded-xl p-3 border space-y-2"
              style={{
                backgroundColor: previewPalette.bg,
                borderColor: previewPalette.border,
                color: previewPalette.text,
              }}
            >
              <div
                data-swatch-true-color="true"
                className="px-2 py-1 rounded text-[11px] font-bold flex items-center justify-between"
                style={{
                  backgroundColor: previewPalette.headerBg,
                  color: previewPalette.text,
                }}
              >
                <span>লাইভ প্রিভিউ</span>
                <span>Aa</span>
              </div>
              <div
                data-swatch-true-color="true"
                className="p-2 rounded border text-[11px]"
                style={{
                  backgroundColor: previewPalette.surface,
                  borderColor: previewPalette.border,
                  color: previewPalette.textMuted,
                }}
              >
                কার্ড ও লেখা নমুনা
              </div>
              <div
                data-swatch-true-color="true"
                className="px-2.5 py-1 rounded text-center text-[11px] font-bold"
                style={{
                  backgroundColor: previewPalette.btnBg,
                  color: previewPalette.btnText,
                }}
              >
                বাটন প্রিভিউ
              </div>
            </div>
          </div>
        </div>

        {/* All Required Control Buttons */}
        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-color-control="true"
            disabled={isBusy}
            onClick={handleApplyAllColors}
            className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            <Paintbrush className="w-4 h-4" />
            <span>Apply All Colors</span>
          </button>

          <button
            type="button"
            data-color-control="true"
            disabled={isBusy}
            onClick={handleSaveColor}
            className="px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Save Color</span>
          </button>

          <button
            type="button"
            data-color-control="true"
            disabled={isBusy}
            onClick={handleRandomColor}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Random Color</span>
          </button>

          <button
            type="button"
            data-color-control="true"
            disabled={isBusy}
            onClick={handlePreviousColor}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center gap-1 border border-slate-700 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous Color</span>
          </button>

          <button
            type="button"
            data-color-control="true"
            disabled={isBusy}
            onClick={handleNextColor}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center gap-1 border border-slate-700 cursor-pointer"
          >
            <span>Next Color</span>
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-color-control="true"
            disabled={isBusy}
            onClick={handleResetDefault}
            className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-50 text-rose-300 font-bold text-xs inline-flex items-center gap-1.5 border border-rose-500/35 cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default Color</span>
          </button>
        </div>

        {/* Saved Favorites Bar (reusable anytime) */}
        {savedFavorites.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80 space-y-2">
            <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-cyan-400" />
              <span>সংরক্ষিত পছন্দের রঙসমূহ (বারবার ব্যবহার করুন):</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {savedFavorites.map((fav) => (
                <button
                  key={fav.hex + fav.name}
                  type="button"
                  data-color-control="true"
                  onClick={() => {
                    handleSelectColor(fav);
                    persistColorToServer('apply', fav);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:border-cyan-400 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span
                    data-swatch-true-color="true"
                    className="w-3.5 h-3.5 rounded-sm border border-white/25 inline-block"
                    style={{ backgroundColor: fav.hex }}
                  />
                  <span>{fav.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">{fav.hex}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Search & Category Filter for 500 Bengali Colors */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="রঙের বাংলা নাম, নম্বর (১-৫০০) বা HEX কোড লিখে খুঁজুন... (যেমন: লাল, নীল, সোনালি, #EF4444)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
            />
          </div>
          <div className="text-xs font-semibold text-slate-300 shrink-0 tabular-nums">
            মোট পাওয়া গেছে: <span className="text-emerald-400 font-bold">{filteredColors.length}</span> / ৫০০ টি রঙ
          </div>
        </div>

        {/* Family Quick Filters */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'সব রঙ (৫০০)' },
            { id: 'red-pink', label: 'লাল ও গোলাপি' },
            { id: 'orange-yellow', label: 'কমলা ও হলুদ' },
            { id: 'green-cyan', label: 'সবুজ ও ফিরোজা' },
            { id: 'blue-purple', label: 'নীল ও বেগুনি' },
            { id: 'brown-gold', label: 'বাদামি ও সোনালি' },
            { id: 'mono', label: 'সাদা, ধূসর ও কালো' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              data-color-control="true"
              onClick={() => setFamilyFilter(cat.id as ColorFamilyFilter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-all ${
                familyFilter === cat.id
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* 500 Color Cards Grid */}
        {filteredColors.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            কোনো রঙ পাওয়া যায়নি। অন্য নাম বা HEX কোড দিয়ে খুঁজুন।
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 max-h-[640px] overflow-y-auto pr-1">
            {filteredColors.map((item) => {
              const isSelected =
                selectedColor.id === item.id &&
                selectedColor.hex.toUpperCase() === item.hex.toUpperCase();
              const isApplied =
                activeSiteColor?.hex?.toUpperCase() === item.hex.toUpperCase();

              return (
                <button
                  key={item.id}
                  type="button"
                  data-color-control="true"
                  onClick={() => handleSelectColor(item)}
                  onDoubleClick={() => {
                    handleSelectColor(item);
                    persistColorToServer('apply', item);
                  }}
                  title="সিলেক্ট করতে ক্লিক করুন • সাথে সাথে প্রয়োগ করতে ডাবল-ক্লিক করুন"
                  className={`group text-left rounded-xl p-2 border transition-all cursor-pointer flex flex-col gap-2 ${
                    isSelected
                      ? 'bg-slate-800 border-emerald-400 ring-2 ring-emerald-400/40'
                      : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div
                    data-swatch-true-color="true"
                    className="w-full h-12 rounded-lg border border-white/15 relative flex items-start justify-between p-1.5"
                    style={{ backgroundColor: item.hex }}
                  >
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/55 text-white">
                      {item.id}
                    </span>
                    {isApplied && (
                      <span className="w-5 h-5 rounded-full bg-black/70 text-emerald-300 flex items-center justify-center">
                        <Check className="w-3 h-3" data-swatch-icon="true" />
                      </span>
                    )}
                    {isSelected && !isApplied && (
                      <span className="w-5 h-5 rounded-full bg-black/70 text-cyan-300 flex items-center justify-center">
                        <Sparkles className="w-3 h-3" data-swatch-icon="true" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 px-0.5">
                    <div className="text-xs font-bold text-white truncate">{item.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">{item.hex}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
