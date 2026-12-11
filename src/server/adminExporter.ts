import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

export async function createAdminPanelZip(): Promise<Buffer> {
  const zip = new JSZip();

  // 1. package.json for standalone admin panel
  const adminPkg = {
    name: 'telegram-bot-admin-panel',
    version: '1.0.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'tsx server.ts',
      build: 'vite build',
      start: 'NODE_ENV=production tsx server.ts',
      preview: 'vite preview',
    },
    dependencies: {
      express: '^4.21.2',
      dotenv: '^17.2.3',
      multer: '^2.5.0',
      firebase: '^12.7.0',
      jszip: '^3.10.2',
      'lucide-react': '^0.546.0',
      react: '^19.0.1',
      'react-dom': '^19.0.1',
      vite: '^8.3.0',
      '@tailwindcss/vite': '^4.3.3',
      '@vitejs/plugin-react': '^6.1.1',
    },
    devDependencies: {
      typescript: '^7.0.2',
      tsx: '^4.21.0',
      tailwindcss: '^4.3.3',
      '@types/node': '^22.14.0',
      '@types/express': '^4.17.21',
      '@types/multer': '^2.3.0',
      '@types/react': '^19.3.0',
      '@types/react-dom': '^19.3.0',
    },
  };
  zip.file('package.json', JSON.stringify(adminPkg, null, 2));

  // 2. .env.example
  const envExample = `# Telegram Bot Admin Panel Configuration
PORT=3000
NODE_ENV=production

# Telegram Bot Token from @BotFather
BOT_TOKEN="YOUR_TELEGRAM_BOT_TOKEN_HERE"

# Admin Login Credentials
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="admin123456"
ADMIN_SECRET_KEY="super-secret-admin-token-key"

# Optional: Host URL for Webhook
APP_URL="https://your-domain.railway.app"
`;
  zip.file('.env.example', envExample);
  zip.file('.env', envExample.replace('YOUR_TELEGRAM_BOT_TOKEN_HERE', process.env.BOT_TOKEN || ''));

  // 3. README.md with comprehensive Bengali deployment guide
  const readmeMd = `# 🛡️ Telegram Bot Admin Web Control Panel

এই প্রজেক্টটি আপনার **Telegram APK Converter Bot**-এর জন্য একটি স্বতন্ত্র (Standalone) এবং সুরক্ষিত অ্যাডমিন কন্ট্রোল প্যানেল।

## ✨ মূল সুবিধাসমূহ
1. 🔐 **আলাদা অ্যাডমিন লগইন ও পাসওয়ার্ড:** সম্পূর্ণ সুরক্ষিত সেশন।
2. 🤖 **বট স্টার্ট / স্টপ / রিস্টার্ট:** এক ক্লিকে বট নিয়ন্ত্রণ।
3. 🟢 **রিয়েল-টাইম স্ট্যাটাস:** বট অনলাইন/অফলাইন এবং হেলথ ট্র্যাকিং।
4. 🔥 **Firebase ডেটাবেস:** ইউজার ডাটা, কনভার্সন হিস্টোরি ও লগ স্টোরেজ।
5. 📱 **APK সেটিংস:** ডিফল্ট অ্যাপের নাম ও গ্লোবাল অ্যাপ আইকন পরিবর্তন।
6. 📁 **ফাইল ম্যানেজার:** সার্ভার থেকে সরাসরি ফাইল দেখা, আপলোড ও ডিলিট করা।
7. 🌐 **ওয়েবহুক সাপোর্ট:** হাই-স্পিড ইনস্ট্যান্ট মেসেজ প্রসেসিং।

---

## 🚀 ডিপ্লয়মেন্ট নির্দেশনা (Deployment Guide)

### ১. Railway-তে ডেপ্লয় (সুপার সহজ - ফ্রি ও দ্রুত)
1. GitHub-এ একটি নতুন Repository তৈরি করুন এবং এই ZIP ফাইলের ফাইলগুলো পুশ করুন।
2. [Railway.app](https://railway.app)-এ যান এবং GitHub একাউন্ট দিয়ে লগইন করুন।
3. **New Project** -> **Deploy from GitHub repo** সিলেক্ট করুন।
4. **Variables** ট্যাবে গিয়ে নিচের ভেরিয়েবলগুলো যুক্ত করুন:
   - \`BOT_TOKEN\`: আপনার টেলিগ্রাম বট টোকেন
   - \`ADMIN_PASSWORD\`: আপনার পছন্দমতো অ্যাডমিন পাসওয়ার্ড
   - \`ADMIN_USERNAME\`: \`admin\`
5. Deploy বাটনে চাপুন। কয়েক সেকেন্ডের মধ্যে ওয়েবসাইট লাইভ হয়ে যাবে!

---

### ২. Render.com-এ ডেপ্লয়
1. Render.com-এ গিয়ে **New Web Service** সিলেক্ট করুন।
2. Build Command: \`npm install && npm run build\`
3. Start Command: \`npm run start\`
4. Environment Variables-এ \`BOT_TOKEN\` ও \`ADMIN_PASSWORD\` দিন।

---

### ৩. Android ফোনে Termux দিয়ে রান করার নিয়ম
\`\`\`bash
# ১. Termux আপডেট ও Node.js ইনস্টল
pkg update && pkg upgrade -y
pkg install nodejs-lts git unzip -y

# ২. প্রজেক্ট ফোল্ডারে প্রবেশ
cd telegram-bot-admin-panel
npm install

# ৩. সার্ভার চালু করুন
npm run dev
\`\`\`
ব্রাউজারে গিয়ে খুলুন: \`http://localhost:3000\`

---

## 🔑 ডিফল্ট অ্যাডমিন লগইন
- **Username:** \`admin\` (অথবা \`sk.sakibpro1@gmail.com\`)
- **Password:** \`admin123456\` (আপনি \`.env\` ফাইলে পরিবর্তন করতে পারবেন)

ধন্যবাদ!
`;
  zip.file('README.md', readmeMd);

  // 4. Copy configuration files
  const rootFiles = ['firebase-applet-config.json', 'firebase-blueprint.json', 'firestore.rules', 'vite.config.ts', 'tsconfig.json'];
  for (const f of rootFiles) {
    const fullPath = path.resolve(process.cwd(), f);
    if (fs.existsSync(fullPath)) {
      zip.file(f, fs.readFileSync(fullPath, 'utf8'));
    }
  }

  // 5. Standalone server.ts
  const serverPath = path.resolve(process.cwd(), 'server.ts');
  if (fs.existsSync(serverPath)) {
    zip.file('server.ts', fs.readFileSync(serverPath, 'utf8'));
  }

  // 6. Copy src directory (components, styles, server files)
  const addDirectoryToZip = (dirPath: string, zipPrefix: string) => {
    if (!fs.existsSync(dirPath)) return;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const ent of entries) {
      const entPath = path.join(dirPath, ent.name);
      const zipPath = path.join(zipPrefix, ent.name);
      if (ent.isDirectory()) {
        addDirectoryToZip(entPath, zipPath);
      } else {
        zip.file(zipPath, fs.readFileSync(entPath));
      }
    }
  };

  addDirectoryToZip(path.resolve(process.cwd(), 'src'), 'src');
  addDirectoryToZip(path.resolve(process.cwd(), 'templates'), 'templates');

  return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
