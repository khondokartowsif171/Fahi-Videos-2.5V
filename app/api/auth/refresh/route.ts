import { renewLogin } from '@/lib/aura-login';
export const dynamic = 'force-dynamic';
export const POST = (req: Request) => renewLogin(req);
