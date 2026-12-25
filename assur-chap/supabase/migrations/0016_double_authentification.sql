-- ============================================================================
--  Amas Assurances — Migration 0016 : connexion en deux étapes imposée par la base
--
--  Jusqu'ici, le code de sécurité (application d'authentification) n'était
--  demandé que par les écrans. Quelqu'un qui connaît le mot de passe d'un
--  compte protégé pouvait donc interroger la base directement, sans le code.
--  Désormais, la règle est appliquée ici :
--
--    un compte qui a activé le code de sécurité n'obtient RIEN de la base
--    (ni lecture, ni écriture, ni fichier) tant que sa session n'a pas été
--    confirmée par ce code.
--
--   1) La règle : mfa_ok()
--   2) Droits de l'équipe (gérant, agent, portée) : soumis à la règle
--   3) Données et fichiers des comptes : soumis à la règle
--   4) Annuaire de l'équipe : qui a activé le code de sécurité
--   5) Journal : import de portefeuille ; rien n'est consigné avant le code
--   6) Véhicules : l'année de mise en circulation devient facultative
--   7) Privilèges
--
--  Les comptes sans code de sécurité ne sont pas concernés : rien ne change
--  pour eux. Les Edge Functions appliquent la même règle (_shared/supabase.ts).
--
--  Migration rejouable : chaque instruction peut être exécutée plusieurs fois.
--  En revanche, ne rejouez pas la migration 0013 après celle-ci : elle
--  rétablirait d'anciennes versions des fonctions ci-dessous (elle s'y refuse).
-- ============================================================================

-- ------------------------------------------------------------ 1) la règle
-- Vrai si la session en cours peut agir : soit elle a été confirmée par le
-- code de sécurité (niveau aal2 du jeton), soit le compte n'a pas activé de
-- code. Les appels du serveur (clé service_role, tâches planifiées) n'ont pas
-- de compte : ils ne sont pas concernés.
create or replace function public.mfa_ok()
returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(auth.jwt() ->> 'aal', '') = 'aal2' then true
    else not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = auth.uid() and f.status = 'verified'
    )
  end;
$$;
comment on function public.mfa_ok() is
  'Session utilisable : confirmée par le code de sécurité, ou compte sans code de sécurité.';

-- ------------------------------------------------- 2) droits de l'équipe
-- Gérant : rôle admin, compte actif, session confirmée
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'admin' and is_active)
     and public.mfa_ok();
$$;

-- Équipe de l'agence : agent ou gérant, compte actif, session confirmée
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role in ('agent', 'admin') and is_active)
     and public.mfa_ok();
$$;

-- Portée sur le portefeuille : all (tout), own (ses clients), none (aucun droit)
create or replace function public.staff_scope()
returns text
language sql stable security definer set search_path = public as $$
  select case when not public.mfa_ok() then 'none' else coalesce((
    select case
             when u.role = 'admin' then 'all'
             when u.role = 'agent' then
               case when (select s.agent_scope from public.app_settings s where s.id) = 'all' then 'all' else 'own' end
             else 'none'
           end
    from public.users u
    where u.id = auth.uid() and u.is_active
  ), 'none') end;
$$;

-- ------------------------------------- 3) données et fichiers des comptes
-- Règle restrictive : elle s'ajoute à toutes les autres règles de la table.
-- Sans session confirmée, un compte protégé ne lit et n'écrit aucune ligne,
-- y compris les siennes. Les tables publiques (formules, compagnie) ne sont
-- pas concernées.
do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'vehicles', 'quotes', 'contracts', 'payments', 'claims', 'notifications', 'referrals',
    'clients', 'client_interactions', 'client_requests', 'remittances', 'audit_log', 'app_settings',
    'email_log', 'email_outbox', 'admin_users'
  ] loop
    if to_regclass('public.' || quote_ident(t)) is not null then
      execute format('drop policy if exists mfa_required on public.%I', t);
      execute format(
        'create policy mfa_required on public.%I as restrictive for all to authenticated '
        || 'using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t);
    end if;
  end loop;
end $$;

-- Fichiers (cartes grises, pièces des sinistres, contrats)
drop policy if exists mfa_required_files on storage.objects;
create policy mfa_required_files on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('documents', 'claims', 'contracts') or (select public.mfa_ok()))
  with check (bucket_id not in ('documents', 'claims', 'contracts') or (select public.mfa_ok()));

-- Fiche du compte connecté (pour ses fichiers). Null s'il n'en a pas.
create or replace function public.my_client_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from public.clients c where c.user_id = auth.uid() and public.mfa_ok();
$$;

-- Fiche du client en ligne connecté, sans les données internes de l'agence
-- (notes, gestionnaire, origine, consigne « ne pas relancer »).
create or replace function public.my_client_file()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'civility', c.civility, 'last_name', c.last_name, 'first_name', c.first_name,
    'company_name', c.company_name, 'full_name', c.full_name,
    'phone', c.phone, 'phone2', c.phone2, 'whatsapp', c.whatsapp, 'email', c.email,
    'commune', c.commune, 'address', c.address, 'id_type', c.id_type, 'id_number', c.id_number,
    'profession', c.profession, 'rccm', c.rccm, 'ncc', c.ncc,
    'created_at', c.created_at, 'updated_at', c.updated_at)
  from public.clients c
  where c.user_id = auth.uid() and public.mfa_ok();
$$;

-- ------------------------------------------------ 4) annuaire de l'équipe
-- Le gérant voit qui a activé le code de sécurité et la dernière connexion de
-- chacun ; un agent ne voit ces informations que pour son propre compte.
drop function if exists public.staff_directory();
create function public.staff_directory()
returns table (id uuid, full_name text, role public.user_role, is_active boolean, phone text, email text,
               two_factor boolean, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.full_name, u.role, u.is_active, u.phone, u.email,
         case when public.is_admin() or u.id = auth.uid() then
           exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
         end,
         case when public.is_admin() or u.id = auth.uid() then
           (select a.last_sign_in_at from auth.users a where a.id = u.id)
         end
  from public.users u
  where u.role in ('agent', 'admin') and public.is_staff()
  order by u.role desc, u.full_name;
$$;

-- ------------------------------------------------------------- 5) journal
-- Événements sans écriture en base (connexion, export, impression, import…)
create or replace function public.log_event(p_action text, p_detail jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  u public.users%rowtype;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_detail jsonb := p_detail;
begin
  if uid is null then
    raise exception 'Non authentifié' using errcode = '42501';
  end if;
  -- Tant que le code de sécurité n'est pas saisi, rien n'est consigné au nom du compte
  if not public.mfa_ok() then
    raise exception 'Saisissez d''abord votre code de sécurité' using errcode = '42501';
  end if;
  select * into u from public.users where id = uid;
  if not found or u.role not in ('agent', 'admin') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if v_action not in ('connexion', 'deconnexion', 'export', 'impression', 'verrouillage', 'import') then
    raise exception 'Événement inconnu' using errcode = 'P0001';
  end if;
  if not u.is_active then
    -- Compte désactivé : seule la tentative de connexion laisse une trace
    if v_action <> 'connexion' then
      return;
    end if;
    v_action := 'connexion_refusee';
  end if;
  -- L'import d'un portefeuille est réservé au gérant
  if v_action = 'import' and u.role <> 'admin' then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  -- Anti-inondation : au-delà de 240 événements par heure, on n'écrit plus
  if public.hit_rate_limit('journal:' || uid::text, 240, 3600) > 0 then
    return;
  end if;
  if v_detail is not null and (jsonb_typeof(v_detail) <> 'object' or char_length(v_detail::text) > 1000) then
    v_detail := jsonb_build_object('tronque', true);
  end if;
  perform public.audit_write(v_action, null, null, v_detail);
end $$;

-- ----------------------------------------------------------- 6) véhicules
-- L'année de mise en circulation n'est pas toujours connue au guichet (ni dans
-- un portefeuille repris) et n'entre pas dans le tarif : elle devient
-- facultative. Quand elle est donnée, elle reste contrôlée (1950 à l'an prochain).
alter table public.vehicles alter column year drop not null;

-- ---------------------------------------------------------- 7) privilèges
revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated, service_role;

revoke execute on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Après cette migration :
--   · redéployer toutes les Edge Functions : elles refusent désormais, elles
--     aussi, la session non confirmée d'un compte protégé ;
--   · demander à chaque membre de l'équipe d'activer le code de sécurité
--     (application de gestion > Mon compte). L'écran Équipe indique au gérant
--     qui l'a fait ;
--   · rien à faire pour les comptes déjà connectés : une session ouverte avant
--     l'activation du code est simplement renvoyée à l'écran de connexion.
-- ----------------------------------------------------------------------------
