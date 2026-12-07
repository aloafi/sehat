-- Reverts 20261207103000. The classification columns are kept (they hold decisions); only the functions go.
drop function if exists public.api_propose_disclosure_class(uuid, text, text), public.api_approve_disclosure_class(uuid),
  api.propose_disclosure_class(uuid, text, text), api.approve_disclosure_class(uuid);
