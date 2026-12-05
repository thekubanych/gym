import { type Role } from '@club/shared';

/** The signed-in user, loaded from the database on every request. */
export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  role: Role;
  tracksDaily: boolean;
  teamId: string | null;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
}
