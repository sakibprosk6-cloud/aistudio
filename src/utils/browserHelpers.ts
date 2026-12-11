/**
 * Safe browser helpers for desktop, mobile browsers, iframes, and Android WebViews.
 */

export async function copyToClipboardSafe(text: string): Promise<boolean> {
  if (!text) return false;
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below (common in iframes / WebViews)
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(copied);
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  // Delayed cleanup so mobile WebViews and Safari complete the download cleanly
  setTimeout(() => {
    try {
      document.body.removeChild(link);
    } catch {}
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {}
  }, 15000);
}

export async function downloadViaBlobSafe(
  url: string,
  fallbackFileName: string,
  init?: RequestInit
): Promise<void> {
  const res = await fetch(url, {
    method: init?.method || 'GET',
    cache: 'no-store',
    ...init,
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const errJson = await res.json().catch(() => null);
      throw new Error(errJson?.message || `ডাউনলোড ব্যর্থ হয়েছে (HTTP ${res.status})`);
    }
    const errText = await res.text().catch(() => '');
    throw new Error(
      errText && errText.length < 250
        ? errText
        : `ডাউনলোড ব্যর্থ হয়েছে (HTTP ${res.status})`
    );
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new Error('ফাইলটি খালি পাওয়া গেছে।');
  }

  let finalName = fallbackFileName;
  const cd = res.headers.get('content-disposition') || '';
  const utf8Match = /filename\*=UTF-8''([^;\s]+)/i.exec(cd);
  const asciiMatch = /filename="?([^";\n]+)"?/i.exec(cd);
  if (utf8Match?.[1]) {
    try {
      finalName = decodeURIComponent(utf8Match[1]);
    } catch {}
  } else if (asciiMatch?.[1]) {
    finalName = asciiMatch[1].trim();
  }

  triggerBlobDownload(blob, finalName);
}
