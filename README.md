# AI PRO (SAKIB AI) · APK Converter Bot Studio & Website Link Maker

একটি পূর্ণাঙ্গ **AI PRO Website & Android App Builder (Google Gemini API)**, **Web-to-APK Builder**, **Penta-Bot Telegram Engine (৫টি বট)**, এবং **Website Upload & Live Link Maker** প্ল্যাটফর্ম।

---

## ✨ প্রধান ফিচারসমূহ (Features)

1. **✨ AI PRO (SAKIB AI Workspace)**
   - **AI Chat (ChatGPT-Style):** বাংলা ও ইংরেজিতে প্রশ্নোত্তর, প্রোগ্রামিং কোড লেখা (HTML, CSS, JS, Python, Java/Kotlin), বাগ ফিক্স, দীর্ঘ কথোপকথনের স্মৃতি, চ্যাট হিস্ট্রি সেভ, Copy ও Regenerate।
   - **AI Website Builder:** প্রম্পট লিখে সম্পূর্ণ রেসপনসিভ ওয়েবসাইট (HTML/CSS/JS + Backend) তৈরি, লাইভ প্রিভিউ ও ZIP ডাউনলোড।
   - **AI Android App Builder:** অ্যাপের নাম, লোগো ও বিবরণ দিয়ে Android Studio Compatible প্রজেক্ট ZIP এবং আমাদের Build Server থেকে আসল ইনস্টলযোগ্য `.apk` তৈরি।
   - **AI Code Editor (Monaco Editor):** ইন-ব্রাউজার ফাইল তৈরি/Rename/Delete, AI কোড জেনারেট ও বাগ ফিক্স এবং split-screen Live Preview।
   - **AI Publish System:** Netlify REST API, GitHub Repository Push, Live Server Hosting এবং ZIP ডাউনলোড।

2. **⚡ Web-to-APK Studio**
   - যেকোনো Website URL, একক `.html` ফাইল বা সম্পূর্ণ `.zip` প্রজেক্ট থেকে সরাসরি ইনস্টলযোগ্য Android APK তৈরি।

3. **🤖 Penta-Bot Telegram Engine (৫টি সমান্তরাল বট)**
   - **বট ১ (Primary APK Bot):** URL / HTML / ZIP থেকে দ্রুত Android APK তৈরি।
   - **বট ২ (Secondary APK Bot):** আলাদা বা ব্যাকআপ APK কনভার্টার বট।
   - **বট ৩ (🌐 Website Upload & Link Maker):** টেলিগ্রাম থেকেই `.html` বা `.zip` ওয়েবসাইট আপলোড করে লাইভ লিংক তৈরি।
   - **বট ৪ (🧬 APK File to Code Downloader):** টেলিগ্রাম চ্যাটে `.apk` ফাইল দিলে DEX, XML, AndroidManifest.xml কোড Extract ও `.zip` পাঠানো।
   - **বট ৫ (🤖 SAKIB AI PRO):** টেলিগ্রাম থেকেই AI চ্যাট, `/website`, `/app` (নাম + লোগো + প্রম্পট -> আসল APK + Source ZIP), `/code` ও ফাইল/ছবি বিশ্লেষণ।

4. **🛠️ আমার সাইট (Website ZIP Update) & 📥 Website Link Downloader**
   - ZIP আপলোড করে সম্পূর্ণ ওয়েবসাইট রিডিজাইন/লোগো/ব্যাকগ্রাউন্ড/Admin প্যানেল তৈরি এবং যেকোনো ওয়েবসাইটের আসল সোর্স ফাইল স্ক্যান ও ডাউনলোড।

5. **🛡️ Admin Control Panel (with AI PRO Control)**
   - ৫টি বট নিয়ন্ত্রণ, Gemini মডেল ও Usage Limit সেটিংস, AI ইউজার ব্লক/আনব্লক, প্রজেক্ট/পাবলিশ ম্যানেজমেন্ট এবং API/Build Error মনিটরিং।

---

## 🛠️ টেক স্ট্যাক (Tech Stack)

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Monaco Editor, Lucide Icons
- **Backend:** Node.js, Express, `@google/genai`, Netlify Functions (`netlify/functions/`), Multer, AdmZip, JSZip
- **Database & Auth:** Firebase Firestore & Firebase Authentication (Google Sign-In)

---

## 🚀 লোকাল বা সার্ভারে চালানোর নিয়ম (Quick Start)

### ১. প্রজেক্ট ক্লোন ও ডিপেন্ডেন্সি ইনস্টল
```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
cd YOUR_REPO_NAME
npm install
```

### ২. এনভায়রনমেন্ট ভেরিয়েবল সেটআপ (`.env` / Settings > Secrets)
`.env.example` কপি করে `.env` ফাইল তৈরি করুন:
```bash
cp .env.example .env
```

তারপর আপনার টোকেন ও কী সেট করুন:

| Variable | Description |
| :--- | :--- |
| `GEMINI_API_KEY` | Google Gemini API Key (সার্ভার-সাইডে সংরক্ষিত; AI PRO-এর জন্য আবশ্যক) |
| `PORT` | সার্ভার পোর্ট (ডিফল্ট `3000`) |
| `APP_URL` | আপনার লাইভ ডোমেইন/অ্যাপ লিংক (যেমন `https://your-app.onrender.com`) |
| `BOT_TOKEN` | বট ১-এর Telegram Bot Token (`@BotFather` থেকে নেওয়া) |
| `BOT_TOKEN_2` | বট ২-এর Telegram Bot Token (ঐচ্ছিক) |
| `BOT_TOKEN_3` | বট ৩-এর Telegram Bot Token (ঐচ্ছিক) |
| `BOT_TOKEN_4` | বট ৪-এর Telegram Bot Token (ঐচ্ছিক) |
| `BOT_TOKEN_5` | বট ৫ (AI PRO Bot)-এর Telegram Bot Token (ঐচ্ছিক) |
| `NETLIFY_AUTH_TOKEN` | Netlify Publish API Token (ঐচ্ছিক) |
| `GITHUB_TOKEN` | GitHub Personal Access Token (ঐচ্ছিক) |
| `ADMIN_USERNAME` | অ্যাডমিন লগইন ইউজারনেম |
| `ADMIN_PASSWORD` | অ্যাডমিন লগইন পাসওয়ার্ড (অবশ্যই পরিবর্তন করুন) |
| `CF_ACCOUNT_ID` | Cloudflare Account ID (ঐচ্ছিক) |
| `CF_API_TOKEN` | Cloudflare API Token (ঐচ্ছিক) |

### ৩. বিল্ড ও রান
```bash
# ডেভেলপমেন্ট মোডে চালাতে
npm run dev

# প্রোডাকশন বিল্ড ও রান করতে
npm run build
npm start
```

---

## 🌐 ফ্রি হোস্টিং / ডেপ্লয়মেন্ট (Deploy Live)

এই অ্যাপটি ফুল-স্ট্যাক Node.js + Express + Telegram Bot হওয়ায় **GitHub Pages**-এ শুধু ব্যাকএন্ড ছাড়া ফ্রন্টএন্ড কাজ করবে না। সম্পূর্ণ অ্যাপ ও বট ২৪/৭ চালু রাখতে GitHub থেকে সরাসরি নিচের যেকোনো ফ্রি/ক্লাউড Node.js হোস্টিংয়ে কানেক্ট করুন:

- **Render / Railway / Koyeb:**
  - GitHub পাবলিক রিপোজিটরি কানেক্ট করুন
  - **Build Command:** `npm install && npm run build`
  - **Start Command:** `npm start`
  - হোস্টিং ড্যাশবোর্ডের **Environment Variables** সেকশনে `BOT_TOKEN`, `BOT_TOKEN_2`, `BOT_TOKEN_3`, `ADMIN_PASSWORD`, `APP_URL` যুক্ত করুন।

---

## 🔒 নিরাপত্তা সতর্কতা (Security Notice)

- কখনোই `.env` ফাইল বা আসল `BOT_TOKEN`, `ADMIN_PASSWORD`, `CF_API_TOKEN` GitHub-এ আপলোড/কমিট করবেন না।
- `.gitignore` আগে থেকেই `.env`, `hosted_sites/`, `builds/`, `temp/` এবং রানটাইম ফাইলগুলো উপেক্ষা (ignore) করার জন্য কনফিগার করা আছে।
