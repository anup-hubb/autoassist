import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

const cookieName = 'autoassist_session';
const cookieOptions = () => ({
  httpOnly: true,
  path: '/api',
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
});

export function issueSession(req, res, user) {
  const token = jwt.sign(
    { userId: user.id, passwordVersion: user.password_version ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE || '7d', jwtid: randomUUID() }
  );
  if (req.get('X-AutoAssist-Client') !== 'web') return { token };
  res.cookie(cookieName, token, { ...cookieOptions(), expires: new Date(jwt.decode(token).exp * 1000) });
  return {};
}

export function readSession(req) {
  if (req.headers.authorization) return /^Bearer (\S+)$/i.exec(req.headers.authorization)?.[1];
  // Cookie requests require a custom header. Cross-origin callers must pass CORS preflight.
  if (req.get('X-AutoAssist-Client') !== 'web') return undefined;
  return req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
}

export function clearSession(req, res) {
  if (!req.headers.authorization) res.clearCookie(cookieName, cookieOptions());
}
