import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();

export function createAccess(config) {
  const sessions = new Map();
  const credentials = new Map(Object.entries(config?.accounts ?? {}).map(([name, account]) =>
    [name, { role: account.role, password: digest(account.password) }]));
  if (config && (!Object.values(config.accounts).some(account => account.role === 'owner') ||
      Object.values(config.accounts).some(account => !['owner', 'staff'].includes(account.role) || typeof account.password !== 'string' || account.password.length < 12))) {
    throw new Error('Configure an owner and passwords of at least 12 characters');
  }
  let failures = 0;
  let retryAt = 0;
  const lifetime = 8 * 3600 * 1000;
  function token(req) {
    return /(?:^|;\s*)jong_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  }
  function cookie(res, value, age) {
    res.setHeader('Set-Cookie', `jong_session=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${config?.origin?.startsWith('https:') ? '; Secure' : ''}`);
  }
  return {
    role(req) {
      if (!config) return 'owner';
      const session = sessions.get(token(req));
      return session?.expires > Date.now() ? session.role : null;
    },
    login(res, { username, password }) {
      const now = Date.now();
      if (retryAt <= now) { failures = 0; retryAt = now + 60_000; }
      if (failures >= 12) return [429, { error: 'ลองใหม่ในอีกหนึ่งนาที' }];
      const account = credentials.get(username);
      if (!account || typeof password !== 'string' || !timingSafeEqual(digest(password), account.password)) {
        failures++;
        return [401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }];
      }
      for (const [key, session] of sessions) if (session.expires <= now) sessions.delete(key);
      const key = randomBytes(32).toString('hex');
      sessions.set(key, { role: account.role, expires: now + lifetime });
      cookie(res, key, lifetime / 1000);
      return [200, { role: account.role }];
    },
    logout(req, res) {
      sessions.delete(token(req));
      cookie(res, '', 0);
    }
  };
}
