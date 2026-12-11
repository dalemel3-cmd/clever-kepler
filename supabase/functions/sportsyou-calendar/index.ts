// Read-only proxy for the school's SportsYou calendar feed (.ics). It holds the feed link
// (which contains an access code) outside the browser and the repo, and hands the raw
// calendar text to approved coaches only. Parsing happens in the app
// (src/features/calendar/icsParse.js) so there is exactly one parser.
//
// Deploy:   supabase functions deploy sportsyou-calendar
// Secret:   supabase secrets set SPORTSYOU_ICS_URL='<the SportsYou calendar link>'   (never committed)
// Errors never include the link.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const MAX_BYTES = 2 * 1024 * 1024;
const CACHE_MS = 10 * 60 * 1000;
let cache: { at: number; ics: string } | null = null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };
  const fail = (status: number, code: string, message: string) =>
    new Response(JSON.stringify({ ok: false, error: { code, message } }), { status, headers: jsonHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return fail(401, 'unauthorized', 'Missing Authorization header.');

    // Same caller check as plyomat-sync: the caller's own JWT, approved coaches only.
    let publishable = '';
    try { publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { /* not set */ }
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      publishable || (Deno.env.get('SUPABASE_ANON_KEY') ?? ''),
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: isApproved, error: rpcError } = await supabaseClient.rpc('is_approved_coach');
    if (rpcError || !isApproved) return fail(403, 'forbidden', 'Only approved coaches can read the SportsYou calendar.');

    const url = Deno.env.get('SPORTSYOU_ICS_URL');
    if (!url) return fail(200, 'not_configured', 'SPORTSYOU_ICS_URL is not set for this project.');

    if (cache && Date.now() - cache.at < CACHE_MS) {
      return new Response(JSON.stringify({ ok: true, ics: cache.ics, cached: true }), { status: 200, headers: jsonHeaders });
    }
    const res = await fetch(url, { headers: { Accept: 'text/calendar, text/plain, */*' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return fail(502, 'upstream_error', `SportsYou answered ${res.status}.`);
    const ics = await res.text();
    if (ics.length > MAX_BYTES) return fail(502, 'too_large', 'The calendar feed is larger than expected.');
    if (!/BEGIN:VCALENDAR/i.test(ics)) return fail(502, 'not_ics', 'The link did not return a calendar (.ics) feed.');
    cache = { at: Date.now(), ics };
    return new Response(JSON.stringify({ ok: true, ics }), { status: 200, headers: jsonHeaders });
  } catch (e) {
    return fail(500, 'internal_error', e instanceof Error && e.name === 'TimeoutError' ? 'SportsYou took too long to answer.' : 'Could not read the SportsYou calendar.');
  }
});
