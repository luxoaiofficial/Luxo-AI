/**
 * E-posta kod doğrulama rotaları (Worker).
 *
 *  POST /api/auth/send-code   { email }        → 6 haneli kod üretir ve e-postayla yollar
 *  POST /api/auth/verify-code { email, code }  → kodu doğrular
 *
 * Kod saklama: wrangler'da tanımlı KV binding'i varsa orada (kalıcı, TTL'li),
 * yoksa Worker belleğinde (yalnızca geliştirme/önizleme için) tutulur.
 *
 * E-posta gönderimi:
 *  1) RESEND_API_KEY varsa Resend,
 *  2) yoksa GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN (Gmail API),
 *  3) ikisi de yoksa 503 EMAIL_NOT_CONFIGURED döner.
 */

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

type Env = Record<string, unknown>;

interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

const CODE_TTL_SEC = 600;
const RESEND_COOLDOWN_SEC = 60;
const MAX_ATTEMPTS = 5;

const memStore = new Map<string, { value: string; exp: number }>();

const memKv: KvLike = {
  async get(key) {
    const item = memStore.get(key);
    if (!item) return null;
    if (item.exp && item.exp < Date.now()) {
      memStore.delete(key);
      return null;
    }
    return item.value;
  },
  async put(key, value, opts) {
    memStore.set(key, {
      value,
      exp: opts?.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : 0,
    });
  },
  async delete(key) {
    memStore.delete(key);
  },
};

function getKv(env: Env): KvLike {
  const kv = env.KV as KvLike | undefined;
  return kv && typeof kv.get === 'function' ? kv : memKv;
}

function envStr(env: Env, name: string): string {
  const fromEnv = env[name];
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
  const fromProc = typeof process !== 'undefined' ? process.env?.[name] : '';
  return String(fromProc || '').trim();
}

function isEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  return toHex(await crypto.subtle.digest('SHA-256', data));
}

function randomCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1_000_000).padStart(6, '0');
}

function unicodeBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function toBase64Url(str: string): string {
  return unicodeBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sendViaResend(env: Env, to: string, subject: string, text: string): Promise<void> {
  const from = envStr(env, 'EMAIL_FROM') || 'Theo AI <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${envStr(env, 'RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Resend ${res.status}: ${detail.slice(0, 200)}`);
  }
}

async function sendViaGmail(
  env: Env,
  to: string,
  subject: string,
  text: string,
  accessTokenOverride?: string,
): Promise<void> {
  let accessToken = accessTokenOverride || '';
  if (!accessToken) {
    const clientId = envStr(env, 'GMAIL_CLIENT_ID');
    const clientSecret = envStr(env, 'GMAIL_CLIENT_SECRET');
    const refreshToken = envStr(env, 'GMAIL_REFRESH_TOKEN');

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    });
    const tokenData = (await tokenRes.json().catch(() => null)) as
      | { access_token?: string; error?: string; error_description?: string }
      | null;
    if (!tokenRes.ok || !tokenData?.access_token) {
      throw new Error(
        `Gmail token alınamadı: ${tokenData?.error_description || tokenData?.error || tokenRes.status}`,
      );
    }
    accessToken = tokenData.access_token;
  }

  const sender = accessTokenOverride ? '' : envStr(env, 'GMAIL_SENDER_EMAIL');
  const lines = [
    sender ? `From: ${sender}` : '',
    `To: ${to}`,
    `Subject: =?UTF-8?B?${unicodeBase64(subject)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    unicodeBase64(text).replace(/(.{76})/g, '$1\r\n'),
  ].filter((l, i) => l !== '' || i >= 6);

  const raw = toBase64Url(lines.join('\r\n'));
  const sendRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    },
  );
  if (!sendRes.ok) {
    const detail = await sendRes.text().catch(() => '');
    throw new Error(`Gmail ${sendRes.status}: ${detail.slice(0, 200)}`);
  }
}

function deliveryChannel(env: Env): 'resend' | 'gmail' | null {
  if (envStr(env, 'RESEND_API_KEY')) return 'resend';
  if (
    envStr(env, 'GMAIL_CLIENT_ID') &&
    envStr(env, 'GMAIL_CLIENT_SECRET') &&
    envStr(env, 'GMAIL_REFRESH_TOKEN')
  ) {
    return 'gmail';
  }
  return null;
}

function bearerToken(request: Request): string {
  const auth = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? m[1].trim() : '';
}

async function sendCodeEmail(
  env: Env,
  to: string,
  code: string,
  gmailToken?: string,
): Promise<'resend' | 'gmail'> {
  if (!gmailToken && !deliveryChannel(env)) {
    throw Object.assign(new Error('E-posta gönderimi yapılandırılmamış.'), {
      code: 'EMAIL_NOT_CONFIGURED',
    });
  }
  const subject = 'Theo AI doğrulama kodunuz';
  const text = [
    'Merhaba,',
    '',
    `Theo AI e-posta doğrulama kodunuz: ${code}`,
    '',
    'Kod 10 dakika geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.',
    '',
    'Theo AI',
  ].join('\r\n');
  if (gmailToken) {
    // Kullanıcının kendi Google/Gmail erişim belirteciyle gönderilir
    await sendViaGmail(env, to, subject, text, gmailToken);
    return 'gmail';
  }
  if (deliveryChannel(env) === 'resend') await sendViaResend(env, to, subject, text);
  else await sendViaGmail(env, to, subject, text);
  return deliveryChannel(env) as 'resend' | 'gmail';
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function handleEmailCodeRoutes(
  request: Request,
  path: string,
  env: Env,
): Promise<Response | null> {
  if (request.method !== 'POST') return null;
  if (path !== '/api/auth/send-code' && path !== '/api/auth/verify-code') return null;

  const kv = getKv(env);
  const body = await readJsonBody(request);
  const email = String(body.email || '').trim().toLowerCase();
  if (!isEmail(email)) {
    return json({ ok: false, code: 'INVALID_EMAIL', error: 'Geçerli bir e-posta adresi girin.' }, 400);
  }

  const pepper = envStr(env, 'CODE_PEPPER') || 'theo-ai-email-code';
  const codeKey = `code:${email}`;
  const cooldownKey = `cooldown:${email}`;

  if (path === '/api/auth/send-code') {
    const cooldown = await kv.get(cooldownKey);
    if (cooldown) {
      return json(
        {
          ok: false,
          code: 'TOO_SOON',
          error: 'Yeni kod istemeden önce lütfen biraz bekleyin.',
        },
        429,
      );
    }

    const code = randomCode();
    const hash = await sha256(`${pepper}:${email}:${code}`);
    await kv.put(codeKey, JSON.stringify({ hash, tries: 0 }), { expirationTtl: CODE_TTL_SEC });

    try {
      const delivery = await sendCodeEmail(env, email, code, bearerToken(request) || undefined);
      await kv.put(cooldownKey, '1', { expirationTtl: RESEND_COOLDOWN_SEC });
      return json({
        ok: true,
        delivery,
        expiresInSec: CODE_TTL_SEC,
        resendAfterSec: RESEND_COOLDOWN_SEC,
      });
    } catch (err) {
      await kv.delete(codeKey);
      const e = err as Error & { code?: string };
      if (e.code === 'EMAIL_NOT_CONFIGURED') {
        return json(
          {
            ok: false,
            code: 'EMAIL_NOT_CONFIGURED',
            error:
              'E-posta gönderimi henüz yapılandırılmamış. Bunun yerine Firebase doğrulama bağlantısını kullanabilirsiniz.',
          },
          503,
        );
      }
      return json(
        { ok: false, code: 'SEND_FAILED', error: 'Kod e-postası gönderilemedi. Lütfen sonra tekrar deneyin.' },
        502,
      );
    }
  }

  // /api/auth/verify-code
  const input = String(body.code || '').replace(/\D/g, '');
  if (input.length !== 6) {
    return json({ ok: false, code: 'INVALID_CODE', error: 'Kod 6 haneli olmalı.' }, 400);
  }

  const raw = await kv.get(codeKey);
  if (!raw) {
    return json(
      { ok: false, code: 'CODE_EXPIRED', error: 'Kodun süresi dolmuş. Lütfen yeni kod isteyin.' },
      400,
    );
  }

  let stored: { hash: string; tries: number };
  try {
    stored = JSON.parse(raw) as { hash: string; tries: number };
  } catch {
    await kv.delete(codeKey);
    return json({ ok: false, code: 'CODE_EXPIRED', error: 'Kod geçersiz.' }, 400);
  }

  if (stored.tries >= MAX_ATTEMPTS) {
    await kv.delete(codeKey);
    return json(
      { ok: false, code: 'TOO_MANY_ATTEMPTS', error: 'Çok fazla yanlış deneme. Yeni kod isteyin.' },
      429,
    );
  }

  const candidate = await sha256(`${pepper}:${email}:${input}`);
  if (candidate !== stored.hash) {
    await kv.put(
      codeKey,
      JSON.stringify({ hash: stored.hash, tries: stored.tries + 1 }),
      { expirationTtl: CODE_TTL_SEC },
    );
    return json(
      {
        ok: false,
        code: 'WRONG_CODE',
        error: 'Kod hatalı. Kalan deneme: ' + Math.max(0, MAX_ATTEMPTS - stored.tries - 1),
      },
      400,
    );
  }

  await kv.delete(codeKey);
  await kv.put(`verified:${email}`, String(Date.now()), { expirationTtl: 60 * 60 * 24 * 30 });
  return json({ ok: true, verified: true });
}

export async function getEmailVerificationStatus(
  request: Request,
  path: string,
  env: Env,
): Promise<Response | null> {
  if (path !== '/api/auth/verification-status' || request.method !== 'GET') return null;
  const email = (new URL(request.url).searchParams.get('email') || '').trim().toLowerCase();
  if (!isEmail(email)) return json({ ok: false, verified: false }, 400);
  const kv = getKv(env);
  const verified = Boolean(await kv.get(`verified:${email}`));
  return json({ ok: true, verified });
}
