import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

/**
 * Packs the complete project files into an exportable ZIP archive
 * Includes Dockerfile, railway.json, termux-start.sh, and comprehensive setup README.
 */
export async function createProjectExportZip(): Promise<Buffer> {
  const zip = new JSZip();
  const rootDir = process.cwd();

  const ignoreList = new Set([
    'node_modules',
    'dist',
    'builds',
    'temp',
    'hosted_sites',
    '.git',
    '.DS_Store',
    '.env',
    'bun.lock',
    'aistudio',
    'apk-converter-bot.zip',
    'SKSAKIB16_WEBSITE.zip',
    '.firestore_quota_state.json',
    'cloudflare-config.json',
    'bot_server_vault.json',
    'smtp_vault.json',
    'admin_cred_vault.json',
    'registered_users_vault.json',
    '.admin_sessions.json',
    '.admin_settings_local.json',
    'workspace',
    '.vault_key',
    'bot_storage',
    '.firebase',
  ]);

  function addDirToZip(currentDir: string, zipFolder: JSZip) {
    const items = fs.readdirSync(currentDir);

    for (const item of items) {
      if (ignoreList.has(item)) continue;
      if (item.startsWith('.env.') && item !== '.env.example') continue;
      if (item.toLowerCase().endsWith('.mp4')) continue;
      if (item.toLowerCase().endsWith('.zip')) continue;

      const fullPath = path.join(currentDir, item);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        const subFolder = zipFolder.folder(item);
        if (subFolder) {
          addDirToZip(fullPath, subFolder);
        }
      } else {
        const fileContent = fs.readFileSync(fullPath);
        zipFolder.file(item, fileContent);
      }
    }
  }

  // Add all project files
  addDirToZip(rootDir, zip);

  // Add custom deployment files for Railway, Termux, and VPS
  zip.file(
    'Dockerfile',
    `# APK Converter Telegram Bot - Production Dockerfile
FROM node:20-bookworm-slim

WORKDIR /app

# Install Android APK build tools (aapt, zipalign, apksigner)
RUN apt-get update && apt-get install -y --no-install-recommends \\
    aapt android-framework-res zipalign apksigner default-jre-headless \\
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install

COPY . .

# Build Vite frontend
RUN npm run build

EXPOSE 3000

ENV PORT=3000
ENV NODE_ENV=production

CMD ["npm", "start"]
`
  );

  zip.file(
    'railway.json',
    JSON.stringify(
      {
        $schema: 'https://railway.app/railway.schema.json',
        build: {
          builder: 'NIXPACKS',
        },
        deploy: {
          startCommand: 'npm run build && npm start',
          healthcheckPath: '/api/bot/status',
          restartPolicyType: 'ON_FAILURE',
          restartPolicyMaxRetries: 10,
        },
      },
      null,
      2
    )
  );

  zip.file(
    'termux-start.sh',
    `#!/data/data/com.termux/files/usr/bin/bash
# Android Termux Deployment Script for APK Converter Bot

echo "🚀 Setting up APK Converter Bot on Android Termux..."

# Update packages and install Node.js and Android build tools
pkg update -y
pkg install nodejs-lts git aapt apksigner openjdk-17 -y

# Install project dependencies
echo "📦 Installing npm dependencies..."
npm install

# Check if .env exists
if [ ! -f .env ]; then
  echo "⚙️ Creating .env from .env.example..."
  cp .env.example .env
  echo "⚠️ Please edit .env file and add your BOT_TOKEN: nano .env"
fi

echo "✨ Starting APK Converter Telegram Bot..."
npm start
`
  );

  zip.file(
    'DEPLOYMENT_GUIDE_BN.md',
    `# 🚀 APK Converter Telegram Bot - ডেপ্লয়মেন্ট গাইড (Deployment Guide)

এই প্রজেক্টটি খুব সহজে **Android ফোন (Termux)** অথবা **Railway / VPS**-এ ২৪/৭ চালু রাখা যাবে।

---

## ১. টেলিগ্রাম বট টোকেন নেওয়া (@BotFather)
১. টেলিগ্রামে গিয়ে সার্চ করুন \`@BotFather\`
২. পাঠান \`/newbot\`
৩. বটের একটি নাম দিন (যেমন: \`APK Converter Bot\`)
৪. একটি ইউজারনেম দিন যা শেষে \`bot\` থাকবে (যেমন: \`my_apk_converter_bot\`)
৫. BotFather আপনাকে একটি **API Token** দেবে (যেমন: \`7123456789:ABCdef-XYZ...\`)
৬. বটের কমান্ড সেট করতে BotFather-এ পাঠান \`/setcommands\` এবং নির্বাচন করে পেস্ট করুন:
\`\`\`text
start - বট চালু করুন ও স্বাগতম বার্তা দেখুন
help - ব্যবহারের নিয়মাবলী ও টিপস
status - সিস্টেম ও বিল্ড স্ট্যাটাস দেখুন
\`\`\`

---

## ২. Android ফোনে ২৪/৭ চালানোর নিয়ম (Termux)
আপনার অ্যান্ড্রয়েড ফোন দিয়েই কোনো কম্পিউটার ছাড়াই বটটি চালাতে পারবেন:

১. Google Play Store অথবা F-Droid থেকে **Termux** অ্যাপ ইনস্টল করুন।
২. Termux ওপেন করে এই কমান্ডগুলো রান করুন:
\`\`\`bash
pkg update -y
pkg install nodejs-lts unzip -y
\`\`\`
৩. আপনার ডাউনলোড করা \`SKSAKIB16_WEBSITE.zip\` ফাইলটি Termux ফোল্ডারে নিয়ে আনজিপ করুন:
\`\`\`bash
unzip SKSAKIB16_WEBSITE.zip -d sksakib16-website
cd sksakib16-website
\`\`\`
৪. ডিপেন্ডেন্সি ইনস্টল করুন:
\`\`\`bash
npm install
\`\`\`
৫. আপনার টোকেন সেট করুন:
\`\`\`bash
export BOT_TOKEN="আপনার_টেলিগ্রাম_বট_টোকেন"
\`\`\`
৬. বট চালু করুন:
\`\`\`bash
npm start
\`\`\`
✅ এখন আপনার ফোন থেকেই টেলিগ্রাম বট চালু হয়ে গেছে! ব্যাকগ্রাউন্ডে সবসময় চালু রাখতে Termux-এ \`termux-wake-lock\` কমান্ড ব্যবহার করতে পারেন।

---

## ৩. Railway-তে ১-ক্লিকে ডেপ্লয়মেন্ট (ফ্রি হোস্টিং)
১. [Railway.app](https://railway.app)-এ যান এবং GitHub অ্যাকাউন্ট দিয়ে লগইন করুন।
২. "New Project" -> "Deploy from GitHub repo" নির্বাচন করুন।
৩. "Variables" ট্যাবে গিয়ে যুক্ত করুন:
   - \`BOT_TOKEN\`: আপনার টেলিগ্রাম বট টোকেন
   - \`PORT\`: \`3000\`
৪. Railway স্বয়ংক্রিয়ভাবে প্রজেক্ট বিল্ড ও রান করবে।
৫. আপনার বটের চ্যাটে গিয়ে \`/start\` লিখুন, বট স্বয়ংক্রিয়ভাবে কাজ করা শুরু করবে!

---

## ৪. VPS / Ubuntu সার্ভারে ডেপ্লয়মেন্ট
\`\`\`bash
git clone <your-repo>
cd apk-converter-bot
npm install
npm run build
pm2 start server.ts --name "apk-bot" --interpreter tsx
pm2 save
\`\`\`
`
  );

  return await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
}
