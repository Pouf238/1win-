-- ============================================================================
-- Amas Assurances — Migration 0010 : verso de la carte grise
-- ============================================================================
-- Les informations d'une carte grise sont réparties sur ses deux faces.
-- registration_doc_url garde la photo du recto ; cette colonne garde celle du
-- verso (chemin dans le stockage privé « documents/<id utilisateur>/… »).
-- ============================================================================

alter table public.vehicles
  add column if not exists registration_doc_back_url text;

comment on column public.vehicles.registration_doc_url is 'Photo du recto de la carte grise (Storage, bucket documents)';
comment on column public.vehicles.registration_doc_back_url is 'Photo du verso de la carte grise (Storage, bucket documents)';
