import { GoogleGenAI, Type } from '@google/genai';

function isOverloadError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded')
  );
}

export const handler = async (event: any) => {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Method Not Allowed' }),
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: false,
        message: 'GEMINI_API_KEY Netlify Environment Variables-এ সেট করা নেই।',
      }),
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const prompt = String(body.prompt || '').trim();
    const siteName = String(body.siteName || 'SAKIB AI Website').trim();
    const primaryModel = String(body.model || 'gemini-4-hydrogen');

    if (!prompt) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, message: 'Website prompt প্রদান করা আবশ্যক।' }),
      };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const config = {
      systemInstruction:
        'Generate complete HTML, CSS, and JavaScript files in JSON format with relative paths (index.html, styles.css, script.js). Ensure mobile responsiveness and interactive working buttons.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          files: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                path: { type: Type.STRING },
                content: { type: Type.STRING },
              },
              required: ['path', 'content'],
            },
          },
        },
        required: ['summary', 'files'],
      },
    };
    const contents = `Build a complete, responsive, production-ready website named "${siteName}". User request: ${prompt}`;

    let response;
    try {
      response = await ai.models.generateContent({ model: primaryModel, contents, config });
    } catch (err: any) {
      if (isOverloadError(err) && primaryModel !== 'gemini-3.1-flash-lite') {
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents,
          config,
        });
      } else {
        throw err;
      }
    }

    const parsed = JSON.parse(response.text || '{}');
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: true,
        summary: parsed.summary || 'Website generated',
        files: Array.isArray(parsed.files) ? parsed.files : [],
      }),
    };
  } catch (err: any) {
    return {
      statusCode: err?.status || 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: false,
        message: err?.message || 'Website generation failed.',
      }),
    };
  }
};
