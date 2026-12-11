import { GoogleGenAI } from '@google/genai';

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
    const primaryModel = String(body.model || 'gemini-4-hydrogen');
    const history = Array.isArray(body.history) ? body.history : [];

    if (!prompt) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, message: 'Prompt প্রদান করা আবশ্যক।' }),
      };
    }

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const turn of history.slice(-20)) {
      const text = typeof turn?.text === 'string' ? turn.text.trim() : '';
      if (!text) continue;
      const role: 'user' | 'model' = turn.role === 'assistant' ? 'model' : 'user';
      if (contents.length === 0 && role === 'model') continue;
      const prev = contents[contents.length - 1];
      if (prev && prev.role === role) {
        prev.parts.push({ text });
      } else {
        contents.push({ role, parts: [{ text }] });
      }
    }
    while (contents.length > 0 && contents[contents.length - 1].role === 'user') {
      contents.pop();
    }
    contents.push({ role: 'user', parts: [{ text: prompt }] });

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const systemInstruction =
      'You are SAKIB AI PRO, a senior full-stack web & Android engineer. Answer clearly in Bengali and English as needed.';

    let resolvedModel = primaryModel;
    let response;
    try {
      response = await ai.models.generateContent({
        model: primaryModel,
        contents,
        config: { systemInstruction },
      });
    } catch (err: any) {
      if (isOverloadError(err) && primaryModel !== 'gemini-3.1-flash-lite') {
        resolvedModel = 'gemini-3.1-flash-lite';
        response = await ai.models.generateContent({
          model: resolvedModel,
          contents,
          config: { systemInstruction },
        });
      } else {
        throw err;
      }
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: true,
        reply: response.text || '',
        model: resolvedModel,
      }),
    };
  } catch (err: any) {
    return {
      statusCode: err?.status || 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: false,
        message: err?.message || 'Gemini API call failed in Netlify Function.',
      }),
    };
  }
};
