# Project Architecture Rules

- Developer gate checks must run in Edge Functions against server-only secrets; frontend access screens never contain secrets or replace role/password checks.
- The developer gate uses a singleton public-readable status row and a server-only key-validated Edge Function for updates, so lock status is immediate without exposing mutation authority.