import type { Request, Response, NextFunction } from 'express';
import { verifyFirebaseToken } from '../lib/firebase-admin.ts';
import { syncAuthenticatedUser, type AppUser } from '../db/users.ts';
import { hasPermission, type ActionKey, type ModuleKey } from '../shared/rbac.ts';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AppUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseToken(token);
    const email = decoded.email || `${decoded.uid}@users.invalid`;
    const user = await syncAuthenticatedUser({
      uid: decoded.uid,
      email,
      displayName: (decoded.name as string | undefined) || email.split('@')[0] || 'User',
      photoUrl: (decoded.picture as string | undefined) || '',
    });

    if (!user.active) {
      res.status(403).json({ error: 'Your account has been deactivated by the administrator.' });
      return;
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requirePermission(module: ModuleKey, action: ActionKey) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.user.role, module, action)) {
      res.status(403).json({ error: `Insufficient permissions for ${module}:${action}.` });
      return;
    }
    next();
  };
}
