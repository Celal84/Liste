import type { Role } from './schemas';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
}
