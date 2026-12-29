import { eq } from 'drizzle-orm';
import { getDb } from './index.ts';
import { users } from './schema.ts';
import { PRINCIPAL_ADMIN_EMAIL, type UserRole } from '../shared/constants.ts';

export interface AuthIdentity {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
}

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: UserRole;
  active: boolean;
  preferredLang: string;
}

export async function syncAuthenticatedUser(identity: AuthIdentity): Promise<AppUser> {
  const db = getDb();
  const normalizedEmail = identity.email.trim().toLowerCase();
  const isPrincipal = normalizedEmail === PRINCIPAL_ADMIN_EMAIL.toLowerCase();

  const existing = await db.select().from(users).where(eq(users.uid, identity.uid)).limit(1);

  if (existing.length > 0) {
    const current = existing[0];
    const nextRole = isPrincipal ? 'PRINCIPAL_ADMIN' : (current.role as UserRole);
    const [updated] = await db
      .update(users)
      .set({
        email: normalizedEmail,
        displayName: identity.displayName || current.displayName,
        photoUrl: identity.photoUrl || current.photoUrl,
        role: nextRole,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      displayName: updated.displayName,
      photoUrl: updated.photoUrl,
      role: updated.role as UserRole,
      active: updated.active,
      preferredLang: updated.preferredLang,
    };
  }

  // Check if email already exists (e.g., pre-provisioned by principal admin)
  const byEmail = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
  if (byEmail.length > 0) {
    const current = byEmail[0];
    const [updated] = await db
      .update(users)
      .set({
        uid: identity.uid,
        displayName: identity.displayName || current.displayName,
        photoUrl: identity.photoUrl || current.photoUrl,
        role: isPrincipal ? 'PRINCIPAL_ADMIN' : (current.role as UserRole),
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      displayName: updated.displayName,
      photoUrl: updated.photoUrl,
      role: updated.role as UserRole,
      active: updated.active,
      preferredLang: updated.preferredLang,
    };
  }

  // First user ever or principal email gets PRINCIPAL_ADMIN; others start as TEACHER
  const allUsers = await db.select({ id: users.id }).from(users).limit(1);
  const defaultRole: UserRole = isPrincipal || allUsers.length === 0 ? 'PRINCIPAL_ADMIN' : 'TEACHER';

  const [created] = await db
    .insert(users)
    .values({
      uid: identity.uid,
      email: normalizedEmail,
      displayName: identity.displayName || normalizedEmail.split('@')[0] || 'Staff Member',
      photoUrl: identity.photoUrl || '',
      role: defaultRole,
      active: true,
      preferredLang: 'en',
      lastLoginAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.email,
      set: {
        uid: identity.uid,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      },
    })
    .returning();

  return {
    id: created.id,
    uid: created.uid,
    email: created.email,
    displayName: created.displayName,
    photoUrl: created.photoUrl,
    role: created.role as UserRole,
    active: created.active,
    preferredLang: created.preferredLang,
  };
}
