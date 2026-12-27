# Overwatch read-only connection

Mirrors Roll Call: OAuth 2.1 authorization code + S256 PKCE, fixed ChatGPT client and callback, one-hour access token and rotating 30-day refresh grant. Owner account only. No new secret or service-role credentials. Data is filtered to job, rental, swap and dumpster information; no writes or private contacts. Install in the approved SSWS ChatGPT workspace with the canonical production URL plus /mcp, and OAuth discovery. Request overwatch.read offline_access. Owner authorizes once; renew if grant expires. Revoke at /integrations/chatgpt. Connector reads cannot prove whether a browser button renders; verify UI on a non-production test fixture or authorized browser session.

Release: apply the matching Supabase migration before enabling the OAuth endpoint; verify unauthorized MCP returns 401 and metadata matches the canonical domain. Verify RLS/grants and check that read rejects invalid tokens. Never use live rental mutations for validation.
