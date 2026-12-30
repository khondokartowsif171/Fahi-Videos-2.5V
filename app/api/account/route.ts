import { whoIsSignedIn } from '@/lib/aura-login';
export const dynamic = 'force-dynamic';
export const GET = (req: Request) => whoIsSignedIn(req);
