-- ============================================================================
-- Amas Assurances — Migration 0013 : gestion de l'agence
-- ============================================================================
--  Amas Assurances distribue les contrats d'une compagnie partenaire : en plus de la souscription en
--  ligne, l'équipe (gérant, agents) tient un portefeuille de clients, vend au
--  guichet, relance les échéances, encaisse les primes et les reverse à la
--  compagnie. Rôles : admin = Gérant, agent = Agent, client = client en ligne.
--
--   1) Comptes : désactivation (is_active), is_admin() et is_staff()
--   2) Paramètres de l'agence (app_settings, une seule ligne)
--   3) Journal d'audit (audit_log) : écrit par le serveur, jamais modifiable
--   4) Clients (clients) : fiche du portefeuille, liée ou non à un compte en ligne
--   5) Reversements à la compagnie (remittances)
--   6) Véhicules, contrats, paiements et sinistres rattachés à une fiche client
--   7) Colonnes de gestion (canal, vendeur, renouvellement, perte, annulation,
--      numéros de police et d'attestation, référence de paiement…)
--   8) Dates inclusives (« du 05/01 au 04/02 ») et vérification publique
--   9) Relances et notes (client_interactions)
--  10) Droits de l'équipe (RLS) et fichiers
--  11) Opérations métier (RPC)
--  12) Journalisation automatique
--  13) Statistiques et notifications
--  14) Privilèges
--  15) Moyens de paiement du guichet (espèces, chèque, virement)
--
--  Les ventes au guichet passent par l'Edge Function guichet-vente : le prix
--  est relu dans la grille officielle, jamais transmis par le navigateur. Un
--  agent n'a donc aucun droit d'écriture directe sur contracts et payments.
--
--  Migration rejouable : chaque instruction peut être exécutée plusieurs fois,
--  tant que la migration 0016 n'est pas appliquée.
-- ============================================================================

-- Garde-fou : la migration 0016 renforce plusieurs fonctions définies ici
-- (droits de l'équipe, journal). Rejouer ce fichier après elle rétablirait
-- leurs anciennes versions : on refuse plutôt que d'affaiblir la base.
do $$
begin
  if to_regprocedure('public.mfa_ok()') is not null then
    raise exception 'Migration 0013 déjà dépassée : la base est en version 0016 ou plus. Ne rejouez pas ce fichier (rejouez la dernière migration si besoin).'
      using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------- 1) comptes
-- Un compte désactivé garde son historique mais perd tous les droits d'équipe.
alter table public.users
  add column if not exists is_active boolean not null default true;
comment on column public.users.is_active is 'Compte actif. Un agent ou un gérant désactivé perd immédiatement ses droits d''équipe.';

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'admin' and is_active);
$$;

-- Équipe de l'agence : agent ou gérant, compte actif
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role in ('agent', 'admin') and is_active);
$$;

-- Colonnes protégées du profil. Serveur (migrations, SQL editor, service_role)
-- sans restriction ; un gérant connecté ne peut ni se retirer ses propres droits
-- ni laisser l'agence sans gérant actif ; tous les autres ne touchent ni au
-- rôle, ni à l'activation, ni à l'e-mail, ni au parrainage.
create or replace function public.protect_user_privileged_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if public.is_admin() then
    if old.id = auth.uid() and (new.role <> 'admin' or not new.is_active or new.id is distinct from old.id) then
      raise exception 'Vous ne pouvez pas retirer vos propres droits de gérant' using errcode = '42501';
    end if;
    if old.role = 'admin' and old.is_active and (new.role <> 'admin' or not new.is_active) then
      -- Deux gérants qui se rétrogradent l'un l'autre au même instant : un seul passe
      perform pg_advisory_xact_lock(hashtext('amas.equipe'));
      if not exists (select 1 from public.users u where u.role = 'admin' and u.is_active and u.id <> old.id) then
        raise exception 'Il doit rester au moins un gérant actif' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;
  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.is_active is distinct from old.is_active
     or new.referral_code is distinct from old.referral_code
     or new.referred_by is distinct from old.referred_by
     or new.email is distinct from old.email then
    raise exception 'Modification non autorisée d''un champ protégé du profil'
      using errcode = '42501';
  end if;
  return new;
end $$;

-- Texte sur une ligne : espaces et caractères de contrôle réduits, vide -> null
create or replace function public.clean_line(p text)
returns text language sql immutable set search_path = public as $$
  select nullif(btrim(regexp_replace(coalesce(p, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), '');
$$;

-- Téléphone tel que l'application le stocke : 10 chiffres nationaux
-- (« 0707080910 »), sans le préfixe 225 / +225 / 00225 ; un numéro étranger
-- garde son indicatif (« +33612345678 »).
create or replace function public.normalize_phone(p text)
returns text language plpgsql immutable set search_path = public as $$
declare
  s text := btrim(coalesce(p, ''));
  d text;
  intl boolean;
begin
  if s = '' then
    return null;
  end if;
  d := regexp_replace(s, '[^0-9]', '', 'g');
  intl := s ~ '^(\+|00)';
  if intl and left(d, 2) = '00' and left(s, 1) <> '+' then
    d := substr(d, 3);
  end if;
  if left(d, 3) = '225' and (length(d) = 13 or (intl and length(d) = 11)) then
    return substr(d, 4);
  end if;
  if intl and left(d, 3) <> '225' then
    return '+' || d;
  end if;
  return nullif(d, '');
end $$;

-- ------------------------------------------------------------- 2) paramètres
-- Une seule ligne (id = true) : coordonnées de l'agence, compagnie qui porte le
-- risque, taux de commission, délais, modèles de messages, portée des agents.
create table if not exists public.app_settings (
  id              boolean primary key default true check (id),
  agency          jsonb not null default '{"name":"Amas Assurances","tagline":"Assurance automobile","phone":"","whatsapp":"","email":"","address":"","rccm":"","ncc":"","agrement":""}'::jsonb,
  company_name    text not null default '',
  commission_rate numeric(5,4) not null default 0.10,
  remit_days      int not null default 30,
  reminder_days   int[] not null default '{30,15,7,3,1}',
  templates       jsonb not null default '{}'::jsonb,
  agent_scope     text not null default 'all',
  lock_minutes    int not null default 10,
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.users (id) on delete set null,
  constraint app_settings_values check (
    jsonb_typeof(agency) = 'object' and char_length(agency::text) <= 4000
    and char_length(company_name) <= 120
    and commission_rate between 0 and 0.5
    and remit_days between 1 and 365
    and cardinality(reminder_days) between 1 and 12
    and array_position(reminder_days, null) is null
    and 0 <= all (reminder_days) and 365 >= all (reminder_days)
    and jsonb_typeof(templates) = 'object' and char_length(templates::text) <= 20000
    and agent_scope in ('all', 'own')
    and lock_minutes between 1 and 240
  )
);
comment on table public.app_settings is 'Paramètres de l''agence (une seule ligne). Lecture : équipe. Modification : gérant.';
comment on column public.app_settings.agency is 'Agence : name, tagline, phone, whatsapp, email, address, rccm, ncc, agrement';
comment on column public.app_settings.company_name is 'Compagnie d''assurance qui porte le risque (affichée sur les documents). Vide : nom de l''agence.';
comment on column public.app_settings.commission_rate is 'Commission de l''agence, sur la prime nette (0 à 0,5)';
comment on column public.app_settings.remit_days is 'Délai de reversement des primes à la compagnie, en jours';
comment on column public.app_settings.reminder_days is 'Relances avant l''échéance, en jours (ex. 30, 15, 7, 3, 1)';
comment on column public.app_settings.templates is 'Modèles de messages personnalisés (before, today, after, sms, devis, merci). Vide : modèles par défaut de l''application.';
comment on column public.app_settings.agent_scope is 'all : chaque agent voit tout le portefeuille ; own : seulement les clients dont il est le gestionnaire';
comment on column public.app_settings.lock_minutes is 'Verrouillage automatique de l''application après N minutes d''inactivité';

insert into public.app_settings (id) values (true) on conflict (id) do nothing;

create or replace function public.app_settings_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := true;
  new.company_name := coalesce(public.clean_line(new.company_name), '');
  new.updated_at := now();
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch before update on public.app_settings
  for each row execute function public.app_settings_before_update();

-- Portée du compte connecté : 'all' (gérant, ou agent quand les agents voient
-- tout), 'own' (agent limité à ses clients), 'none' (hors équipe ou désactivé).
create or replace function public.staff_scope()
returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
             when u.role = 'admin' then 'all'
             when u.role = 'agent' then
               case when (select s.agent_scope from public.app_settings s where s.id) = 'all' then 'all' else 'own' end
             else 'none'
           end
    from public.users u
    where u.id = auth.uid() and u.is_active
  ), 'none');
$$;

-- ------------------------------------------------------- 3) journal d'audit
-- Qui a fait quoi et quand. Écrit uniquement par audit_write() (triggers et
-- RPC, côté serveur) : ni l'API, ni un gérant, ni le service_role ne peuvent
-- modifier ou effacer une ligne.
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  actor_name text,
  action     text not null,
  entity     text,
  entity_id  text,
  detail     jsonb
);
create index if not exists idx_audit_at on public.audit_log (at desc);
create index if not exists idx_audit_entity on public.audit_log (entity, entity_id);
create index if not exists idx_audit_actor on public.audit_log (actor, at desc);
comment on table public.audit_log is 'Journal d''activité de l''agence. Lecture : gérant. Aucune écriture par l''API.';
comment on column public.audit_log.actor is 'Compte à l''origine de l''action (null : serveur, paiement en ligne, tâche planifiée)';
comment on column public.audit_log.actor_name is 'Nom du compte au moment de l''action (conservé même si le compte est supprimé)';

create or replace function public.audit_write(
  p_action text, p_entity text default null, p_entity_id text default null,
  p_detail jsonb default null, p_actor uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := coalesce(auth.uid(), p_actor);
  v_name text;
begin
  if v_actor is not null then
    select u.full_name into v_name from public.users u where u.id = v_actor;
  end if;
  insert into public.audit_log (actor, actor_name, action, entity, entity_id, detail)
  values (
    v_actor,
    coalesce(public.clean_line(v_name), case when v_actor is null then 'Système' else 'Compte supprimé' end),
    left(p_action, 60), left(p_entity, 40), left(p_entity_id, 80),
    case when p_detail is not null and char_length(p_detail::text) > 4000
         then jsonb_build_object('tronque', true) else p_detail end
  );
end $$;

create or replace function public.audit_log_immutable()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'Le journal d''audit ne se modifie pas et ne s''efface pas' using errcode = '42501';
end $$;

drop trigger if exists audit_log_no_change on public.audit_log;
create trigger audit_log_no_change before update or delete on public.audit_log
  for each row execute function public.audit_log_immutable();
drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.audit_log_immutable();

-- ---------------------------------------------------------------- 4) clients
-- La fiche client de l'agence. Elle existe avec ou sans compte en ligne :
--   · client du guichet : user_id nul, créée par un agent (origin = 'agence')
--   · client en ligne   : créée automatiquement à l'inscription (origin = 'en_ligne')
--   · portefeuille repris : importée par le gérant (origin = 'import')
-- Une inscription en ligne n'est JAMAIS rattachée à une fiche existante par le
-- numéro de téléphone : ce numéro n'est pas vérifié, il suffirait de saisir
-- celui d'un autre pour lire son dossier. Le gérant fusionne deux fiches avec
-- merge_clients() après vérification.
create table if not exists public.clients (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid unique references public.users (id) on delete set null,
  kind         text not null default 'particulier',
  civility     text,
  last_name    text,
  first_name   text,
  company_name text,
  full_name    text not null,
  phone        text,
  phone2       text,
  whatsapp     text,
  email        text,
  commune      text,
  address      text,
  id_type      text,
  id_number    text,
  profession   text,
  rccm         text,
  ncc          text,
  agent_id     uuid references public.users (id) on delete set null,
  source       text,
  notes        text,
  no_reminder  boolean not null default false,
  origin       text not null default 'agence',
  created_by   uuid references public.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint clients_kind check (kind in ('particulier', 'entreprise')),
  constraint clients_origin check (origin in ('agence', 'en_ligne', 'import')),
  constraint clients_phones check (
    (phone is null or phone ~ '^\+?[0-9]{8,15}$')
    and (phone2 is null or phone2 ~ '^\+?[0-9]{8,15}$')
    and (whatsapp is null or whatsapp ~ '^\+?[0-9]{8,15}$')
  ),
  constraint clients_text_len check (
    char_length(full_name) between 1 and 200
    and char_length(coalesce(civility, '')) <= 10
    and char_length(coalesce(last_name, '')) <= 60
    and char_length(coalesce(first_name, '')) <= 80
    and char_length(coalesce(company_name, '')) <= 120
    and char_length(coalesce(email, '')) <= 120
    and char_length(coalesce(commune, '')) <= 60
    and char_length(coalesce(address, '')) <= 160
    and char_length(coalesce(id_type, '')) <= 20
    and char_length(coalesce(id_number, '')) <= 40
    and char_length(coalesce(profession, '')) <= 80
    and char_length(coalesce(rccm, '')) <= 40
    and char_length(coalesce(ncc, '')) <= 40
    and char_length(coalesce(source, '')) <= 60
    and char_length(coalesce(notes, '')) <= 2000
  )
);
create index if not exists idx_clients_phone on public.clients (phone);
create index if not exists idx_clients_agent on public.clients (agent_id);
create index if not exists idx_clients_name on public.clients (lower(full_name));
comment on table public.clients is 'Portefeuille de l''agence : une fiche par client, avec ou sans compte en ligne';
comment on column public.clients.user_id is 'Compte en ligne du client (null : client du guichet)';
comment on column public.clients.kind is 'particulier | entreprise';
comment on column public.clients.full_name is 'Nom affiché, calculé : « NOM Prénoms » ou raison sociale';
comment on column public.clients.phone is 'Téléphone principal : 10 chiffres nationaux, ou +indicatif pour l''étranger';
comment on column public.clients.agent_id is 'Gestionnaire du client (agent ou gérant)';
comment on column public.clients.no_reminder is 'Le client ne souhaite pas être relancé';
comment on column public.clients.origin is 'agence | en_ligne | import';
comment on column public.clients.notes is 'Notes internes de l''agence (jamais montrées au client)';

-- Nettoyage, nom affiché, téléphones normalisés et droits par rôle
create or replace function public.clients_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_admin boolean;
  v_name text;
  v_raw text[];
begin
  new.kind         := coalesce(new.kind, 'particulier');
  new.civility     := public.clean_line(new.civility);
  new.last_name    := public.clean_line(new.last_name);
  new.first_name   := public.clean_line(new.first_name);
  new.company_name := public.clean_line(new.company_name);
  v_raw := array[new.phone, new.phone2, new.whatsapp];
  new.phone        := public.normalize_phone(new.phone);
  new.phone2       := public.normalize_phone(new.phone2);
  new.whatsapp     := public.normalize_phone(new.whatsapp);
  new.email        := lower(public.clean_line(new.email));
  new.commune      := public.clean_line(new.commune);
  new.address      := public.clean_line(new.address);
  new.id_type      := public.clean_line(new.id_type);
  new.id_number    := public.clean_line(new.id_number);
  new.profession   := public.clean_line(new.profession);
  new.rccm         := public.clean_line(new.rccm);
  new.ncc          := public.clean_line(new.ncc);
  new.source       := public.clean_line(new.source);
  new.notes        := nullif(btrim(coalesce(new.notes, '')), '');
  new.no_reminder  := coalesce(new.no_reminder, false);
  new.origin       := coalesce(new.origin, 'agence');

  -- Un numéro saisi mais illisible (« abc ») est refusé, pas effacé en silence
  if (new.phone is null and btrim(coalesce(v_raw[1], '')) <> '')
     or (new.phone is not null and new.phone !~ '^\+?[0-9]{8,15}$') then
    raise exception 'Numéro de téléphone incorrect' using errcode = 'P0001';
  end if;
  if (new.phone2 is null and btrim(coalesce(v_raw[2], '')) <> '')
     or (new.phone2 is not null and new.phone2 !~ '^\+?[0-9]{8,15}$') then
    raise exception 'Deuxième numéro de téléphone incorrect' using errcode = 'P0001';
  end if;
  if (new.whatsapp is null and btrim(coalesce(v_raw[3], '')) <> '')
     or (new.whatsapp is not null and new.whatsapp !~ '^\+?[0-9]{8,15}$') then
    raise exception 'Numéro WhatsApp incorrect' using errcode = 'P0001';
  end if;
  if new.email is not null and new.email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Adresse e-mail incorrecte' using errcode = 'P0001';
  end if;

  -- Nom affiché : raison sociale, ou « NOM Prénoms » ; à défaut le nom fourni
  -- (fiche créée depuis un compte en ligne, où le nom n'est pas découpé)
  if new.kind = 'entreprise' then
    v_name := coalesce(new.company_name, new.last_name);
  else
    v_name := nullif(concat_ws(' ', upper(new.last_name), new.first_name), '');
  end if;
  new.full_name := left(coalesce(v_name, public.clean_line(new.full_name)), 200);
  if new.full_name is null then
    raise exception 'Le nom du client est obligatoire' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  -- Serveur (inscription, paiement en ligne, migrations) : pas de restriction.
  -- Idem pour une écriture faite par une fonction du serveur à l'intérieur
  -- d'un autre trigger (fiche créée à l'inscription ou au premier véhicule,
  -- recopie du profil) : pg_trigger_depth() > 1. Une écriture directe de
  -- l'API arrive toujours au niveau 1 et suit les règles ci-dessous.
  if uid is null or pg_trigger_depth() > 1 then
    return new;
  end if;
  v_admin := public.is_admin();

  if tg_op = 'INSERT' then
    if v_admin then
      new.user_id := null;
      new.created_by := uid;
      if new.origin not in ('agence', 'import') then
        new.origin := 'agence';
      end if;
      new.created_at := now();
      new.updated_at := now();
    elsif public.is_staff() then
      -- Un agent crée ses propres clients du guichet
      new.user_id := null;
      new.created_by := uid;
      new.agent_id := uid;
      new.origin := 'agence';
      new.created_at := now();
      new.updated_at := now();
    else
      new.user_id := uid;
      new.origin := 'en_ligne';
      new.agent_id := null;
      new.created_by := null;
    end if;
  else
    if not v_admin and (new.id is distinct from old.id
                        or new.agent_id is distinct from old.agent_id
                        or new.user_id is distinct from old.user_id
                        or new.created_by is distinct from old.created_by
                        or new.origin is distinct from old.origin) then
      raise exception 'Seul le gérant peut changer le gestionnaire ou le rattachement d''un client'
        using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  end if;

  if new.agent_id is not null and (tg_op = 'INSERT' or new.agent_id is distinct from old.agent_id)
     and not exists (select 1 from public.users u where u.id = new.agent_id and u.role in ('agent', 'admin')) then
    raise exception 'Gestionnaire inconnu' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists clients_write on public.clients;
create trigger clients_write before insert or update on public.clients
  for each row execute function public.clients_before_write();

-- Un dossier qui porte des contrats, des paiements ou un compte se conserve
create or replace function public.clients_before_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.contracts k where k.client_id = old.id) then
    raise exception 'Ce client a des contrats : son dossier doit être conservé' using errcode = '23503';
  end if;
  if exists (select 1 from public.payments p where p.client_id = old.id) then
    raise exception 'Ce client a des paiements enregistrés : son dossier doit être conservé' using errcode = '23503';
  end if;
  if old.user_id is not null then
    raise exception 'Ce dossier est lié à un compte en ligne : il ne peut pas être supprimé' using errcode = '23503';
  end if;
  return old;
end $$;

-- Fiche du compte en ligne p_user (créée si elle manque). Interne.
create or replace function public.ensure_client_for_user(p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  u public.users%rowtype;
  v_name text;
  v_phone text;
  v_email text;
begin
  if p_user is null then
    return null;
  end if;
  select c.id into v_id from public.clients c where c.user_id = p_user;
  if found then
    return v_id;
  end if;
  select * into u from public.users where id = p_user;
  if not found then
    return null;
  end if;
  v_name := public.clean_line(u.full_name);
  if v_name is null then
    v_name := public.clean_line(split_part(coalesce(u.email, ''), '@', 1));
  end if;
  v_name := left(coalesce(v_name, 'Client en ligne'), 200);
  -- Téléphone et e-mail saisis à l'inscription : repris s'ils sont plausibles
  v_phone := public.normalize_phone(u.phone);
  if v_phone is not null and v_phone !~ '^\+?[0-9]{8,15}$' then
    v_phone := null;
  end if;
  v_email := lower(public.clean_line(u.email));
  if v_email is not null and (char_length(v_email) > 120 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    v_email := null;
  end if;
  insert into public.clients (user_id, kind, full_name, phone, email, origin, source, created_at, updated_at)
  values (p_user, 'particulier', v_name, v_phone, v_email, 'en_ligne', 'Site internet', u.created_at, u.created_at)
  on conflict (user_id) do nothing
  returning id into v_id;
  if v_id is null then
    select c.id into v_id from public.clients c where c.user_id = p_user;
  end if;
  return v_id;
end $$;

-- Fiche du compte connecté (pour ses fichiers). Null s'il n'en a pas.
create or replace function public.my_client_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from public.clients c where c.user_id = auth.uid();
$$;

-- Le compte connecté voit-il ce client ? Gérant : oui. Agent : oui si les
-- agents voient tout le portefeuille, sinon seulement ses propres clients.
create or replace function public.can_access_client(p_client uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select case public.staff_scope()
    when 'all' then true
    when 'own' then exists (select 1 from public.clients c where c.id = p_client and c.agent_id = auth.uid())
    else false
  end;
$$;

-- Dossier de fichiers (1er segment du chemin) : identifiant de la fiche client
-- ou de son compte en ligne.
create or replace function public.can_access_folder(p_folder text)
returns boolean
language sql stable security definer set search_path = public as $$
  select p_folder is not null and public.staff_scope() <> 'none' and exists (
    select 1 from public.clients c
    where (c.id::text = p_folder or c.user_id::text = p_folder)
      and (public.staff_scope() = 'all' or c.agent_id = auth.uid())
  );
$$;

-- Nouveau compte client -> sa fiche. Ne fait jamais échouer l'inscription.
create or replace function public.users_after_insert_client()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'client' then
    begin
      perform public.ensure_client_for_user(new.id);
    exception when others then
      raise warning 'fiche client non créée pour le compte % : %', new.id, sqlerrm;
    end;
  end if;
  return new;
end $$;

drop trigger if exists users_client_file on public.users;
create trigger users_client_file after insert on public.users
  for each row execute function public.users_after_insert_client();

-- ------------------------------------------------------------ 5) reversements
-- Primes encaissées par l'agence et reversées à la compagnie, commission
-- déduite. Créé uniquement par create_remittance() (gérant).
create table if not exists public.remittances (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null,
  period_start    date not null,
  period_end      date not null,
  contracts_count int not null default 0,
  premiums        numeric(14,0) not null default 0,
  commission      numeric(14,0) not null default 0,
  amount          numeric(14,0) not null default 0,
  commission_rate numeric(5,4),
  method          text not null,
  paid_at         date not null default current_date,
  note            text,
  created_by      uuid references public.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint remittances_method check (method in ('virement', 'cheque', 'especes', 'mobile')),
  constraint remittances_period check (period_start <= period_end),
  constraint remittances_text_len check (
    char_length(reference) between 1 and 80 and char_length(coalesce(note, '')) <= 500
  )
);
create index if not exists idx_remittances_paid on public.remittances (paid_at desc);
comment on table public.remittances is 'Reversements des primes à la compagnie. Lecture : gérant.';
comment on column public.remittances.premiums is 'Total des primes TTC des contrats reversés';
comment on column public.remittances.commission is 'Commission de l''agence (somme des commissions par contrat, sur la prime nette)';
comment on column public.remittances.amount is 'Montant reversé à la compagnie : primes TTC moins commission';
comment on column public.remittances.commission_rate is 'Taux de commission appliqué le jour du reversement';
comment on column public.remittances.method is 'virement | cheque | especes | mobile';

-- ------------------------------------------- 6) dossiers rattachés au client
-- Véhicules, contrats, paiements et sinistres appartiennent à une fiche client
-- (client_id). user_id n'est renseigné que si le client a un compte en ligne :
-- c'est lui qui donne au client l'accès à son espace.
alter table public.vehicles  add column if not exists client_id uuid references public.clients (id) on delete cascade;
alter table public.contracts add column if not exists client_id uuid references public.clients (id) on delete restrict;
alter table public.payments  add column if not exists client_id uuid references public.clients (id) on delete restrict;
alter table public.claims    add column if not exists client_id uuid references public.clients (id) on delete restrict;
create index if not exists idx_vehicles_client  on public.vehicles (client_id);
create index if not exists idx_contracts_client on public.contracts (client_id);
create index if not exists idx_payments_client  on public.payments (client_id);
create index if not exists idx_claims_client    on public.claims (client_id);
create index if not exists idx_contracts_vehicle on public.contracts (vehicle_id);
create index if not exists idx_payments_contract on public.payments (contract_id);

-- Reprise de l'existant : une fiche par compte client (et par tout compte qui
-- possède déjà un véhicule, un contrat, un paiement ou un sinistre), puis
-- rattachement des lignes. updated_at n'est pas modifié par cette reprise.
do $$
declare
  r record;
begin
  for r in
    select u.id from public.users u
    where not exists (select 1 from public.clients c where c.user_id = u.id)
      and (u.role = 'client'
           or exists (select 1 from public.vehicles v where v.user_id = u.id)
           or exists (select 1 from public.contracts k where k.user_id = u.id)
           or exists (select 1 from public.payments p where p.user_id = u.id)
           or exists (select 1 from public.claims s where s.user_id = u.id))
  loop
    perform public.ensure_client_for_user(r.id);
  end loop;

  if exists (select 1 from public.vehicles where client_id is null and user_id is not null)
     or exists (select 1 from public.claims where client_id is null and user_id is not null) then
    alter table public.vehicles disable trigger trg_vehicles_updated;
    alter table public.claims disable trigger trg_claims_updated;
    update public.vehicles t set client_id = c.id from public.clients c
      where t.client_id is null and c.user_id = t.user_id;
    update public.claims t set client_id = c.id from public.clients c
      where t.client_id is null and c.user_id = t.user_id;
    alter table public.vehicles enable trigger trg_vehicles_updated;
    alter table public.claims enable trigger trg_claims_updated;
  end if;
  update public.contracts t set client_id = c.id from public.clients c
    where t.client_id is null and c.user_id = t.user_id;
  update public.payments t set client_id = c.id from public.clients c
    where t.client_id is null and c.user_id = t.user_id;
end $$;

-- Un client du guichet n'a pas de compte : user_id devient facultatif, mais
-- une ligne a toujours un titulaire (compte ou fiche).
alter table public.vehicles  alter column user_id drop not null;
alter table public.contracts alter column user_id drop not null;
alter table public.payments  alter column user_id drop not null;
alter table public.claims    alter column user_id drop not null;

do $$
begin
  begin
    alter table public.vehicles add constraint vehicles_holder check (user_id is not null or client_id is not null);
  exception when duplicate_object then null; end;
  begin
    alter table public.contracts add constraint contracts_holder check (user_id is not null or client_id is not null);
  exception when duplicate_object then null; end;
  begin
    alter table public.payments add constraint payments_holder check (user_id is not null or client_id is not null);
  exception when duplicate_object then null; end;
  begin
    alter table public.claims add constraint claims_holder check (user_id is not null or client_id is not null);
  exception when duplicate_object then null; end;
end $$;

-- Suppression d'un compte en ligne : avant, elle effaçait en cascade les
-- véhicules, contrats, paiements et sinistres du client. L'agence doit
-- conserver ses dossiers : le compte disparaît, la fiche et l'historique
-- restent (user_id passe à null). Même règle pour le devis d'origine.
do $$
declare
  r record;
begin
  for r in
    select c.conname, c.conrelid::regclass::text as tbl, a.attname as col, c.confrelid::regclass::text as ref
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.confdeltype <> 'n'
      and ((c.conrelid in ('public.vehicles'::regclass, 'public.contracts'::regclass,
                           'public.payments'::regclass, 'public.claims'::regclass)
            and a.attname = 'user_id' and c.confrelid = 'public.users'::regclass)
        or (c.conrelid in ('public.contracts'::regclass, 'public.payments'::regclass)
            and a.attname = 'quote_id' and c.confrelid = 'public.quotes'::regclass))
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references %s (id) on delete set null',
                   r.tbl, r.conname, r.col, r.ref);
  end loop;
end $$;

drop trigger if exists clients_keep on public.clients;
create trigger clients_keep before delete on public.clients
  for each row execute function public.clients_before_delete();

-- Le compte en ligne d'une fiche change (fusion, suppression du compte) :
-- ses dossiers suivent, pour que le client voie tout son historique.
create or replace function public.clients_after_user_link()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.vehicles  set user_id = new.user_id where client_id = new.id and user_id is distinct from new.user_id;
  update public.contracts set user_id = new.user_id where client_id = new.id and user_id is distinct from new.user_id;
  update public.payments  set user_id = new.user_id where client_id = new.id and user_id is distinct from new.user_id;
  update public.claims    set user_id = new.user_id where client_id = new.id and user_id is distinct from new.user_id;
  return new;
end $$;

drop trigger if exists clients_user_link on public.clients;
create trigger clients_user_link after update on public.clients
  for each row when (old.user_id is distinct from new.user_id)
  execute function public.clients_after_user_link();

-- Rattachement automatique à l'écriture :
--   · serveur (paiement en ligne, guichet)  : complète client_id depuis user_id
--     (fiche créée si elle manque) ou user_id depuis la fiche ;
--   · client en ligne : toujours sa propre fiche ;
--   · équipe : la fiche indiquée ; user_id est imposé par la fiche ;
--   · sinistre : toujours le client de son contrat.
-- Après création, seul le gérant (ou le serveur) déplace un dossier.
create or replace function public.link_client_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_user uuid;
begin
  if tg_op = 'UPDATE' then
    if new.client_id is distinct from old.client_id or new.user_id is distinct from old.user_id then
      if uid is not null and not public.is_admin() then
        raise exception 'Le rattachement d''un dossier à un client ne se modifie pas' using errcode = '42501';
      end if;
      if new.client_id is distinct from old.client_id and new.client_id is not null then
        select cl.user_id into v_user from public.clients cl where cl.id = new.client_id;
        if found then
          new.user_id := v_user;
        end if;
      end if;
    end if;
    return new;
  end if;

  if uid is null then
    if new.client_id is not null then
      select cl.user_id into v_user from public.clients cl where cl.id = new.client_id;
      if found then
        new.user_id := v_user;
      end if;
    elsif new.user_id is not null then
      new.client_id := public.ensure_client_for_user(new.user_id);
    end if;
  elsif public.is_staff() then
    if new.client_id is null and new.user_id is not null and new.user_id <> uid then
      -- Compte en ligne désigné sans sa fiche : on retrouve la fiche
      select cl.id into new.client_id from public.clients cl where cl.user_id = new.user_id;
      if new.client_id is null then
        raise exception 'Indiquez le client de ce dossier' using errcode = 'P0001';
      end if;
    end if;
    if new.client_id is null then
      -- Dossier personnel du membre de l'équipe (son propre véhicule)
      new.user_id := uid;
      new.client_id := public.ensure_client_for_user(uid);
    else
      select cl.user_id into v_user from public.clients cl where cl.id = new.client_id;
      if found then
        new.user_id := v_user;
      end if;
    end if;
  else
    new.client_id := public.ensure_client_for_user(uid);
  end if;
  return new;
end $$;

-- Sinistre : il suit le client de son contrat. Déclaré par l'équipe, il porte
-- aussi le véhicule du contrat et le compte en ligne du client (s'il en a un).
create or replace function public.link_claim_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_user uuid;
  v_client uuid;
  v_vehicle uuid;
begin
  if tg_op = 'UPDATE' and new.contract_id is not distinct from old.contract_id then
    -- Même contrat : seul le gérant (ou le serveur) corrige le rattachement
    -- (protect_claim_columns a déjà refusé les autres)
    return new;
  end if;
  select k.client_id, cl.user_id, k.vehicle_id into v_client, v_user, v_vehicle
  from public.contracts k left join public.clients cl on cl.id = k.client_id
  where k.id = new.contract_id;
  if not found or v_client is null then
    -- Contrat inconnu (la clé étrangère refusera la ligne) ou sans fiche
    if new.client_id is null and new.user_id is not null then
      new.client_id := public.ensure_client_for_user(new.user_id);
    end if;
    return new;
  end if;
  new.client_id := v_client;
  if tg_op = 'UPDATE' then
    new.user_id := v_user;
  elsif uid is null or public.is_staff() then
    new.user_id := v_user;
    if uid is not null then
      new.vehicle_id := v_vehicle;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_link_client on public.vehicles;
create trigger trg_link_client before insert or update on public.vehicles
  for each row execute function public.link_client_row();
drop trigger if exists trg_link_client on public.contracts;
create trigger trg_link_client before insert or update on public.contracts
  for each row execute function public.link_client_row();
drop trigger if exists trg_link_client on public.payments;
create trigger trg_link_client before insert or update on public.payments
  for each row execute function public.link_client_row();
drop trigger if exists trg_link_client on public.claims;
create trigger trg_link_client before insert or update on public.claims
  for each row execute function public.link_claim_row();

-- Un véhicule assuré ne change ni de caractéristiques ni de client
create or replace function public.protect_insured_vehicle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Serveur (service_role) et gérant : pas de restriction
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if (new.user_id is distinct from old.user_id
      or new.client_id is distinct from old.client_id
      or new.plate is distinct from old.plate
      or new.vin is distinct from old.vin
      or new.brand is distinct from old.brand
      or new.model is distinct from old.model
      or new.year is distinct from old.year
      or new.tariff_category is distinct from old.tariff_category
      or new.fiscal_power is distinct from old.fiscal_power
      or new.fuel is distinct from old.fuel
      or new.payload_kg is distinct from old.payload_kg
      or new.engine_cc is distinct from old.engine_cc)
     and exists (select 1 from public.contracts c where c.vehicle_id = old.id and c.status <> 'cancelled') then
    raise exception 'Ce véhicule est assuré : son immatriculation et ses caractéristiques ne se modifient plus. Ajoutez plutôt un nouveau véhicule.'
      using errcode = '42501';
  end if;
  return new;
end $$;

-- Profil d'un compte : journal des changements de rôle, fiche automatique
-- retirée quand un compte rejoint l'équipe, coordonnées recopiées sur la fiche
-- en ligne. Le nom d'une fiche ne suit plus le profil dès qu'un contrat existe :
-- l'assuré d'un contrat émis ne se renomme pas depuis l'espace client.
create or replace function public.users_after_update_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c public.clients%rowtype;
  v_client uuid;
  v_name text;
  v_phone text;
  v_email text;
  n_name text;
  n_phone text;
  n_email text;
begin
  if new.role is distinct from old.role then
    perform public.audit_write('role_modifie', 'user', new.id::text,
      jsonb_build_object('compte', new.full_name, 'email', new.email, 'avant', old.role, 'apres', new.role));
  end if;
  if new.is_active is distinct from old.is_active then
    perform public.audit_write(case when new.is_active then 'compte_reactive' else 'compte_desactive' end,
      'user', new.id::text, jsonb_build_object('compte', new.full_name, 'email', new.email, 'role', new.role));
  end if;

  if new.role is distinct from old.role then
    if new.role in ('agent', 'admin') then
      -- Fiche automatique restée vide : un membre de l'équipe n'est pas un client
      select k.id into v_client from public.clients k
      where k.user_id = new.id and k.origin = 'en_ligne' and k.agent_id is null and k.notes is null
        and not exists (select 1 from public.vehicles x where x.client_id = k.id)
        and not exists (select 1 from public.contracts x where x.client_id = k.id)
        and not exists (select 1 from public.payments x where x.client_id = k.id)
        and not exists (select 1 from public.claims x where x.client_id = k.id)
        and not exists (select 1 from public.client_interactions x where x.client_id = k.id);
      if found then
        update public.clients set user_id = null where id = v_client;
        delete from public.clients where id = v_client;
      end if;
    else
      perform public.ensure_client_for_user(new.id);
    end if;
  end if;

  if new.full_name is distinct from old.full_name or new.phone is distinct from old.phone
     or new.email is distinct from old.email then
    begin
      select * into c from public.clients where user_id = new.id and origin = 'en_ligne';
      if found then
        n_name := c.full_name;
        n_phone := c.phone;
        n_email := c.email;
        v_name := left(public.clean_line(new.full_name), 200);
        if v_name is not null and c.last_name is null and c.first_name is null and c.company_name is null
           and not exists (select 1 from public.contracts x where x.client_id = c.id and x.status <> 'cancelled') then
          n_name := v_name;
        end if;
        v_phone := public.normalize_phone(new.phone);
        if v_phone ~ '^\+?[0-9]{8,15}$'
           and (c.phone is null or c.phone is not distinct from public.normalize_phone(old.phone)) then
          n_phone := v_phone;
        end if;
        v_email := lower(public.clean_line(new.email));
        if v_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(v_email) <= 120
           and (c.email is null or c.email is not distinct from lower(public.clean_line(old.email))) then
          n_email := v_email;
        end if;
        if n_name is distinct from c.full_name or n_phone is distinct from c.phone or n_email is distinct from c.email then
          update public.clients set full_name = n_name, phone = n_phone, email = n_email where id = c.id;
        end if;
      end if;
    exception when others then
      raise warning 'fiche client non synchronisée pour le compte % : %', new.id, sqlerrm;
    end;
  end if;
  return new;
end $$;

drop trigger if exists users_sync on public.users;
create trigger users_sync after update on public.users
  for each row execute function public.users_after_update_sync();

-- ---------------------------------------------------- 7) colonnes de gestion
-- Contrats : d'où vient le contrat, qui l'a vendu, ce qu'il renouvelle, sa
-- perte ou son annulation, son reversement, et les numéros de la compagnie.
alter table public.contracts
  add column if not exists channel text not null default 'en_ligne',
  add column if not exists sold_by uuid references public.users (id) on delete set null,
  add column if not exists renewed_from uuid references public.contracts (id) on delete set null,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text,
  add column if not exists lost_at timestamptz,
  add column if not exists lost_reason text,
  add column if not exists remittance_id uuid references public.remittances (id) on delete set null,
  add column if not exists policy_number text,
  add column if not exists attestation_number text;
create index if not exists idx_contracts_remittance on public.contracts (remittance_id);
create index if not exists idx_contracts_created on public.contracts (created_at);
create index if not exists idx_contracts_sold_by on public.contracts (sold_by);

comment on column public.contracts.client_id is 'Fiche client titulaire du contrat';
comment on column public.contracts.channel is 'en_ligne (souscrit sur le site) | guichet (vendu en agence) | reprise (contrat existant enregistré pour suivre son échéance, sans encaissement)';
comment on column public.contracts.sold_by is 'Agent ou gérant qui a vendu ou enregistré le contrat (null : souscription en ligne)';
comment on column public.contracts.renewed_from is 'Contrat précédent du même véhicule que celui-ci renouvelle';
comment on column public.contracts.lost_at is 'Renouvellement perdu (le client ne renouvelle pas) : date de la décision';
comment on column public.contracts.remittance_id is 'Reversement à la compagnie qui contient ce contrat (null : pas encore reversé)';
comment on column public.contracts.policy_number is 'Numéro de police de la compagnie';
comment on column public.contracts.attestation_number is 'Numéro de l''attestation officielle (souche)';
comment on column public.contracts.end_date is 'Dernier jour de garantie, inclus';

-- Paiements : encaissements du guichet (qui a encaissé, référence, canal)
alter table public.payments
  add column if not exists received_by uuid references public.users (id) on delete set null,
  add column if not exists reference text,
  add column if not exists channel text not null default 'en_ligne';
create index if not exists idx_payments_received on public.payments (received_by, created_at);
comment on column public.payments.client_id is 'Fiche client qui a payé';
comment on column public.payments.received_by is 'Agent ou gérant qui a encaissé (null : paiement en ligne)';
comment on column public.payments.reference is 'Référence du paiement : numéro de transaction Mobile Money, de chèque ou de virement';
comment on column public.payments.channel is 'en_ligne | guichet';

-- Sinistres : date des faits, tiers, déclarant, référence de la compagnie
alter table public.claims
  add column if not exists incident_date date,
  add column if not exists third_party jsonb,
  add column if not exists declared_by uuid references public.users (id) on delete set null,
  add column if not exists company_ref text;
comment on column public.claims.client_id is 'Fiche client concernée (celle du contrat)';
comment on column public.claims.declared_by is 'Agent ou gérant qui a enregistré la déclaration (null : déclarée en ligne par le client)';
comment on column public.claims.company_ref is 'Numéro de dossier chez la compagnie';
comment on column public.claims.third_party is 'Tiers impliqué (nom, véhicule, assureur…)';

do $$
begin
  begin
    alter table public.contracts add constraint contracts_channel check (channel in ('en_ligne', 'guichet', 'reprise'));
  exception when duplicate_object then null; end;
  begin
    alter table public.contracts add constraint contracts_mgmt_len check (
      char_length(coalesce(cancel_reason, '')) <= 200 and char_length(coalesce(lost_reason, '')) <= 120
      and char_length(coalesce(policy_number, '')) <= 60 and char_length(coalesce(attestation_number, '')) <= 60);
  exception when duplicate_object then null; end;
  begin
    alter table public.payments add constraint payments_channel check (channel in ('en_ligne', 'guichet'));
  exception when duplicate_object then null; end;
  begin
    alter table public.payments add constraint payments_reference_len check (char_length(coalesce(reference, '')) <= 80);
  exception when duplicate_object then null; end;
  begin
    alter table public.claims add constraint claims_mgmt_len check (
      char_length(coalesce(company_ref, '')) <= 60
      and (third_party is null or char_length(third_party::text) <= 2000));
  exception when duplicate_object then null; end;
  begin
    -- NOT VALID : appliqué aux nouvelles écritures sans bloquer sur l'existant
    alter table public.claims add constraint claims_updates_list
      check (case when jsonb_typeof(updates) = 'array' then jsonb_array_length(updates) <= 200 else false end) not valid;
  exception when duplicate_object then null; end;
end $$;

-- Sinistres : le client ne touche ni au statut ni au suivi ; l'équipe avance
-- le dossier ; seul le gérant (ou le serveur) le déplace ou corrige le score.
create or replace function public.protect_claim_columns()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.incident_date is not null and new.incident_date > current_date
     and (tg_op = 'INSERT' or new.incident_date is distinct from old.incident_date) then
    raise exception 'La date du sinistre ne peut pas être future' using errcode = 'P0001';
  end if;
  if public.is_staff() then
    v_admin := public.is_admin();
    if tg_op = 'INSERT' then
      new.declared_by := auth.uid();
      if not v_admin then
        new.status := 'received';
        new.ai_fraud_score := null;
      end if;
      return new;
    end if;
    if not v_admin and (new.user_id is distinct from old.user_id
                        or new.client_id is distinct from old.client_id
                        or new.contract_id is distinct from old.contract_id
                        or new.declared_by is distinct from old.declared_by
                        or new.ai_fraud_score is distinct from old.ai_fraud_score) then
      raise exception 'Seul le gérant peut déplacer un sinistre ou corriger son score' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'received';
    new.ai_fraud_score := null;
    new.updates := '[]'::jsonb;
    new.declared_by := null;
    new.company_ref := null;
    return new;
  end if;
  if new.user_id is distinct from old.user_id
     or new.client_id is distinct from old.client_id
     or new.contract_id is distinct from old.contract_id
     or new.status is distinct from old.status
     or new.ai_fraud_score is distinct from old.ai_fraud_score
     or new.updates is distinct from old.updates
     or new.declared_by is distinct from old.declared_by
     or new.company_ref is distinct from old.company_ref then
    raise exception 'Seul l''assureur peut modifier le statut ou le suivi d''un sinistre'
      using errcode = '42501';
  end if;
  return new;
end $$;

-- ------------------------------------------------------ 8) dates inclusives
-- « Du 05/01 au 04/02 » : la garantie court jusqu'à la veille du jour
-- anniversaire, dernier jour inclus. PostgreSQL borne au dernier jour du mois
-- (31/01 + 1 mois = 28 ou 29/02), d'où : effet le 31/01 pour 1 mois -> 27/02
-- (28/02 les années bissextiles). La base calcule l'échéance : les Edge
-- Functions n'envoient plus end_date. Un contrat enregistré alors qu'il est
-- déjà échu (reprise d'un portefeuille) naît « expired ».
-- Les contrats déjà émis gardent leur date de fin.
create or replace function public.set_contract_dates()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.start_date is null then
    new.start_date := current_date;
  end if;
  if new.end_date is null then
    new.end_date := (new.start_date + make_interval(months => new.duration_months))::date - 1;
  end if;
  if new.status = 'active' and new.end_date < current_date then
    new.status := 'expired';
  end if;
  return new;
end $$;

-- Vérification publique : valable seulement si le contrat est actif, que la
-- date du jour est dans la période de garantie (un renouvellement vendu
-- d'avance n'est pas encore valable) et qu'il a été émis par l'agence (un
-- contrat « repris », souscrit ailleurs, n'est pas attesté ici).
-- L'assuré est le nom de la fiche client (figé dès qu'un contrat existe).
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
    (c.status = 'active' and current_date between c.start_date and c.end_date and c.channel <> 'reprise'),
    c.contract_number,
    coalesce((select nullif(s.company_name, '') from public.app_settings s where s.id), ic.name),
    c.coverage_name,
    coalesce(cl.full_name, u.full_name),
    (v.brand || ' ' || v.model || coalesce(' (' || v.year || ')', '')),
    v.plate, c.start_date, c.end_date, c.status
  from public.contracts c
  join public.insurance_companies ic on ic.id = c.company_id
  join public.vehicles v on v.id = c.vehicle_id
  left join public.clients cl on cl.id = c.client_id
  left join public.users u on u.id = c.user_id
  where c.contract_number = p_number
    and upper(c.verify_token) = upper(p_token);

  -- Mauvais code pour un contrat qui existe : tentative comptée
  if not found and exists (select 1 from public.contracts c where c.contract_number = p_number) then
    perform public.hit_rate_limit(k, 50, 3600);
  end if;
end $$;

-- ------------------------------------------------------ 9) relances et notes
-- Historique des contacts avec un client : relances d'échéance, notes, devis
-- remis, appels reçus, visites. Un rappel à faire porte follow_up_at ; il est
-- soldé (done_at) à la main, ou automatiquement par le contact suivant, la
-- vente d'un contrat ou la perte du renouvellement.
create table if not exists public.client_interactions (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients (id) on delete cascade,
  contract_id  uuid references public.contracts (id) on delete set null,
  kind         text not null default 'note',
  channel      text,
  outcome      text,
  note         text,
  follow_up_at date,
  done_at      timestamptz,
  created_by   uuid references public.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint interactions_kind check (kind in ('relance', 'note', 'devis', 'appel_entrant', 'visite')),
  constraint interactions_channel check (channel is null or channel in ('whatsapp', 'sms', 'appel', 'email', 'agence')),
  constraint interactions_outcome check (outcome is null or outcome in
    ('envoye', 'joint', 'injoignable', 'promesse', 'refus', 'renouvele', 'rappeler', 'autre')),
  constraint interactions_note_len check (char_length(coalesce(note, '')) <= 2000)
);
create index if not exists idx_interactions_client on public.client_interactions (client_id, created_at desc);
create index if not exists idx_interactions_contract on public.client_interactions (contract_id);
create index if not exists idx_interactions_followup on public.client_interactions (follow_up_at) where done_at is null;
comment on table public.client_interactions is 'Relances, notes et contacts de l''agence avec un client';
comment on column public.client_interactions.kind is 'relance | note | devis | appel_entrant | visite';
comment on column public.client_interactions.channel is 'whatsapp | sms | appel | email | agence';
comment on column public.client_interactions.outcome is 'envoye | joint | injoignable | promesse | refus | renouvele | rappeler | autre';
comment on column public.client_interactions.follow_up_at is 'Date du prochain rappel à faire (null : aucun)';
comment on column public.client_interactions.done_at is 'Rappel soldé le…';

create or replace function public.interactions_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  if new.contract_id is not null and (tg_op = 'INSERT' or new.contract_id is distinct from old.contract_id)
     and not exists (select 1 from public.contracts k where k.id = new.contract_id and k.client_id = new.client_id) then
    new.contract_id := null;  -- le contrat cité n'est pas celui de ce client
  end if;
  if uid is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := uid;
    new.created_at := now();
    new.done_at := null;
    if new.kind = 'relance' and new.channel is null then
      raise exception 'Choisissez le moyen de contact' using errcode = 'P0001';
    end if;
    if new.kind = 'note' and new.note is null then
      raise exception 'Écrivez la note à enregistrer' using errcode = 'P0001';
    end if;
  elsif not public.is_admin() and (new.id is distinct from old.id
                                   or new.client_id is distinct from old.client_id
                                   or new.created_by is distinct from old.created_by
                                   or new.created_at is distinct from old.created_at) then
    raise exception 'L''auteur, la date et le client d''une relance ne se modifient pas' using errcode = '42501';
  end if;
  if new.follow_up_at is not null and (tg_op = 'INSERT' or new.follow_up_at is distinct from old.follow_up_at) then
    if new.follow_up_at < current_date then
      raise exception 'La date de rappel ne peut pas être passée' using errcode = 'P0001';
    end if;
    if new.follow_up_at > current_date + 400 then
      raise exception 'Date de rappel trop lointaine' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists interactions_write on public.client_interactions;
create trigger interactions_write before insert or update on public.client_interactions
  for each row execute function public.interactions_before_write();

-- Un nouveau contact remplace les rappels en attente du même client
create or replace function public.interactions_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.client_interactions set done_at = now()
  where client_id = new.client_id and id <> new.id and follow_up_at is not null and done_at is null;
  return new;
end $$;

drop trigger if exists interactions_close_previous on public.client_interactions;
create trigger interactions_close_previous after insert on public.client_interactions
  for each row execute function public.interactions_after_insert();

-- ------------------------------------------------------- 10) droits (RLS)
-- Les policies existantes (« le client voit ses lignes, le gérant voit tout »)
-- restent en place. S'y ajoutent les droits de l'équipe, limités aux clients
-- de sa portée. (select …) : la portée est évaluée une fois par requête.
alter table public.app_settings        enable row level security;
alter table public.audit_log           enable row level security;
alter table public.clients             enable row level security;
alter table public.remittances         enable row level security;
alter table public.client_interactions enable row level security;

-- Paramètres : lus par l'équipe, modifiés par le gérant
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings for select to authenticated
  using ((select public.is_staff()));
drop policy if exists app_settings_update on public.app_settings;
create policy app_settings_update on public.app_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Journal : lu par le gérant ; aucune policy d'écriture
drop policy if exists audit_log_read on public.audit_log;
create policy audit_log_read on public.audit_log for select to authenticated
  using ((select public.is_admin()));

-- Reversements : lus par le gérant ; créés par create_remittance()
drop policy if exists remittances_read on public.remittances;
create policy remittances_read on public.remittances for select to authenticated
  using ((select public.is_admin()));

-- Clients : l'équipe dans sa portée. Le client en ligne n'a pas d'accès direct
-- à sa fiche (elle porte les notes internes) : il la lit par my_client_file().
drop policy if exists clients_select_self on public.clients;
drop policy if exists clients_select_staff on public.clients;
create policy clients_select_staff on public.clients for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and agent_id = (select auth.uid())));
drop policy if exists clients_insert_staff on public.clients;
create policy clients_insert_staff on public.clients for insert to authenticated
  with check ((select public.is_staff()));
drop policy if exists clients_update_staff on public.clients;
create policy clients_update_staff on public.clients for update to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and agent_id = (select auth.uid())))
  with check ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and agent_id = (select auth.uid())));
drop policy if exists clients_delete_admin on public.clients;
create policy clients_delete_admin on public.clients for delete to authenticated
  using ((select public.is_admin()));

-- Relances : lues et ajoutées par l'équipe dans sa portée ; corrigées par leur
-- auteur ou le gérant ; supprimées par le gérant. Solder le rappel d'un
-- collègue passe par complete_follow_up().
drop policy if exists interactions_select_staff on public.client_interactions;
create policy interactions_select_staff on public.client_interactions for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists interactions_insert_staff on public.client_interactions;
create policy interactions_insert_staff on public.client_interactions for insert to authenticated
  with check ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists interactions_update_author on public.client_interactions;
create policy interactions_update_author on public.client_interactions for update to authenticated
  using ((select public.is_admin())
         or (created_by = (select auth.uid())
             and ((select public.staff_scope()) = 'all'
                  or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)))))
  with check ((select public.is_admin())
              or (created_by = (select auth.uid())
                  and ((select public.staff_scope()) = 'all'
                       or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)))));
drop policy if exists interactions_delete_admin on public.client_interactions;
create policy interactions_delete_admin on public.client_interactions for delete to authenticated
  using ((select public.is_admin()));

-- Véhicules : lus, ajoutés et corrigés par l'équipe (suppression : gérant)
drop policy if exists vehicles_staff_select on public.vehicles;
create policy vehicles_staff_select on public.vehicles for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists vehicles_staff_insert on public.vehicles;
create policy vehicles_staff_insert on public.vehicles for insert to authenticated
  with check ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists vehicles_staff_update on public.vehicles;
create policy vehicles_staff_update on public.vehicles for update to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)))
  with check ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));

-- Contrats et paiements : LECTURE seule pour l'équipe. L'émission passe par
-- l'Edge Function guichet-vente (prix relu dans la grille), les autres
-- opérations par les RPC de la section 11.
drop policy if exists contracts_staff_select on public.contracts;
create policy contracts_staff_select on public.contracts for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists payments_staff_select on public.payments;
create policy payments_staff_select on public.payments for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));

-- Sinistres : déclarés et suivis par l'équipe (suppression : gérant)
drop policy if exists claims_staff_select on public.claims;
create policy claims_staff_select on public.claims for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists claims_staff_insert on public.claims;
create policy claims_staff_insert on public.claims for insert to authenticated
  with check ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
drop policy if exists claims_staff_update on public.claims;
create policy claims_staff_update on public.claims for update to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)))
  with check ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));

-- Fichiers : l'équipe lit les pièces des clients de sa portée (cartes grises,
-- preuves de sinistre, PDF de contrats) et dépose des pièces dans leur
-- dossier. Le dossier d'un client du guichet porte l'identifiant de sa fiche ;
-- s'il ouvre un compte plus tard, il continue de lire ce dossier.
drop policy if exists "staff_files_read" on storage.objects;
create policy "staff_files_read" on storage.objects for select to authenticated
  using (bucket_id in ('documents', 'claims', 'contracts')
         and ((select public.staff_scope()) = 'all'
              or ((select public.staff_scope()) = 'own' and public.can_access_folder((storage.foldername(name))[1]))));
drop policy if exists "staff_files_insert" on storage.objects;
create policy "staff_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('documents', 'claims')
              and public.can_access_folder((storage.foldername(name))[1]));
drop policy if exists "own_client_files_read" on storage.objects;
create policy "own_client_files_read" on storage.objects for select to authenticated
  using (bucket_id in ('documents', 'claims', 'contracts')
         and (storage.foldername(name))[1] = (select public.my_client_id())::text);

-- ------------------------------------------------- 11) opérations métier (RPC)
-- Toutes vérifient le rôle et la portée, et laissent une trace au journal
-- (par elles-mêmes ou par les triggers de la section 12).
-- Erreurs : 42501 = droit insuffisant, P0001 = demande refusée (message à
-- afficher tel quel).

-- Fiche du client en ligne connecté, sans les données internes de l'agence
-- (notes, gestionnaire, origine, consigne « ne pas relancer »).
create or replace function public.my_client_file()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'civility', c.civility, 'last_name', c.last_name,
    'first_name', c.first_name, 'company_name', c.company_name, 'full_name', c.full_name,
    'phone', c.phone, 'phone2', c.phone2, 'whatsapp', c.whatsapp, 'email', c.email,
    'commune', c.commune, 'address', c.address, 'id_type', c.id_type, 'id_number', c.id_number,
    'profession', c.profession, 'rccm', c.rccm, 'ncc', c.ncc,
    'created_at', c.created_at, 'updated_at', c.updated_at)
  from public.clients c
  where c.user_id = auth.uid();
$$;

-- Annuaire de l'équipe (noms des vendeurs, gestionnaires, auteurs)
create or replace function public.staff_directory()
returns table (id uuid, full_name text, role public.user_role, is_active boolean, phone text, email text)
language sql stable security definer set search_path = public as $$
  select u.id, u.full_name, u.role, u.is_active, u.phone, u.email
  from public.users u
  where u.role in ('agent', 'admin') and public.is_staff()
  order by u.role desc, u.full_name;
$$;

-- Équipe : donner un rôle à un compte existant, le désactiver ou le réactiver.
-- p_role ou p_active nul = inchangé. Les garde-fous (ne pas se rétrograder,
-- garder un gérant actif) sont dans protect_user_privileged_columns().
create or replace function public.set_staff(p_email text, p_role public.user_role default null, p_active boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  u public.users%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  select * into u from public.users where lower(email) = lower(btrim(coalesce(p_email, ''))) for update;
  if not found then
    raise exception 'Aucun compte n''existe avec cette adresse e-mail. La personne doit d''abord créer son compte.'
      using errcode = 'P0001';
  end if;
  update public.users
     set role = coalesce(p_role, role), is_active = coalesce(p_active, is_active)
   where id = u.id
  returning * into u;
  return jsonb_build_object('id', u.id, 'full_name', u.full_name, 'role', u.role,
                            'is_active', u.is_active, 'phone', u.phone, 'email', u.email);
end $$;

-- Événements sans écriture en base (connexion, export, impression…)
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
  select * into u from public.users where id = uid;
  if not found or u.role not in ('agent', 'admin') then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if v_action not in ('connexion', 'deconnexion', 'export', 'impression', 'verrouillage') then
    raise exception 'Événement inconnu' using errcode = 'P0001';
  end if;
  if not u.is_active then
    -- Compte désactivé : seule la tentative de connexion laisse une trace
    if v_action <> 'connexion' then
      return;
    end if;
    v_action := 'connexion_refusee';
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

-- Renouvellement perdu (le client ne renouvelle pas). p_reason nul ou vide :
-- annule la décision. Les rappels en attente sur ce contrat sont soldés.
create or replace function public.mark_contract_lost(p_contract uuid, p_reason text)
returns public.contracts language plpgsql security definer set search_path = public as $$
declare
  k public.contracts%rowtype;
  v_reason text := public.clean_line(p_reason);
begin
  if not public.is_staff() then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  select * into k from public.contracts where id = p_contract for update;
  if not found or not public.can_access_client(k.client_id) then
    raise exception 'Contrat introuvable' using errcode = 'P0001';
  end if;
  if v_reason is null then
    update public.contracts set lost_at = null, lost_reason = null where id = k.id returning * into k;
    return k;
  end if;
  if char_length(v_reason) > 120 then
    raise exception 'Motif trop long (120 caractères au plus)' using errcode = 'P0001';
  end if;
  if k.status = 'cancelled' then
    raise exception 'Ce contrat est annulé' using errcode = 'P0001';
  end if;
  update public.contracts set lost_at = now(), lost_reason = v_reason where id = k.id returning * into k;
  update public.client_interactions set done_at = now()
  where contract_id = k.id and follow_up_at is not null and done_at is null;
  return k;
end $$;

-- Annulation d'un contrat (gérant, motif obligatoire). p_refunded : la prime a
-- été remboursée au client, le paiement passe à « refunded ». Un contrat déjà
-- reversé à la compagnie ne s'annule plus ici.
create or replace function public.cancel_contract(p_contract uuid, p_reason text, p_refunded boolean default false)
returns public.contracts language plpgsql security definer set search_path = public as $$
declare
  k public.contracts%rowtype;
  v_reason text := public.clean_line(p_reason);
begin
  if not public.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  select * into k from public.contracts where id = p_contract for update;
  if not found then
    raise exception 'Contrat introuvable' using errcode = 'P0001';
  end if;
  if k.status = 'cancelled' then
    raise exception 'Ce contrat est déjà annulé' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 4 then
    raise exception 'Indiquez le motif de l''annulation' using errcode = 'P0001';
  end if;
  if char_length(v_reason) > 200 then
    raise exception 'Motif trop long (200 caractères au plus)' using errcode = 'P0001';
  end if;
  if k.remittance_id is not null then
    raise exception 'Ce contrat figure dans un reversement déjà enregistré : il ne peut plus être annulé ici'
      using errcode = 'P0001';
  end if;
  update public.contracts set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason
   where id = k.id returning * into k;
  if coalesce(p_refunded, false) then
    update public.payments set status = 'refunded' where contract_id = k.id and status = 'success';
  end if;
  return k;
end $$;

-- Numéro de police et numéro d'attestation de la compagnie, complétés après la
-- vente. Paramètre nul = inchangé ; chaîne vide = effacé.
create or replace function public.set_contract_refs(p_contract uuid, p_policy text, p_attestation text)
returns public.contracts language plpgsql security definer set search_path = public as $$
declare
  k public.contracts%rowtype;
  v_policy text := public.clean_line(p_policy);
  v_attestation text := public.clean_line(p_attestation);
begin
  if not public.is_staff() then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  select * into k from public.contracts where id = p_contract for update;
  if not found or not public.can_access_client(k.client_id) then
    raise exception 'Contrat introuvable' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_policy, '')) > 60 then
    raise exception 'Numéro de police trop long (60 caractères au plus)' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_attestation, '')) > 60 then
    raise exception 'Numéro d''attestation trop long (60 caractères au plus)' using errcode = 'P0001';
  end if;
  update public.contracts
     set policy_number = case when p_policy is null then policy_number else v_policy end,
         attestation_number = case when p_attestation is null then attestation_number else v_attestation end
   where id = k.id
  returning * into k;
  return k;
end $$;

-- Solder (ou rouvrir) un rappel, y compris celui d'un collègue
create or replace function public.complete_follow_up(p_interaction uuid, p_done boolean default true)
returns public.client_interactions language plpgsql security definer set search_path = public as $$
declare
  i public.client_interactions%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  select * into i from public.client_interactions where id = p_interaction for update;
  if not found or not public.can_access_client(i.client_id) then
    raise exception 'Rappel introuvable' using errcode = 'P0001';
  end if;
  update public.client_interactions
     set done_at = case when coalesce(p_done, true) then coalesce(done_at, now()) else null end
   where id = i.id
  returning * into i;
  return i;
end $$;

-- Fusion de deux fiches du même client (doublon du guichet, ou client du
-- guichet qui a ensuite créé un compte en ligne). p_keep reçoit les véhicules,
-- contrats, paiements, sinistres et relances de p_drop, puis p_drop disparaît.
-- Si p_keep n'a pas de compte en ligne, elle reprend celui de p_drop : le
-- client retrouve alors tous ses contrats dans son espace.
create or replace function public.merge_clients(p_keep uuid, p_drop uuid)
returns public.clients language plpgsql security definer set search_path = public as $$
declare
  k public.clients%rowtype;
  d public.clients%rowtype;
  n_vehicles int;
  n_contracts int;
  n_payments int;
  n_claims int;
  n_contacts int;
begin
  if not public.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  if p_keep is null or p_drop is null or p_keep = p_drop then
    raise exception 'Choisissez deux fiches différentes' using errcode = 'P0001';
  end if;
  -- Verrouillage dans un ordre fixe : deux fusions croisées ne se bloquent pas
  perform 1 from public.clients where id in (p_keep, p_drop) order by id for update;
  select * into k from public.clients where id = p_keep;
  if not found then
    raise exception 'Fiche à conserver introuvable' using errcode = 'P0001';
  end if;
  select * into d from public.clients where id = p_drop;
  if not found then
    raise exception 'Fiche à fusionner introuvable' using errcode = 'P0001';
  end if;
  if k.user_id is not null and d.user_id is not null then
    raise exception 'Les deux fiches ont un compte en ligne : fusion impossible' using errcode = 'P0001';
  end if;

  update public.vehicles set client_id = p_keep where client_id = p_drop;
  get diagnostics n_vehicles = row_count;
  update public.contracts set client_id = p_keep where client_id = p_drop;
  get diagnostics n_contracts = row_count;
  update public.payments set client_id = p_keep where client_id = p_drop;
  get diagnostics n_payments = row_count;
  update public.claims set client_id = p_keep where client_id = p_drop;
  get diagnostics n_claims = row_count;
  update public.client_interactions set client_id = p_keep where client_id = p_drop;
  get diagnostics n_contacts = row_count;

  if d.user_id is not null then
    update public.clients set user_id = null where id = p_drop;
  end if;
  -- La fiche conservée garde ses données ; ses champs vides reprennent ceux de l'autre
  update public.clients set
    user_id    = coalesce(k.user_id, d.user_id),
    civility   = coalesce(k.civility, d.civility),
    phone      = coalesce(k.phone, d.phone),
    phone2     = coalesce(k.phone2, d.phone2,
                          case when k.phone is not null and d.phone is distinct from k.phone then d.phone end),
    whatsapp   = coalesce(k.whatsapp, d.whatsapp),
    email      = coalesce(k.email, d.email),
    commune    = coalesce(k.commune, d.commune),
    address    = coalesce(k.address, d.address),
    id_type    = case when k.id_number is null then coalesce(d.id_type, k.id_type) else k.id_type end,
    id_number  = coalesce(k.id_number, d.id_number),
    profession = coalesce(k.profession, d.profession),
    rccm       = coalesce(k.rccm, d.rccm),
    ncc        = coalesce(k.ncc, d.ncc),
    agent_id   = coalesce(k.agent_id, d.agent_id),
    source     = coalesce(k.source, d.source),
    notes      = left(concat_ws(E'\n', k.notes, d.notes), 2000)
  where id = p_keep;
  delete from public.clients where id = p_drop;

  perform public.audit_write('clients_fusionnes', 'client', p_keep::text, jsonb_build_object(
    'conserve', k.full_name, 'fusionne', d.full_name, 'vehicules', n_vehicles, 'contrats', n_contracts,
    'paiements', n_payments, 'sinistres', n_claims, 'contacts', n_contacts,
    'compte_en_ligne_repris', k.user_id is null and d.user_id is not null));

  select * into k from public.clients where id = p_keep;
  return k;
end $$;

-- Reversement à la compagnie des contrats émis sur une période et pas encore
-- reversés (hors contrats annulés, en attente ou repris). Commission par
-- contrat = arrondi(prime nette × taux) ; montant = primes TTC − commission.
-- Les contrats retenus sont verrouillés : deux reversements simultanés ne
-- prennent jamais le même contrat.
create or replace function public.create_remittance(
  p_start date, p_end date, p_method text, p_reference text,
  p_paid_at date default null, p_note text default null)
returns public.remittances language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Africa/Abidjan')::date;
  v_paid date := coalesce(p_paid_at, (now() at time zone 'Africa/Abidjan')::date);
  v_ref text := public.clean_line(p_reference);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_rate numeric;
  v_ids uuid[];
  v_count int;
  v_premiums numeric;
  v_commission numeric;
  r public.remittances%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_start > p_end then
    raise exception 'Période incorrecte' using errcode = 'P0001';
  end if;
  if p_end > v_today then
    raise exception 'La période ne peut pas dépasser aujourd''hui' using errcode = 'P0001';
  end if;
  if v_paid > v_today then
    raise exception 'La date du reversement ne peut pas être future' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('virement', 'cheque', 'especes', 'mobile') then
    raise exception 'Choisissez le mode de reversement' using errcode = 'P0001';
  end if;
  if v_ref is null then
    raise exception 'Indiquez la référence du reversement (numéro de virement, de chèque ou de bordereau)'
      using errcode = 'P0001';
  end if;
  if char_length(v_ref) > 80 then
    raise exception 'Référence trop longue (80 caractères au plus)' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'Note trop longue (500 caractères au plus)' using errcode = 'P0001';
  end if;

  select s.commission_rate into v_rate from public.app_settings s where s.id;
  v_rate := coalesce(v_rate, 0.10);

  select array_agg(x.id), count(*), coalesce(sum(x.premium), 0), coalesce(sum(round(x.nette * v_rate)), 0)
    into v_ids, v_count, v_premiums, v_commission
  from (
    select c.id, c.premium,
           case when (c.tariff_detail->'rows'->>'nette') ~ '^[0-9]+(\.[0-9]+)?$'
                then (c.tariff_detail->'rows'->>'nette')::numeric else c.premium end as nette
    from public.contracts c
    where c.status in ('active', 'expired')
      and c.channel <> 'reprise'
      and c.remittance_id is null
      and (c.created_at at time zone 'Africa/Abidjan')::date between p_start and p_end
    for update of c
  ) x;

  if coalesce(v_count, 0) = 0 then
    raise exception 'Aucun contrat à reverser sur cette période' using errcode = 'P0001';
  end if;

  insert into public.remittances (reference, period_start, period_end, contracts_count, premiums,
                                  commission, amount, commission_rate, method, paid_at, note, created_by)
  values (v_ref, p_start, p_end, v_count, v_premiums, v_commission, v_premiums - v_commission,
          v_rate, p_method, v_paid, v_note, auth.uid())
  returning * into r;
  update public.contracts set remittance_id = r.id where id = any (v_ids);
  return r;
end $$;

-- ------------------------------------------- 12) journalisation automatique
-- Chaque écriture sensible laisse une ligne au journal, quel que soit le
-- chemin (application, RPC, Edge Function, SQL editor). L'auteur est le compte
-- connecté ; pour une écriture du serveur, le vendeur ou l'encaisseur indiqué
-- sur la ligne ; à défaut « Système ».

-- Clients : création, modification, suppression. Les écritures faites par le
-- serveur à l'intérieur d'une autre opération (inscription en ligne, recopie
-- du profil) ne sont pas journalisées : le journal ne se remplit pas depuis
-- le formulaire d'inscription.
create or replace function public.audit_clients()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_fields text[];
  v_detail jsonb;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.audit_write('client_cree', 'client', new.id::text,
      jsonb_build_object('nom', new.full_name, 'origine', new.origin));
  elsif tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_fields
    from jsonb_each(to_jsonb(new)) n
    where n.key <> 'updated_at' and n.value is distinct from (to_jsonb(old) -> n.key);
    if v_fields is not null then
      v_detail := jsonb_build_object('nom', new.full_name, 'champs', to_jsonb(v_fields));
      if new.agent_id is distinct from old.agent_id then
        v_detail := v_detail || jsonb_build_object('gestionnaire_avant', old.agent_id, 'gestionnaire_apres', new.agent_id);
      end if;
      perform public.audit_write('client_modifie', 'client', new.id::text, v_detail);
    end if;
  else
    perform public.audit_write('client_supprime', 'client', old.id::text,
      jsonb_build_object('nom', old.full_name, 'telephone', old.phone));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.clients;
create trigger audit_row after insert or update or delete on public.clients
  for each row execute function public.audit_clients();

-- Véhicules : uniquement les écritures de l'équipe (les caractéristiques d'un
-- véhicule fixent le tarif)
create or replace function public.audit_vehicles()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_fields text[];
begin
  if auth.uid() is null or pg_trigger_depth() > 1 or not public.is_staff() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.audit_write('vehicule_cree', 'vehicle', new.id::text, jsonb_build_object(
      'immat', new.plate, 'vehicule', new.brand || ' ' || new.model, 'categorie', new.tariff_category,
      'client', (select c.full_name from public.clients c where c.id = new.client_id)));
  elsif tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_fields
    from jsonb_each(to_jsonb(new)) n
    where n.key <> 'updated_at' and n.value is distinct from (to_jsonb(old) -> n.key);
    if v_fields is not null then
      perform public.audit_write('vehicule_modifie', 'vehicle', new.id::text,
        jsonb_build_object('immat', new.plate, 'champs', to_jsonb(v_fields)));
    end if;
  else
    perform public.audit_write('vehicule_supprime', 'vehicle', old.id::text,
      jsonb_build_object('immat', old.plate, 'vehicule', old.brand || ' ' || old.model));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.vehicles;
create trigger audit_row after insert or update or delete on public.vehicles
  for each row execute function public.audit_vehicles();

-- Contrats : émission, reprise, annulation, perte, numéros de la compagnie et
-- toute correction d'un élément du contrat (prime, dates, véhicule, client…).
-- L'expiration automatique à l'échéance n'est pas journalisée.
create or replace function public.audit_contracts()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_fields text[] := '{}';
begin
  if tg_op = 'INSERT' then
    perform public.audit_write(
      case when new.channel = 'reprise' then 'contrat_repris' else 'contrat_emis' end,
      'contract', new.id::text,
      jsonb_build_object(
        'contrat', new.contract_number,
        'client', (select c.full_name from public.clients c where c.id = new.client_id),
        'immat', (select v.plate from public.vehicles v where v.id = new.vehicle_id),
        'mois', new.duration_months, 'montant', new.premium, 'canal', new.channel,
        'effet', new.start_date, 'echeance', new.end_date,
        'renouvellement', new.renewed_from is not null),
      new.sold_by);
    -- La relance a abouti : les rappels en attente de ce client sont soldés
    if new.channel <> 'reprise' and new.client_id is not null then
      update public.client_interactions set done_at = now()
      where client_id = new.client_id and follow_up_at is not null and done_at is null;
    end if;
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform public.audit_write('contrat_supprime', 'contract', old.id::text,
      jsonb_build_object('contrat', old.contract_number, 'montant', old.premium, 'canal', old.channel));
    return null;
  end if;

  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform public.audit_write('contrat_annule', 'contract', new.id::text,
      jsonb_build_object('contrat', new.contract_number, 'motif', new.cancel_reason, 'montant', new.premium));
  elsif new.status is distinct from old.status and not (old.status = 'active' and new.status = 'expired') then
    v_fields := v_fields || 'status'::text;
  end if;
  if new.lost_at is not null and old.lost_at is null then
    perform public.audit_write('contrat_perdu', 'contract', new.id::text,
      jsonb_build_object('contrat', new.contract_number, 'motif', new.lost_reason));
  elsif new.lost_at is null and old.lost_at is not null then
    perform public.audit_write('contrat_perte_annulee', 'contract', new.id::text,
      jsonb_build_object('contrat', new.contract_number));
  end if;
  if new.policy_number is distinct from old.policy_number
     or new.attestation_number is distinct from old.attestation_number then
    perform public.audit_write('contrat_references', 'contract', new.id::text,
      jsonb_build_object('contrat', new.contract_number, 'police', new.policy_number,
                         'attestation', new.attestation_number));
  end if;

  if new.premium is distinct from old.premium then v_fields := v_fields || 'premium'::text; end if;
  if new.start_date is distinct from old.start_date then v_fields := v_fields || 'start_date'::text; end if;
  if new.end_date is distinct from old.end_date then v_fields := v_fields || 'end_date'::text; end if;
  if new.duration_months is distinct from old.duration_months then v_fields := v_fields || 'duration_months'::text; end if;
  if new.vehicle_id is distinct from old.vehicle_id then v_fields := v_fields || 'vehicle_id'::text; end if;
  if new.client_id is distinct from old.client_id then v_fields := v_fields || 'client_id'::text; end if;
  if new.channel is distinct from old.channel then v_fields := v_fields || 'channel'::text; end if;
  if new.sold_by is distinct from old.sold_by then v_fields := v_fields || 'sold_by'::text; end if;
  if new.contract_number is distinct from old.contract_number then v_fields := v_fields || 'contract_number'::text; end if;
  if new.verify_token is distinct from old.verify_token then v_fields := v_fields || 'verify_token'::text; end if;
  if new.tariff_detail is distinct from old.tariff_detail then v_fields := v_fields || 'tariff_detail'::text; end if;
  -- Reversement : le rattachement fait par create_remittance() est déjà tracé
  -- par « reversement_cree » ; tout autre changement est journalisé.
  if new.remittance_id is distinct from old.remittance_id
     and not (old.remittance_id is null and exists (
       select 1 from public.remittances r where r.id = new.remittance_id and r.created_at = now())) then
    v_fields := v_fields || 'remittance_id'::text;
  end if;
  if cardinality(v_fields) > 0 then
    perform public.audit_write('contrat_modifie', 'contract', new.id::text, jsonb_build_object(
      'contrat', new.contract_number, 'champs', to_jsonb(v_fields),
      'avant', jsonb_build_object('status', old.status, 'premium', old.premium, 'start_date', old.start_date,
                                  'end_date', old.end_date, 'client_id', old.client_id, 'vehicle_id', old.vehicle_id,
                                  'remittance_id', old.remittance_id),
      'apres', jsonb_build_object('status', new.status, 'premium', new.premium, 'start_date', new.start_date,
                                  'end_date', new.end_date, 'client_id', new.client_id, 'vehicle_id', new.vehicle_id,
                                  'remittance_id', new.remittance_id)));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.contracts;
create trigger audit_row after insert or update or delete on public.contracts
  for each row execute function public.audit_contracts();

-- Paiements : encaissement (au guichet ou confirmé en ligne), correction,
-- suppression. Les tentatives de paiement en ligne non abouties ne sont pas
-- journalisées (elles rempliraient le journal depuis l'extérieur).
create or replace function public.audit_payments()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'success' then
      perform public.audit_write('paiement_supprime', 'payment', old.id::text,
        jsonb_build_object('montant', old.amount, 'mode', coalesce(old.method, old.provider::text),
                           'reference', old.reference, 'canal', old.channel),
        old.received_by);
    end if;
    return null;
  end if;
  if new.status = 'success' and (tg_op = 'INSERT' or old.status is distinct from 'success') then
    perform public.audit_write('paiement_encaisse', 'payment', new.id::text,
      jsonb_build_object('montant', new.amount, 'mode', coalesce(new.method, new.provider::text),
                         'reference', new.reference, 'canal', new.channel, 'transaction', new.transaction_id,
                         'client', (select c.full_name from public.clients c where c.id = new.client_id)),
      new.received_by);
  elsif tg_op = 'UPDATE' and old.status = 'success' and new.status is distinct from old.status then
    perform public.audit_write('paiement_modifie', 'payment', new.id::text,
      jsonb_build_object('montant', new.amount, 'statut_avant', old.status, 'statut_apres', new.status));
  end if;
  if tg_op = 'UPDATE' and new.amount is distinct from old.amount
     and (old.status = 'success' or new.status = 'success') then
    perform public.audit_write('paiement_modifie', 'payment', new.id::text,
      jsonb_build_object('montant_avant', old.amount, 'montant_apres', new.amount));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.payments;
create trigger audit_row after insert or update or delete on public.payments
  for each row execute function public.audit_payments();

-- Reversements
create or replace function public.audit_remittances()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit_write('reversement_cree', 'remittance', new.id::text,
      jsonb_build_object('reference', new.reference, 'du', new.period_start, 'au', new.period_end,
                         'contrats', new.contracts_count, 'primes', new.premiums, 'commission', new.commission,
                         'montant', new.amount, 'mode', new.method),
      new.created_by);
  elsif tg_op = 'DELETE' then
    perform public.audit_write('reversement_supprime', 'remittance', old.id::text,
      jsonb_build_object('reference', old.reference, 'contrats', old.contracts_count, 'montant', old.amount));
  else
    perform public.audit_write('reversement_modifie', 'remittance', new.id::text,
      jsonb_build_object('reference', new.reference, 'montant_avant', old.amount, 'montant_apres', new.amount));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.remittances;
create trigger audit_row after insert or update or delete on public.remittances
  for each row execute function public.audit_remittances();

-- Paramètres de l'agence
create or replace function public.audit_settings()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_fields text[];
begin
  select array_agg(n.key order by n.key) into v_fields
  from jsonb_each(to_jsonb(new)) n
  where n.key not in ('updated_at', 'updated_by') and n.value is distinct from (to_jsonb(old) -> n.key);
  if v_fields is not null then
    perform public.audit_write('parametres_modifies', 'settings', null, jsonb_build_object('champs', to_jsonb(v_fields)));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.app_settings;
create trigger audit_row after update on public.app_settings
  for each row execute function public.audit_settings();

-- Sinistres : déclaration enregistrée par l'équipe, changements de statut
create or replace function public.audit_claims()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.declared_by is not null then
      perform public.audit_write('sinistre_declare', 'claim', new.id::text,
        jsonb_build_object('type', new.type,
                           'client', (select c.full_name from public.clients c where c.id = new.client_id)),
        new.declared_by);
    end if;
  elsif new.status is distinct from old.status then
    perform public.audit_write('sinistre_statut', 'claim', new.id::text,
      jsonb_build_object('type', new.type, 'avant', old.status, 'apres', new.status));
  end if;
  return null;
end $$;

drop trigger if exists audit_row on public.claims;
create trigger audit_row after insert or update on public.claims
  for each row execute function public.audit_claims();

-- ------------------------------------------- 13) statistiques, notifications
-- Tableau de bord : « clients » compte les fiches du portefeuille (clients du
-- guichet compris), plus seulement les comptes en ligne.
create or replace function public.admin_dashboard_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'clients',       (select count(*) from public.clients),
    'contracts',     (select count(*) from public.contracts),
    'active',        (select count(*) from public.contracts where status = 'active'),
    'expiring',      (select count(*) from public.contracts where status = 'active' and end_date <= current_date + 30 and end_date >= current_date),
    'claims',        (select count(*) from public.claims),
    'revenue_all',   (select coalesce(sum(amount),0) from public.payments where status = 'success'),
    'revenue_month', (select coalesce(sum(amount),0) from public.payments where status = 'success' and date_trunc('month', paid_at) = date_trunc('month', now())),
    'revenue_day',   (select coalesce(sum(amount),0) from public.payments where status = 'success' and paid_at::date = current_date),
    -- part des clients inscrits qui ont souscrit au moins un contrat (en %)
    'conversion',    (select coalesce(round(100.0 * count(*) filter (where exists (
                        select 1 from public.contracts c where c.user_id = u.id and c.status <> 'cancelled'))
                        / nullif(count(*), 0)), 0)
                      from public.users u where u.role = 'client')
  ) where public.is_admin();
$$;

-- Espace agent (parrainage) : inchangé, mais fermé aux comptes désactivés
create or replace function public.agent_stats()
returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id),
  referred as (
    select u.id, u.full_name, u.email, u.created_at
    from public.users u, me
    where u.referred_by = me.id
  ),
  sales as (
    select c.id, c.premium, c.tariff_detail, c.company_id, c.created_at, c.coverage_name, c.user_id
    from public.contracts c
    where c.user_id in (select id from referred) and c.status in ('active', 'expired')
  )
  select jsonb_build_object(
    'referral_code', (select referral_code from public.users, me where public.users.id = me.id),
    'clients', coalesce((select count(*) from referred), 0),
    'sales', coalesce((select count(*) from sales), 0),
    'revenue', coalesce((select sum(premium) from sales), 0),
    -- Commission sur la prime nette de la fiche (les taxes ne sont pas commissionnées)
    'commission', coalesce((
      select round(sum(coalesce((s.tariff_detail->'rows'->>'nette')::numeric, s.premium) * coalesce(ic.commission_rate, 0.10)))
      from sales s left join public.insurance_companies ic on ic.id = s.company_id
    ), 0),
    'clients_list', coalesce((
      select jsonb_agg(jsonb_build_object('name', full_name, 'email', email, 'joined_at', created_at) order by created_at desc)
      from referred
    ), '[]'::jsonb)
  )
  where public.is_staff();
$$;

-- Notifications dans l'application : seulement pour un client qui a un compte
create or replace function public.notify_claim_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then
    return new;
  end if;
  if (TG_OP = 'INSERT') then
    insert into public.notifications (user_id, title, body, icon, category, data)
    values (new.user_id, 'Sinistre déclaré',
            'Votre dossier de sinistre a bien été enregistré.', 'warning', 'claim_created',
            jsonb_build_object('claimId', new.id));
  elsif (TG_OP = 'UPDATE' and new.status is distinct from old.status) then
    insert into public.notifications (user_id, title, body, icon, category, data)
    values (new.user_id, 'Sinistre mis à jour',
            'Statut : ' || new.status || '.', 'warning', 'claim_update',
            jsonb_build_object('claimId', new.id, 'status', new.status));
  end if;
  return new;
end $$;

-- Rappels d'échéance dans l'application : contrats d'un client qui a un compte,
-- non perdus, et qui accepte d'être relancé. end_date est le dernier jour de
-- garantie : « 0 jour » = le contrat expire ce soir.
create or replace function public.notify_expiring()
returns int language plpgsql security definer set search_path = public as $$
declare r record; thr int; cat text; n int := 0;
begin
  for r in
    select c.id, c.user_id, c.contract_number, (c.end_date - current_date) as days
    from public.contracts c
    left join public.clients cl on cl.id = c.client_id
    where c.status = 'active' and c.end_date >= current_date and c.end_date <= current_date + 30
      and c.user_id is not null and c.lost_at is null and not coalesce(cl.no_reminder, false)
  loop
    thr := case when r.days <= 1 then 1 when r.days <= 7 then 7 when r.days <= 15 then 15 else 30 end;
    cat := 'expiring_' || thr;
    if not exists (
      select 1 from public.notifications
      where user_id = r.user_id and category = cat and (data->>'contractId') = r.id::text
    ) then
      insert into public.notifications (user_id, title, body, icon, category, data)
      values (r.user_id, 'Contrat bientôt expiré',
              case when r.days = 0 then 'Votre contrat ' || r.contract_number || ' expire aujourd''hui.'
                   else 'Votre contrat ' || r.contract_number || ' expire dans ' || r.days || ' jours.' end,
              'clock', cat, jsonb_build_object('contractId', r.id, 'days', r.days));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ 14) privilèges
-- Supabase donne par défaut tous les droits à anon et authenticated sur les
-- objets de public : on ne laisse que le nécessaire, la RLS fait le reste.
revoke all on public.app_settings, public.audit_log, public.clients,
              public.remittances, public.client_interactions from anon, authenticated;
grant select, update on public.app_settings to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.client_interactions to authenticated;
grant select on public.remittances to authenticated;
grant select on public.audit_log to authenticated;

-- Journal : même le service_role des Edge Functions ne peut que le lire
revoke all on public.audit_log from service_role;
grant select on public.audit_log to service_role;
do $$
declare
  s text := pg_get_serial_sequence('public.audit_log', 'id');
begin
  if s is not null then
    execute format('revoke all on sequence %s from anon, authenticated, service_role', s);
  end if;
end $$;

-- Fonctions internes (triggers, aides) : jamais appelables par l'API
revoke execute on function public.clean_line(text) from public, anon, authenticated;
revoke execute on function public.normalize_phone(text) from public, anon, authenticated;
revoke execute on function public.app_settings_before_update() from public, anon, authenticated;
revoke execute on function public.audit_write(text, text, text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.audit_log_immutable() from public, anon, authenticated;
revoke execute on function public.clients_before_write() from public, anon, authenticated;
revoke execute on function public.clients_before_delete() from public, anon, authenticated;
revoke execute on function public.clients_after_user_link() from public, anon, authenticated;
revoke execute on function public.ensure_client_for_user(uuid) from public, anon, authenticated;
revoke execute on function public.users_after_insert_client() from public, anon, authenticated;
revoke execute on function public.users_after_update_sync() from public, anon, authenticated;
revoke execute on function public.link_client_row() from public, anon, authenticated;
revoke execute on function public.link_claim_row() from public, anon, authenticated;
revoke execute on function public.set_contract_dates() from public, anon, authenticated;
revoke execute on function public.interactions_before_write() from public, anon, authenticated;
revoke execute on function public.interactions_after_insert() from public, anon, authenticated;
revoke execute on function public.audit_clients() from public, anon, authenticated;
revoke execute on function public.audit_vehicles() from public, anon, authenticated;
revoke execute on function public.audit_contracts() from public, anon, authenticated;
revoke execute on function public.audit_payments() from public, anon, authenticated;
revoke execute on function public.audit_remittances() from public, anon, authenticated;
revoke execute on function public.audit_settings() from public, anon, authenticated;
revoke execute on function public.audit_claims() from public, anon, authenticated;
revoke execute on function public.protect_insured_vehicle() from public, anon, authenticated;
revoke execute on function public.protect_claim_columns() from public, anon, authenticated;
revoke execute on function public.protect_user_privileged_columns() from public, anon, authenticated;
revoke execute on function public.notify_claim_change() from public, anon, authenticated;
revoke execute on function public.notify_expiring() from public, anon, authenticated;

-- Fonctions de l'application : comptes connectés uniquement (chacune vérifie
-- ensuite le rôle et la portée)
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.staff_scope() from public, anon;
revoke execute on function public.can_access_client(uuid) from public, anon;
revoke execute on function public.can_access_folder(text) from public, anon;
revoke execute on function public.my_client_id() from public, anon;
revoke execute on function public.my_client_file() from public, anon;
revoke execute on function public.staff_directory() from public, anon;
revoke execute on function public.set_staff(text, public.user_role, boolean) from public, anon;
revoke execute on function public.log_event(text, jsonb) from public, anon;
revoke execute on function public.mark_contract_lost(uuid, text) from public, anon;
revoke execute on function public.cancel_contract(uuid, text, boolean) from public, anon;
revoke execute on function public.set_contract_refs(uuid, text, text) from public, anon;
revoke execute on function public.complete_follow_up(uuid, boolean) from public, anon;
revoke execute on function public.merge_clients(uuid, uuid) from public, anon;
revoke execute on function public.create_remittance(date, date, text, text, date, text) from public, anon;
revoke execute on function public.admin_dashboard_stats() from public, anon;
revoke execute on function public.agent_stats() from public, anon;

grant execute on function public.is_staff() to authenticated, service_role;
grant execute on function public.staff_scope() to authenticated, service_role;
grant execute on function public.can_access_client(uuid) to authenticated, service_role;
grant execute on function public.can_access_folder(text) to authenticated, service_role;
grant execute on function public.my_client_id() to authenticated, service_role;
grant execute on function public.my_client_file() to authenticated, service_role;
grant execute on function public.staff_directory() to authenticated, service_role;
grant execute on function public.set_staff(text, public.user_role, boolean) to authenticated, service_role;
grant execute on function public.log_event(text, jsonb) to authenticated, service_role;
grant execute on function public.mark_contract_lost(uuid, text) to authenticated, service_role;
grant execute on function public.cancel_contract(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.set_contract_refs(uuid, text, text) to authenticated, service_role;
grant execute on function public.complete_follow_up(uuid, boolean) to authenticated, service_role;
grant execute on function public.merge_clients(uuid, uuid) to authenticated, service_role;
grant execute on function public.create_remittance(date, date, text, text, date, text) to authenticated, service_role;

-- ------------------------------------------- 15) moyens de paiement du guichet
-- En dernier : une valeur ajoutée à un type énuméré ne peut pas être utilisée
-- dans la transaction qui l'ajoute. Rien d'autre dans cette migration ne cite
-- ces valeurs ; guichet-vente les écrit ensuite dans payments.provider.
alter type public.payment_provider add value if not exists 'especes';
alter type public.payment_provider add value if not exists 'cheque';
alter type public.payment_provider add value if not exists 'virement';

-- ----------------------------------------------------------------------------
-- Après cette migration :
--   · nommer le premier gérant (une fois, dans le SQL editor) :
--       update public.users set role = 'admin' where email = 'adresse@du-gerant.ci';
--     les suivants se gèrent depuis l'application (set_staff) ;
--   · déployer l'Edge Function guichet-vente (vente au guichet et reprise) ;
--   · expire_contracts() et expiry-reminders restent planifiés comme avant.
-- ----------------------------------------------------------------------------
