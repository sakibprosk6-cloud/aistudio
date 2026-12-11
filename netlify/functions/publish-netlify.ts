import crypto from 'crypto';

export const handler = async (event: any) => {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Method Not Allowed' }),
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const netlifyToken = String(body.netlifyToken || process.env.NETLIFY_AUTH_TOKEN || '').trim();
    const projectName = String(body.projectName || 'sakib-ai-site')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .slice(0, 48);
    const files: Array<{ path: string; content: string }> = Array.isArray(body.files) ? body.files : [];

    if (!netlifyToken) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: false,
          message: 'Netlify Personal Access Token (NETLIFY_AUTH_TOKEN) প্রয়োজন।',
        }),
      };
    }

    if (files.length === 0) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, message: 'Publish করার জন্য অন্তত একটি ফাইল প্রয়োজন।' }),
      };
    }

    const siteRes = await fetch('https://api.netlify.com/api/v1/sites', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${netlifyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: `${projectName}-${Date.now().toString(36)}` }),
    });
    const siteData: any = await siteRes.json();
    if (!siteRes.ok) {
      return {
        statusCode: siteRes.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: false,
          message: siteData?.message || 'Netlify সাইট তৈরি ব্যর্থ হয়েছে।',
        }),
      };
    }

    const digestMap: Record<string, string> = {};
    const fileBufMap = new Map<string, Buffer>();
    for (const file of files) {
      const cleanPath = `/${String(file.path || '').replace(/^\/+/, '')}`;
      const buf = Buffer.from(String(file.content || ''), 'utf8');
      const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
      digestMap[cleanPath] = sha1;
      fileBufMap.set(cleanPath, buf);
    }

    const deployRes = await fetch(`https://api.netlify.com/api/v1/sites/${siteData.id}/deploys`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${netlifyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: digestMap }),
    });
    const deployData: any = await deployRes.json();
    if (!deployRes.ok) {
      return {
        statusCode: deployRes.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, message: deployData?.message || 'Netlify deploy ব্যর্থ।' }),
      };
    }

    const requiredHashes = new Set<string>(Array.isArray(deployData.required) ? deployData.required : []);
    for (const [cleanPath, sha1] of Object.entries(digestMap)) {
      if (requiredHashes.size === 0 || requiredHashes.has(sha1)) {
        const buf = fileBufMap.get(cleanPath);
        if (buf) {
          await fetch(`https://api.netlify.com/api/v1/deploys/${deployData.id}/files${cleanPath}`, {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${netlifyToken}`,
              'Content-Type': 'application/octet-stream',
            },
            body: new Uint8Array(buf),
          });
        }
      }
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: true,
        siteId: siteData.id,
        deployId: deployData.id,
        liveUrl: siteData.ssl_url || siteData.url || deployData.ssl_url || deployData.url,
      }),
    };
  } catch (err: any) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: err?.message || 'Netlify publish error' }),
    };
  }
};
