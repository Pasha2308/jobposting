import type { APIRoute } from 'astro';
import { assertSameOrigin, jsonResponse } from '../../../lib/http';

export const POST: APIRoute = ({ request, locals }) => {
  assertSameOrigin(request, locals.env);
  return jsonResponse({ error: 'Public opportunity submissions are currently unavailable.' }, 404);
};

export const GET: APIRoute = () => jsonResponse({ error: 'Not found' }, 404);
