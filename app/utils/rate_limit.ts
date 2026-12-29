const WINDOW_MS = 60_000;
const MAX_REQUESTS = 15;

const hits = new Map<string, { count: number; reset: number }>();

/**
 * Fixed-window limit per IP. Counters live in memory, so each server instance
 * counts separately; use a shared store such as Redis for a strict limit.
 */
export function isRateLimited(req: Request): boolean {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
    const now = Date.now();

    if (hits.size > 5000) {
        for (const [key, hit] of hits) if (now > hit.reset) hits.delete(key);
    }

    const hit = hits.get(ip);
    if (!hit || now > hit.reset) {
        hits.set(ip, { count: 1, reset: now + WINDOW_MS });
        return false;
    }
    hit.count++;
    return hit.count > MAX_REQUESTS;
}
