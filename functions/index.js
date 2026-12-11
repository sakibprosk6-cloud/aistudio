const functions = require('firebase-functions');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');

admin.initializeApp();

/**
 * Configure Nodemailer Transporter using environment variables or Firebase Functions Config.
 * Set via:
 *   firebase functions:config:set gmail.email="your-email@gmail.com" gmail.password="your-16-char-app-password"
 * or environment variables:
 *   GMAIL_USER, GMAIL_APP_PASSWORD, SMTP_USER, SMTP_PASS
 */
function createTransporter() {
  const config = functions.config && functions.config().gmail ? functions.config().gmail : {};
  const user = process.env.GMAIL_USER || process.env.SMTP_USER || config.email || '';
  const pass = (process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || config.password || '').replace(/\s+/g, '');

  if (!user || !pass) {
    console.warn('⚠️ Gmail credentials not configured in Cloud Functions. Set via environment or functions.config().gmail');
    return null;
  }

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
  });
}

/**
 * Generates the responsive Bengali & English Welcome Email HTML template.
 */
function getWelcomeEmailHtml(userName, userEmail, siteName, siteUrl) {
  const safeSiteName = siteName || 'APK Converter Bot Studio';
  const safeUserName = userName || userEmail.split('@')[0] || 'User';
  const safeSiteUrl = siteUrl || 'https://ais-dev-liuxy2ua63ybyq6432bttv-263933732722.asia-southeast1.run.app';
  const nowFormatted = new Date().toLocaleString('bn-BD', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${safeSiteName} - স্বাগতম!</title>
    </head>
    <body style="margin: 0; padding: 24px 12px; background-color: #030712; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f3f4f6;">
      <div style="max-width: 560px; margin: 0 auto; background: #0b1329; border: 1px solid #1e293b; border-radius: 20px; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.6);">
        <!-- Header Brand Banner -->
        <div style="background: linear-gradient(135deg, #065f46 0%, #064e3b 40%, #0f172a 100%); padding: 32px 28px; text-align: center; border-bottom: 1px solid #10b98133;">
          <div style="display: inline-block; background: #10b98126; border: 1px solid #10b98166; padding: 6px 14px; border-radius: 9999px; font-size: 11px; font-weight: 700; color: #6ee7b7; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px;">
            🎉 একাউন্ট নিবন্ধন সফল
          </div>
          <h1 style="margin: 0; font-size: 22px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">
            ${safeSiteName}
          </h1>
          <p style="margin: 6px 0 0; font-size: 13px; color: #a7f3d0;">
            আপনার নতুন অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!
          </p>
        </div>

        <!-- Body -->
        <div style="padding: 30px 28px;">
          <p style="margin: 0 0 16px; font-size: 15px; color: #f3f4f6; line-height: 1.6;">
            প্রিয় <strong>${safeUserName}</strong>,
          </p>
          <p style="margin: 0 0 20px; font-size: 14px; color: #cbd5e1; line-height: 1.7;">
            অভিনন্দন! আপনার জিমেইল (<span style="color: #38bdf8; font-weight: 600;">${userEmail}</span>) দিয়ে আমাদের প্ল্যাটফর্মে একটি নতুন অ্যাকাউন্ট খোলা হয়েছে। এখন আপনি ওয়েবসাইটের সকল ফিচার নির্বিঘ্নে ব্যবহার করতে পারবেন।
          </p>

          <!-- Account Details Card -->
          <div style="background: #030712; border: 1px solid #1e293b; border-radius: 14px; padding: 18px 20px; margin-bottom: 24px;">
            <div style="font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; border-bottom: 1px solid #1e293b; padding-bottom: 6px;">
              নিবন্ধিত অ্যাকাউন্টের বিবরণ (Account Details)
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <tr>
                <td style="padding: 6px 0; color: #94a3b8; width: 140px;">ব্যবহারকারীর নাম:</td>
                <td style="padding: 6px 0; color: #f3f4f6; font-weight: 600;">${safeUserName}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #94a3b8;">নিবন্ধিত জিমেইল:</td>
                <td style="padding: 6px 0; color: #38bdf8; font-weight: 600; font-family: monospace;">${userEmail}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #94a3b8;">প্ল্যাটফর্ম:</td>
                <td style="padding: 6px 0; color: #34d399; font-weight: 600;">${safeSiteName}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #94a3b8;">রেজিস্ট্রেশনের সময়:</td>
                <td style="padding: 6px 0; color: #cbd5e1;">${nowFormatted}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #94a3b8;">নিরাপত্তা:</td>
                <td style="padding: 6px 0; color: #10b981; font-weight: 600;">Google Firebase Auth সুরক্ষিত</td>
              </tr>
            </table>
          </div>

          <!-- Feature Bullets -->
          <div style="margin-bottom: 26px;">
            <div style="font-size: 13px; font-weight: 700; color: #e2e8f0; margin-bottom: 12px;">
              ✨ আপনার জন্য প্রস্তুত ফিচারসমূহ:
            </div>
            <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 16px;">
              <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: #cbd5e1; line-height: 1.8;">
                <li><strong>APK Converter Studio:</strong> যেকোনো সাইট লিংক বা ZIP থেকে Android APK বিল্ড করুন</li>
                <li><strong>SAKIB AI PRO Workspace:</strong> শক্তিশালী AI দিয়ে ওয়েবসাইট, কোড ও অ্যাপ ডিজাইন</li>
                <li><strong>Telegram Bot Automation:</strong> ৫টি টেলিগ্রাম বটের মাধ্যমে স্বয়ংক্রিয় সেবা</li>
                <li><strong>Website & Link Hosting:</strong> কাস্টম URL ও শর্ট লিংকে ওয়েবসাইট হোস্ট করুন</li>
                <li><strong>APK to Code Extractor:</strong> যেকোনো APK থেকে সোর্স কোড ও ফাইল ডাউনলোড</li>
              </ul>
            </div>
          </div>

          <!-- CTA Button -->
          <div style="text-align: center; margin: 30px 0 10px;">
            <a href="${safeSiteUrl}" target="_blank" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #022c22; font-weight: 800; font-size: 14px; text-decoration: none; padding: 14px 32px; border-radius: 12px; box-shadow: 0 4px 16px rgba(16, 185, 129, 0.4); text-transform: uppercase; letter-spacing: 0.5px;">
              ড্যাশবোর্ডে প্রবেশ করুন (Open Dashboard) &rarr;
            </a>
          </div>
        </div>

        <!-- Footer -->
        <div style="background: #030712; border-top: 1px solid #1e293b; padding: 20px 28px; text-align: center; font-size: 11px; color: #64748b; line-height: 1.6;">
          <p style="margin: 0 0 6px;">
            🔒 এই ইমেইলটি Google Firebase Cloud Functions ও ${safeSiteName} স্বয়ংক্রিয় সিস্টেম কর্তৃক পাঠানো হয়েছে।
          </p>
          <p style="margin: 0;">
            আপনার কোনো পাসওয়ার্ড প্রয়োজন নেই — পরবর্তীতে যেকোনো সময় সরাসরি এই Gmail দিয়ে লগইন করতে পারবেন।
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Trigger 1: Firebase Auth user.onCreate
 * Runs automatically when a user signs up for the first time via Firebase Auth.
 */
exports.sendWelcomeEmailOnAuth = functions.auth.user().onCreate(async (user) => {
  const email = String(user.email || '').trim();
  if (!email) {
    console.log('No email associated with user:', user.uid);
    return null;
  }

  const displayName = String(user.displayName || '').trim() || email.split('@')[0] || 'User';
  console.log(`Sending welcome email to new Firebase Auth user: ${email} (${displayName})`);

  const transporter = createTransporter();
  if (!transporter) {
    console.warn(`Could not send welcome email to ${email}: Transporter not configured.`);
    return null;
  }

  try {
    const siteName = 'APK Converter Bot Studio';
    const html = getWelcomeEmailHtml(displayName, email, siteName);

    await transporter.sendMail({
      from: `"${siteName}" <${transporter.options.auth.user}>`,
      to: email,
      subject: `[${siteName}] আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে! স্বাগতম 🎉`,
      text: `অভিনন্দন ${displayName}! আপনার অ্যাকাউন্ট (${email}) সফলভাবে খোলা হয়েছে।`,
      html,
    });

    console.log(`✅ Welcome email successfully delivered to ${email}`);
    return { success: true, email };
  } catch (err) {
    console.error(`❌ Failed to send welcome email to ${email}:`, err);
    return null;
  }
});

/**
 * Trigger 2: Firestore /registered_users/{uid} onCreate
 * Catches user creation in Firestore database.
 */
exports.sendWelcomeEmailOnFirestoreUser = functions.firestore
  .document('registered_users/{uid}')
  .onCreate(async (snap, context) => {
    const data = snap.data();
    if (!data || !data.email) return null;

    const email = String(data.email).trim();
    const displayName = String(data.displayName || '').trim() || email.split('@')[0] || 'User';

    console.log(`Firestore onCreate trigger for registered user: ${email}`);
    const transporter = createTransporter();
    if (!transporter) return null;

    try {
      const siteName = 'APK Converter Bot Studio';
      const html = getWelcomeEmailHtml(displayName, email, siteName);

      await transporter.sendMail({
        from: `"${siteName}" <${transporter.options.auth.user}>`,
        to: email,
        subject: `[${siteName}] আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে! স্বাগতম 🎉`,
        text: `অভিনন্দন ${displayName}! আপনার অ্যাকাউন্ট (${email}) সফলভাবে খোলা হয়েছে।`,
        html,
      });

      console.log(`✅ Welcome email delivered via Firestore trigger to ${email}`);
      return { success: true };
    } catch (err) {
      console.error(`❌ Firestore trigger email failed for ${email}:`, err);
      return null;
    }
  });
