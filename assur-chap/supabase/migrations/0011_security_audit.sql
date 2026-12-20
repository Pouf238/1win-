-- ============================================================================
-- Amas Assurances — Migration 0011 : correctifs de l'audit de sécurité
-- ============================================================================
--  1) Limitation de débit partagée (IA, paiements, vérification publique)
--  2) Clés d'API des assureurs : plus lisibles depuis l'API publique
--  3) Profil : l'e-mail ne se change plus directement (squat d'adresse)
--  4) Sinistres : statut, score anti-fraude et suivi réservés à l'assureur ;
--     un sinistre ne peut viser que SON contrat ; suppression réservée à l'admin
--  5) Devis : lecture seule pour le client (créés par le serveur au paiement)
--  6) Stockage : PDF de contrats en lecture seule, preuves non effaçables,
--     tailles et formats limités
--  7) Fonctions internes retirées de l'API publique
--  8) Vérification publique : code plus long, tentatives limitées par contrat
--  9) Un seul contrat par devis payé (notification de paiement rejouée)
-- 10) Garde-fous de taille et de plausibilité sur les champs saisis
-- ============================================================================

-- ------------------------------------------------------------------ 1) débit
-- Une ligne par clé (ex. « ocr:<uid> », « verify:<n° de contrat> »).
create table if not exists public.rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  hits         int not null default 0
);
alter table public.rate_limits enable row level security;
-- Aucune policy : la table n'est accessible qu'aux fonctions SECURITY DEFINER
-- et au service_role des Edge Functions.
revoke all on public.rate_limits from anon, authenticated;

-- Compte un appel. Renvoie 0 s'il est autorisé, sinon les secondes à attendre.
create or replace function public.hit_rate_limit(p_key text, p_max int, p_window int)
returns int language plpgsql security definer set search_path = public as $$
declare r public.rate_limits%rowtype; t timestamptz := clock_timestamp();
begin
  insert into public.rate_limits as rl (key, window_start, hits)
  values (p_key, t, 1)
  on conflict (key) do update set
    hits = case when rl.window_start + make_interval(secs => p_window) <= t then 1 else rl.hits + 1 end,
    window_start = case when rl.window_start + make_interval(secs => p_window) <= t then t else rl.window_start end
  returning * into r;
  -- Ménage occasionnel des fenêtres expirées
  if random() < 0.01 then
    delete from public.rate_limits where window_start < t - interval '1 day';
  end if;
  if r.hits > p_max then
    return greatest(1, ceil(extract(epoch from (r.window_start + make_interval(secs => p_window) - t)))::int);
  end if;
  return 0;
end $$;
revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;

-- ------------------------------------------------- 2) clés d'API des assureurs
-- api_config (clés, en-têtes) et api_endpoint étaient lisibles par tout le
-- monde, y compris sans compte. Seules les colonnes publiques restent lisibles.
revoke select on public.insurance_companies from anon, authenticated;
grant select (id, name, slug, logo_url, brand_color, rating, claim_days, description, is_active, created_at)
  on public.insurance_companies to anon, authenticated;

-- --------------------------------------------------------------- 3) e-mail
-- public.users.email est UNIQUE : un client pouvait y écrire l'adresse d'une
-- autre personne et l'empêcher de s'inscrire. L'e-mail se change désormais via
-- Supabase Auth (lien de confirmation) puis est recopié ici par trigger.
create or replace function public.protect_user_privileged_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.referral_code is distinct from old.referral_code
     or new.referred_by is distinct from old.referred_by
     or new.email is distinct from old.email then
    raise exception 'Modification non autorisée d''un champ protégé du profil'
      using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.sync_user_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then
    update public.users set email = new.email where id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.sync_user_email();

-- -------------------------------------------------------------- 4) sinistres
-- Avant : un client pouvait passer son propre sinistre en « approved » ou
-- « paid », effacer son score anti-fraude, viser le contrat d'un autre client
-- ou supprimer un dossier.
create or replace function public.protect_claim_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Serveur (service_role, triggers) et administrateurs : pas de restriction
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'received';
    new.ai_fraud_score := null;
    new.updates := '[]'::jsonb;
    return new;
  end if;
  if new.user_id is distinct from old.user_id
     or new.contract_id is distinct from old.contract_id
     or new.status is distinct from old.status
     or new.ai_fraud_score is distinct from old.ai_fraud_score
     or new.updates is distinct from old.updates then
    raise exception 'Seul l''assureur peut modifier le statut ou le suivi d''un sinistre'
      using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists claims_protect on public.claims;
create trigger claims_protect before insert or update on public.claims
  for each row execute function public.protect_claim_columns();

drop policy if exists claims_owner on public.claims;
drop policy if exists claims_select on public.claims;
create policy claims_select on public.claims for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists claims_insert on public.claims;
create policy claims_insert on public.claims for insert
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.contracts c where c.id = contract_id and c.user_id = auth.uid())
    and (vehicle_id is null or exists (select 1 from public.vehicles v where v.id = vehicle_id and v.user_id = auth.uid()))
  );
drop policy if exists claims_update on public.claims;
create policy claims_update on public.claims for update
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
drop policy if exists claims_delete_admin on public.claims;
create policy claims_delete_admin on public.claims for delete
  using (public.is_admin());

-- ------------------------------------------------------------------ 5) devis
-- Les devis sont créés par l'Edge Function cinetpay-initiate (service_role).
drop policy if exists quotes_owner on public.quotes;
drop policy if exists quotes_select on public.quotes;
create policy quotes_select on public.quotes for select
  using (user_id = auth.uid() or public.is_admin());

-- -------------------------------------------------------------- 6) stockage
drop policy if exists "own_files_rw" on storage.objects;
drop policy if exists "own_files_read" on storage.objects;
create policy "own_files_read" on storage.objects for select to authenticated
  using (bucket_id in ('documents', 'claims', 'contracts') and (storage.foldername(name))[1] = auth.uid()::text);
-- Contrats : écrits uniquement par generate-contract-pdf (service_role)
drop policy if exists "own_files_insert" on storage.objects;
create policy "own_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('documents', 'claims') and (storage.foldername(name))[1] = auth.uid()::text);
-- Preuves de sinistre : ni remplacées ni effacées après l'envoi
drop policy if exists "own_files_update" on storage.objects;
create policy "own_files_update" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own_files_delete" on storage.objects;
create policy "own_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

do $$
begin
  update storage.buckets set file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']
    where id = 'documents';
  update storage.buckets set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif',
                               'video/mp4','video/quicktime','video/webm','video/3gpp']
    where id = 'claims';
  update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['application/pdf']
    where id = 'contracts';
exception when undefined_column then
  raise notice 'storage.buckets sans file_size_limit/allowed_mime_types : limites à régler dans le tableau de bord';
end $$;

-- ------------------------------------------------------- 7) fonctions internes
-- Supabase donne EXECUTE à anon/authenticated sur les fonctions de public :
-- n'importe qui pouvait lancer expire_contracts() ou notify_expiring().
revoke execute on function public.expire_contracts() from public, anon, authenticated;
revoke execute on function public.notify_expiring() from public, anon, authenticated;
revoke execute on function public.gen_referral_code(text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_user_privileged_columns() from public, anon, authenticated;
revoke execute on function public.protect_claim_columns() from public, anon, authenticated;
revoke execute on function public.notify_claim_change() from public, anon, authenticated;
revoke execute on function public.sync_user_email() from public, anon, authenticated;
-- Statistiques : réservées aux comptes connectés (elles vérifient ensuite le rôle)
revoke execute on function public.admin_dashboard_stats() from public, anon;
revoke execute on function public.agent_stats() from public, anon;

-- ------------------------------------------------- 8) vérification publique
-- Nouveaux contrats : code de 12 caractères (48 bits) au lieu de 8 (32 bits).
-- Les codes déjà imprimés restent valables.
alter table public.contracts
  alter column verify_token set default upper(encode(gen_random_bytes(6), 'hex'));

-- 50 codes faux par heure et par numéro de contrat, puis refus temporaire :
-- deviner un code devient impossible en pratique.
create or replace function public.verify_contract(p_number text, p_token text)
returns table (
  valid boolean, contract_number text, insurer text, coverage_name text,
  insured_name text, vehicle text, plate text, start_date date, end_date date, status contract_status
)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare
  k text := 'verify:' || upper(coalesce(p_number, ''));
  rl public.rate_limits%rowtype;
begin
  if p_number is null or p_token is null or length(p_number) > 40 or length(p_token) > 40 then
    return;
  end if;
  select * into rl from public.rate_limits r where r.key = k;
  if found and rl.hits >= 50 and rl.window_start > clock_timestamp() - interval '1 hour' then
    raise exception 'Trop de tentatives pour ce contrat. Réessayez dans une heure.' using errcode = 'P0001';
  end if;

  return query
  select
    (c.status = 'active' and c.end_date >= current_date),
    c.contract_number, ic.name, c.coverage_name,
    u.full_name,
    (v.brand || ' ' || v.model || ' (' || v.year || ')'),
    v.plate, c.start_date, c.end_date, c.status
  from public.contracts c
  join public.insurance_companies ic on ic.id = c.company_id
  join public.users u on u.id = c.user_id
  join public.vehicles v on v.id = c.vehicle_id
  where c.contract_number = p_number
    and upper(c.verify_token) = upper(p_token);

  -- Mauvais code pour un contrat qui existe : tentative comptée
  if not found and exists (select 1 from public.contracts c where c.contract_number = p_number) then
    perform public.hit_rate_limit(k, 50, 3600);
  end if;
end $$;

revoke execute on function public.verify_contract(text, text) from public;
grant execute on function public.verify_contract(text, text) to anon, authenticated;

-- ---------------------------------------------------- 9) un contrat par devis
-- cinetpay-initiate crée un devis par paiement : si la notification de
-- paiement arrive deux fois en même temps, la base refuse le 2e contrat.
create unique index if not exists uq_contracts_quote on public.contracts (quote_id) where quote_id is not null;

-- ------------------------------------------------- 10) tailles et plausibilité
-- NOT VALID : appliqué aux nouvelles écritures sans bloquer sur l'existant.
do $$
begin
  begin
    alter table public.vehicles add constraint vehicles_value_range
      check (value between 100000 and 5000000000) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.vehicles add constraint vehicles_text_len
      check (char_length(brand) <= 60 and char_length(model) <= 80 and char_length(plate) <= 20
             and char_length(coalesce(vin, '')) <= 40) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.claims add constraint claims_text_len
      check (char_length(type) <= 60 and char_length(coalesce(description, '')) <= 5000
             and char_length(coalesce(location, '')) <= 300) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.claims add constraint claims_media_list
      check (jsonb_typeof(media_urls) = 'array' and jsonb_array_length(media_urls) <= 20) not valid;
  exception when duplicate_object then null; end;
  begin
    alter table public.users add constraint users_text_len
      check (char_length(coalesce(full_name, '')) <= 120 and char_length(coalesce(phone, '')) <= 30
             and char_length(coalesce(avatar_url, '')) <= 500 and char_length(locale) <= 10) not valid;
  exception when duplicate_object then null; end;
end $$;
