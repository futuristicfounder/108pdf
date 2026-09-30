import type { APIRoute } from 'astro';
import { searchIndexResponse } from '../lib/search-index';

export const GET: APIRoute = () => searchIndexResponse('en');
