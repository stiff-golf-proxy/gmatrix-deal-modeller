import type { DefaultSession } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: { id: string; role: 'ADMIN' | 'MANAGEMENT' | 'SALES'; totpEnabled: boolean } & DefaultSession['user'];
  }
  interface User {
    role?: 'ADMIN' | 'MANAGEMENT' | 'SALES';
    sessionVersion?: number;
    totpEnabled?: boolean;
  }
}
