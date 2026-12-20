/**
 * Cloud sync (optional). The publishable key is designed to be public:
 * data is protected by row-level security (each account sees only its own rows).
 * Override at build time with VITE_SUPABASE_URL / VITE_SUPABASE_KEY.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || 'https://wggapowiwiujgbrlbqty.supabase.co';
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_m-stPIAZh2KqHLLxEeVO8g_6nirgxFd';
