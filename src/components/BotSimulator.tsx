import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Paperclip,
  Bot,
  Download,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  RefreshCw,
} from 'lucide-react';
import { BuildResult } from '../types.ts';
import { downloadViaBlobSafe } from '../utils/browserHelpers.ts';

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text?: string;
  timestamp: string;
  isProgress?: boolean;
  buttons?: { text: string; data: string }[];
  apkData?: BuildResult;
  isError?: boolean;
}

export const BotSimulator: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      sender: 'bot',
      text: `👋 স্বাগতম! আমি **APK Converter Bot**।\n\nযেকোনো **ওয়েবসাইট লিংক**, **HTML ফাইল** অথবা **ZIP ফাইল** দিলেই আমি সাথে সাথে ইনস্টলযোগ্য **Android APK** বানিয়ে দেব!\n\n🚀 **কীভাবে ব্যবহার করবেন:**\n1️⃣ যেকোনো সাইট লিংক লিখুন (যেমন \`https://facebook.com\`)\n2️⃣ অথবা পেপারক্লিপ দিয়ে \`.html\` বা \`.zip\` ফাইল পাঠান\n3️⃣ মুহূর্তের মধ্যে APK ডাউনলোড ফাইল পেয়ে যাবেন!`,
      timestamp: '12:00 PM',
      buttons: [
        { text: 'ℹ️ নির্দেশিকা (/help)', data: '/help' },
        { text: '📊 সিস্টেম স্ট্যাটাস (/status)', data: '/status' },
      ],
    },
  ]);

  const [inputVal, setInputVal] = useState('');
  const [isBotTyping, setIsBotTyping] = useState(false);
  const [downloadingMsgId, setDownloadingMsgId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isBotTyping]);

  const addMessage = (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    const newMsg: ChatMessage = {
      ...msg,
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, newMsg]);
    return newMsg.id;
  };

  const handleSendText = async (textToSend?: string) => {
    const text = (textToSend || inputVal).trim();
    if (!text) return;

    if (!textToSend) setInputVal('');

    // Add user message
    addMessage({ sender: 'user', text });
    setIsBotTyping(true);

    try {
      const res = await fetch('/api/build/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: text.startsWith('/') ? text : undefined, message: text }),
      });
      const data = await res.json();

      setIsBotTyping(false);

      if (data.success) {
        addMessage({
          sender: 'bot',
          text: data.message,
          buttons: data.buttons,
          apkData: data.type === 'apk_ready' ? data.data : undefined,
          isError: data.type === 'error',
        });
      } else {
        addMessage({
          sender: 'bot',
          text: data.message || 'ত্রুটি ঘটেছে।',
          isError: true,
        });
      }
    } catch (err: any) {
      setIsBotTyping(false);
      addMessage({
        sender: 'bot',
        text: `সার্ভার ত্রুটি: ${err.message}`,
        isError: true,
      });
    }
  };

  const handleSendFile = async (file: File) => {
    // 1. User sends file
    addMessage({
      sender: 'user',
      text: `📎 ফাইল পাঠিয়েছেন: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`,
    });

    setIsBotTyping(true);

    // 2. Bot initial progress message
    const progressId = addMessage({
      sender: 'bot',
      text: `⏳ ফাইল গ্রহণ করা হয়েছে: \`${file.name}\`\n\n⚙️ APK বিল্ড পাইপলাইন শুরু হচ্ছে...`,
      isProgress: true,
    });

    const formData = new FormData();
    formData.append('file', file);

    try {
      // Simulate build steps
      await new Promise((r) => setTimeout(r, 600));
      updateMessageText(
        progressId,
        `⚙️ **ধাপ ১/৪:** AndroidManifest.xml এবং WebView কম্পাইল করা হচ্ছে...`
      );

      await new Promise((r) => setTimeout(r, 700));
      updateMessageText(
        progressId,
        `📦 **ধাপ ২/৪:** Web Assets, CSS, JS ও রিসোর্স বান্ডিল করা হচ্ছে...`
      );

      const res = await fetch('/api/build/simulate', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      await new Promise((r) => setTimeout(r, 600));
      updateMessageText(
        progressId,
        `🔐 **ধাপ ৩/৪:** Debug Keystore দিয়ে APK সাইন এবং ভ্যালিডেশন করা হচ্ছে...`
      );

      await new Promise((r) => setTimeout(r, 500));
      setIsBotTyping(false);

      if (data.success && data.type === 'apk_ready') {
        updateMessageText(progressId, `✅ **APK তৈরি সম্পন্ন হয়েছে!**`);

        addMessage({
          sender: 'bot',
          text: data.message,
          apkData: data.data,
        });
      } else {
        updateMessageText(
          progressId,
          `❌ **APK তৈরি ব্যর্থ হয়েছে:**\n${data.message || 'অজানা ত্রুটি'}`
        );
      }
    } catch (err: any) {
      setIsBotTyping(false);
      updateMessageText(progressId, `❌ ত্রুটি: ${err.message}`);
    }
  };

  const updateMessageText = (msgId: string, newText: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, text: newText } : m))
    );
  };

  const handleDownloadApk = async (msgId: string, apk: BuildResult) => {
    if (downloadingMsgId) return;
    setDownloadingMsgId(msgId);
    try {
      await downloadViaBlobSafe(apk.downloadUrl, apk.fileName);
    } catch (err: any) {
      addMessage({
        sender: 'bot',
        text: `❌ APK ডাউনলোড করা যায়নি: ${err?.message || 'ফাইলটির মেয়াদ শেষ হতে পারে। অনুগ্রহ করে পুনরায় তৈরি করুন।'}`,
        isError: true,
      });
    } finally {
      setDownloadingMsgId(null);
    }
  };

  const sendTestHtmlSample = () => {
    const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width"><title>Demo Game</title><style>body{background:#0f172a;color:#10b981;font-family:sans-serif;text-align:center;padding:40px;}button{background:#10b981;color:#0f172a;border:none;padding:12px 24px;border-radius:8px;font-weight:bold;margin-top:20px;}</style></head><body><h2>🎉 Hello from Android APK!</h2><p>This is a native Android WebView app converted by APK Converter Bot.</p><button onclick="alert('WebView JS bridge works perfectly!')">Click Test</button></body></html>`;
    const sampleFile = new File([html], 'demo-app.html', { type: 'text/html' });
    handleSendFile(sampleFile);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          টেলিগ্রাম বট লাইভ সিমুলেটর
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          টেলিগ্রাম বটের কার্যপ্রণালী ব্রাউজারেই পরীক্ষা করুন। নিচের প্রিসেট কমান্ড বা ফাইল পাঠিয়ে বটটির স্বয়ংক্রিয় প্রতিক্রিয়া দেখুন।
        </p>
      </div>

      {/* Simulator Container */}
      <div className="max-w-3xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[640px]">
        {/* Telegram Chat Header */}
        <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <span>APK Converter Bot</span>
                <span className="text-[10px] text-emerald-400 font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded">
                  bot
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                {isBotTyping ? 'টাইপ করছে...' : 'বট সক্রিয় রয়েছে'}
              </p>
            </div>
          </div>

          {/* Quick preset commands */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSendText('/start')}
              className="text-xs px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors cursor-pointer"
            >
              /start
            </button>
            <button
              type="button"
              onClick={() => handleSendText('/help')}
              className="text-xs px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors cursor-pointer"
            >
              /help
            </button>
            <button
              type="button"
              onClick={() => handleSendText('/status')}
              className="text-xs px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors cursor-pointer"
            >
              /status
            </button>
          </div>
        </div>

        {/* Chat Messages Area */}
        <div className="flex-1 bg-slate-950/70 p-4 overflow-y-auto space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2 shadow-sm ${
                  m.sender === 'user'
                    ? 'bg-emerald-600 text-white rounded-br-none'
                    : m.isError
                    ? 'bg-rose-950/40 border border-rose-500/30 text-rose-200 rounded-bl-none'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-bl-none'
                }`}
              >
                {/* Text Content */}
                {m.text && (
                  <div className="whitespace-pre-wrap font-sans">
                    {m.text.split('\n').map((line, idx) => (
                      <p key={idx} className={line.startsWith('•') || line.startsWith('1️⃣') ? 'mt-1' : ''}>
                        {line}
                      </p>
                    ))}
                  </div>
                )}

                {/* Inline APK Card if available */}
                {m.apkData && (
                  <div className="mt-2 p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-xs shrink-0">
                        APK
                      </div>
                      <div className="truncate">
                        <p className="font-bold text-white truncate">{m.apkData.fileName}</p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {m.apkData.fileSizeFormatted} · Debug Signed
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDownloadApk(m.id, m.apkData!)}
                      disabled={downloadingMsgId === m.id}
                      className="w-full py-2 px-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {downloadingMsgId === m.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {downloadingMsgId === m.id
                          ? 'ডাউনলোড হচ্ছে...'
                          : 'সরাসরি APK ফাইল ডাউনলোড করুন'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Inline Action Buttons */}
                {m.buttons && m.buttons.length > 0 && (
                  <div className="pt-2 flex flex-wrap gap-2 border-t border-slate-800/80">
                    {m.buttons.map((b, bIdx) => (
                      <button
                        key={bIdx}
                        type="button"
                        onClick={() => handleSendText(b.data)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 font-medium text-xs border border-slate-700 transition-colors cursor-pointer"
                      >
                        {b.text}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex justify-end text-[10px] text-slate-500 font-mono mt-1">
                  <span>{m.timestamp}</span>
                </div>
              </div>
            </div>
          ))}

          {isBotTyping && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400 bg-slate-900 border border-slate-800 px-3 py-2 rounded-xl rounded-bl-none w-28">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce"></span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:0.2s]"></span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:0.4s]"></span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Send Sample Banner */}
        <div className="bg-slate-900/90 border-t border-slate-800/80 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>দ্রুত টেস্ট করুন:</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSendText('https://facebook.com | আমার ফেসবুক')}
              className="text-xs px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400 font-medium cursor-pointer"
            >
              🌐 ফেসবুক (কাস্টম নাম)
            </button>
            <button
              type="button"
              onClick={() => handleSendText('https://wikipedia.org')}
              className="text-xs px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400 font-medium cursor-pointer"
            >
              🌐 wikipedia.org
            </button>
            <button
              type="button"
              onClick={() => handleSendText('/name আমার সুপার অ্যাপ')}
              className="text-xs px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-400 font-medium cursor-pointer"
            >
              🏷️ /name কমান্ড
            </button>
            <button
              type="button"
              onClick={sendTestHtmlSample}
              className="text-xs px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium cursor-pointer"
            >
              📄 টেস্ট HTML
            </button>
          </div>
        </div>

        {/* Input Bar */}
        <div className="bg-slate-950 p-3 border-t border-slate-800 flex items-center gap-2">
          {/* File Picker */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,.zip"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleSendFile(e.target.files[0]);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 border border-slate-800 transition-colors cursor-pointer"
            title="HTML অথবা ZIP ফাইল আপলোড করুন"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSendText();
              }
            }}
            placeholder="বার্তা লিখুন অথবা /start..."
            className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
          />

          <button
            type="button"
            onClick={() => handleSendText()}
            disabled={!inputVal.trim()}
            className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold transition-all cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
