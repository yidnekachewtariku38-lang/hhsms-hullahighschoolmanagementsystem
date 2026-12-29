import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const adminApp =
  getApps().length === 0
    ? initializeApp({
        projectId: firebaseConfig.projectId,
      })
    : getApps()[0];

export const adminAuth = getAuth(adminApp);

export async function verifyFirebaseToken(token: string): Promise<DecodedIdToken> {
  return adminAuth.verifyIdToken(token);
}
