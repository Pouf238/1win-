-- ============================================================================
-- Amas Assurances — Migration 0014 : demandes des clients, e-mails, présentation
-- ============================================================================
--  Amas Assurances se présente comme une maison d'assurance. La compagnie
--  partenaire reste un réglage interne : son nom n'apparaît sur l'attestation
--  et sur la page de vérification que si l'agence l'active.
--
--   1) Présentation (company_on_docs, libellés)
--   2) Préférences du client : actualités, rappels de renouvellement
--   3) Réglages et modèles d'e-mail de l'agence ; consigne « pas d'e-mail »
--   4) Demandes des clients (client_requests) : « Aide et demandes »
--   5) Journal des e-mails (email_log) : écrit par le serveur uniquement
--   6) Jamais deux contrats sur la même période pour un même véhicule
--   7) Vérification publique d'une attestation
--   8) Coordonnées publiques de l'agence
--   9) Privilèges
--
--  Les e-mails partent des Edge Functions (envoi-email, expiry-reminders) :
--  l'adresse du destinataire est toujours relue ici, jamais reçue du navigateur.
--
--  Migration rejouable : chaque instruction peut être exécutée plusieurs fois.
-- ============================================================================

-- ------------------------------------------------------------ 1) présentation
alter table public.app_settings
  add column if not exists company_on_docs boolean not null default false;
comment on column public.app_settings.company_on_docs is 'Afficher le nom de la compagnie partenaire sur l''attestation et la page de vérification. Par défaut : non (le nom de l''agence seul).';
comment on column public.app_settings.company_name is 'Compagnie partenaire qui porte le risque. Réglage interne : affichée sur les documents seulement si company_on_docs.';

alter table public.app_settings alter column agency set default
  '{"name":"Amas Assurances","tagline":"Assurance automobile","phone":"","whatsapp":"","email":"","address":"","rccm":"","ncc":"","agrement":""}'::jsonb;
update public.app_settings
   set agency = jsonb_set(agency, '{tagline}', '"Assurance automobile"'::jsonb)
 where agency->>'tagline' = 'Courtage en assurances';

-- Une base qui a reçu la première version de la migration 0013 garde ses
-- anciens libellés : on les aligne (commentaires et messages d'erreur).
comment on table public.app_settings is 'Paramètres de l''agence (une seule ligne). Lecture : équipe. Modification : gérant.';
comment on column public.app_settings.agency is 'Agence : name, tagline, phone, whatsapp, email, address, rccm, ncc, agrement';
comment on column public.app_settings.commission_rate is 'Commission de l''agence, sur la prime nette (0 à 0,5)';
comment on table public.audit_log is 'Journal d''activité de l''agence. Lecture : gérant. Aucune écriture par l''API.';
comment on table public.clients is 'Portefeuille de l''agence : une fiche par client, avec ou sans compte en ligne';
comment on column public.clients.notes is 'Notes internes de l''agence (jamais montrées au client)';
comment on column public.remittances.commission is 'Commission de l''agence (somme des commissions par contrat, sur la prime nette)';
comment on table public.client_interactions is 'Relances, notes et contacts de l''agence avec un client';
do $$
declare
  r record;
begin
  for r in
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%équipe du cabinet%'
  loop
    execute replace(r.def, 'équipe du cabinet', 'équipe');
  end loop;
end $$;

-- ------------------------------------------------ 2) préférences du client
-- Le client règle ses préférences dans son espace. Elles vivent ici (et non
-- dans les métadonnées de connexion) pour que le serveur les respecte.
alter table public.users
  add column if not exists notify_news    boolean not null default true,
  add column if not exists notify_renewal boolean not null default true;
comment on column public.users.notify_email is 'E-mails sur ses contrats (confirmation, rappels, suivi de sinistre)';
comment on column public.users.notify_news is 'Informations et actualités de l''agence par e-mail';
comment on column public.users.notify_renewal is 'Rappels de renouvellement avant et après l''échéance';

-- Reprise des choix déjà faits dans l'espace client (anciennes versions du site)
update public.users u set notify_email = false
  from auth.users a
 where a.id = u.id and u.notify_email and a.raw_user_meta_data->'prefs'->>'email' = 'false';
update public.users u set notify_whatsapp = false
  from auth.users a
 where a.id = u.id and u.notify_whatsapp and a.raw_user_meta_data->'prefs'->>'whatsapp' = 'false';
update public.users u set notify_news = false
  from auth.users a
 where a.id = u.id and u.notify_news and a.raw_user_meta_data->'prefs'->>'news' = 'false';
update public.users u set notify_renewal = false
  from auth.users a
 where a.id = u.id and u.notify_renewal and a.raw_user_meta_data->'prefs'->>'autoRenew' = 'false';

-- Préférences des clients qui ont un compte, pour l'équipe (dans sa portée)
create or replace function public.client_prefs()
returns table (client_id uuid, email boolean, news boolean, renewal boolean, whatsapp boolean)
language sql stable security definer set search_path = public as $$
  select c.id, u.notify_email, u.notify_news, u.notify_renewal, u.notify_whatsapp
  from public.clients c
  join public.users u on u.id = c.user_id
  where public.staff_scope() = 'all'
     or (public.staff_scope() = 'own' and c.agent_id = auth.uid());
$$;

-- Rappels dans l'application : le client qui a coupé les rappels n'en reçoit plus
create or replace function public.notify_expiring()
returns int language plpgsql security definer set search_path = public as $$
declare r record; thr int; cat text; n int := 0;
begin
  for r in
    select c.id, c.user_id, c.contract_number, (c.end_date - current_date) as days
    from public.contracts c
    left join public.clients cl on cl.id = c.client_id
    join public.users u on u.id = c.user_id
    where c.status = 'active' and c.end_date >= current_date and c.end_date <= current_date + 30
      and c.lost_at is null and not coalesce(cl.no_reminder, false) and u.notify_renewal
      -- déjà renouvelé : un contrat du même véhicule prend la suite
      and not exists (select 1 from public.contracts n2
                       where n2.vehicle_id = c.vehicle_id and n2.id <> c.id
                         and n2.status in ('active', 'expired') and n2.end_date > c.end_date)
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
                   when r.days = 1 then 'Votre contrat ' || r.contract_number || ' expire demain.'
                   else 'Votre contrat ' || r.contract_number || ' expire dans ' || r.days || ' jours.' end,
              'clock', cat, jsonb_build_object('contractId', r.id, 'days', r.days));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ------------------------------------------- 3) e-mails : réglages et modèles
alter table public.app_settings
  add column if not exists email jsonb not null default
    '{"auto":true,"senderName":"Amas Assurances","replyTo":"","signature":"L''équipe Amas Assurances","beforeDays":[30,15,7,1],"afterDays":[3,15,30],"events":{"echeance":true,"contrat":true,"sinistre":true,"bienvenue":true}}'::jsonb,
  add column if not exists email_templates jsonb not null default '{}'::jsonb;
comment on column public.app_settings.email is 'E-mails : auto, senderName, replyTo, signature, beforeDays (rappels avant l''échéance), afterDays (relances après), events (echeance, contrat, sinistre, bienvenue)';
comment on column public.app_settings.email_templates is 'Modèles d''e-mail personnalisés par type (subject, body). Vide : modèles par défaut.';

alter table public.clients
  add column if not exists no_email boolean not null default false;
comment on column public.clients.no_email is 'Le client ne souhaite recevoir aucun e-mail de l''agence';

do $$
begin
  begin
    alter table public.app_settings add constraint app_settings_mail_values check (
      jsonb_typeof(email) = 'object' and char_length(email::text) <= 4000
      and jsonb_typeof(email_templates) = 'object' and char_length(email_templates::text) <= 40000);
  exception when duplicate_object then null; end;
end $$;

-- Jours de rappel : entiers de 1 à 365, sans doublon, huit au plus
create or replace function public.clean_day_list(p jsonb, p_default int[], p_desc boolean)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v int[];
begin
  if jsonb_typeof(p) = 'array' then
    select array_agg(d) into v from (
      select distinct x::int as d
      from jsonb_array_elements_text(p) x
      where x ~ '^[0-9]{1,3}$' and x::int between 1 and 365
      limit 8
    ) t;
  end if;
  if v is null or cardinality(v) = 0 then
    v := p_default;
  end if;
  if p_desc then
    return (select to_jsonb(array_agg(d order by d desc)) from unnest(v) d);
  end if;
  return (select to_jsonb(array_agg(d order by d)) from unnest(v) d);
end $$;

-- Réglages d'e-mail remis en forme : rien d'autre que les champs connus.
-- Le nom d'expéditeur et l'adresse de réponse finissent dans les en-têtes du
-- message : ni retour à la ligne, ni chevrons, ni virgule.
create or replace function public.clean_mail_settings(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_sender text;
  v_reply  text;
  v_sign   text;
  v_events jsonb := case when jsonb_typeof(p->'events') = 'object' then p->'events' else '{}'::jsonb end;
begin
  v_sender := btrim(regexp_replace(coalesce(public.clean_line(p->>'senderName'), ''), '[<>",;\\]+', ' ', 'g'));
  v_sender := left(coalesce(public.clean_line(v_sender), 'Amas Assurances'), 80);
  v_reply := lower(coalesce(public.clean_line(p->>'replyTo'), ''));
  if v_reply <> '' and (char_length(v_reply) > 120
                        or v_reply !~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$') then
    raise exception 'Adresse de réponse incorrecte' using errcode = 'P0001';
  end if;
  v_sign := left(btrim(regexp_replace(coalesce(p->>'signature', ''), '[[:cntrl:]]+', ' ', 'g')), 300);
  return jsonb_build_object(
    'auto', (p->>'auto') is distinct from 'false',
    'senderName', v_sender,
    'replyTo', v_reply,
    'signature', v_sign,
    'beforeDays', public.clean_day_list(p->'beforeDays', array[30, 15, 7, 1], true),
    'afterDays', public.clean_day_list(p->'afterDays', array[3, 15, 30], false),
    'events', jsonb_build_object(
      'echeance', (v_events->>'echeance') is distinct from 'false',
      'contrat', (v_events->>'contrat') is distinct from 'false',
      'sinistre', (v_events->>'sinistre') is distinct from 'false',
      'bienvenue', (v_events->>'bienvenue') is distinct from 'false'));
end $$;

-- Modèles personnalisés : seulement les types connus, objet et corps bornés
create or replace function public.clean_mail_templates(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  k text;
  v_out jsonb := '{}'::jsonb;
  v_subject text;
  v_body text;
begin
  if jsonb_typeof(p) <> 'object' then
    return v_out;
  end if;
  foreach k in array array['rappel_avant', 'rappel_jour', 'rappel_apres', 'contrat', 'sinistre', 'bienvenue', 'demande'] loop
    if jsonb_typeof(p->k) = 'object' then
      v_subject := left(coalesce(public.clean_line(p->k->>'subject'), ''), 150);
      v_body := left(btrim(regexp_replace(coalesce(p->k->>'body', ''), E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g')), 5000);
      if char_length(v_subject) >= 3 and char_length(v_body) >= 10 then
        v_out := v_out || jsonb_build_object(k, jsonb_build_object('subject', v_subject, 'body', v_body));
      end if;
    end if;
  end loop;
  return v_out;
end $$;

-- security definer : le gérant qui enregistre les paramètres n'a pas le droit
-- d'appeler lui-même les fonctions de mise en forme.
create or replace function public.app_settings_mail_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.email := public.clean_mail_settings(coalesce(new.email, '{}'::jsonb));
  new.email_templates := public.clean_mail_templates(coalesce(new.email_templates, '{}'::jsonb));
  new.company_on_docs := coalesce(new.company_on_docs, false);
  return new;
end $$;

drop trigger if exists app_settings_mail on public.app_settings;
create trigger app_settings_mail before insert or update on public.app_settings
  for each row execute function public.app_settings_mail_check();

-- ------------------------------------------------ 4) demandes des clients
-- « Aide et demandes » de l'espace client : être rappelé, poser une question,
-- signaler un problème. Le client écrit, l'équipe répond. Le serveur fixe
-- l'auteur, la fiche, l'état et la date : rien de tout cela ne vient du
-- navigateur. Cinq demandes ouvertes au plus par client.
create table if not exists public.client_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.users (id) on delete set null,
  client_id   uuid references public.clients (id) on delete cascade,
  contract_id uuid references public.contracts (id) on delete set null,
  type        text not null,
  message     text not null,
  phone       text,
  status      text not null default 'nouvelle',
  reply       text,
  handled_by  uuid references public.users (id) on delete set null,
  handled_at  timestamptz,
  updates     jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint client_requests_type check (type in (
    'Être rappelé', 'Question sur mon contrat', 'Modifier mes informations', 'Problème de paiement',
    'Attestation perdue ou erronée', 'Réclamation', 'Autre demande')),
  constraint client_requests_status check (status in ('nouvelle', 'encours', 'traitee')),
  constraint client_requests_values check (
    char_length(message) between 10 and 1500
    and char_length(coalesce(reply, '')) <= 1500
    and (phone is null or phone ~ '^\+?[0-9]{8,15}$')
    and jsonb_typeof(updates) = 'array')
);
create index if not exists idx_client_requests_user on public.client_requests (user_id, created_at desc);
create index if not exists idx_client_requests_client on public.client_requests (client_id, created_at desc);
create index if not exists idx_client_requests_status on public.client_requests (status, created_at desc);
comment on table public.client_requests is 'Demandes envoyées par les clients depuis leur espace (rappel, question, réclamation…) et réponse de l''équipe';
comment on column public.client_requests.status is 'nouvelle | encours | traitee';
comment on column public.client_requests.updates is 'Historique : [{at, status, by, note}]';

create or replace function public.client_requests_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_open int;
begin
  new.type := public.clean_line(new.type);
  new.message := regexp_replace(coalesce(new.message, ''), E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g');
  new.message := btrim(regexp_replace(regexp_replace(new.message, E'\\r\\n?', E'\n', 'g'), E'\n{3,}', E'\n\n', 'g'));
  if new.type is null or new.type not in (
       'Être rappelé', 'Question sur mon contrat', 'Modifier mes informations', 'Problème de paiement',
       'Attestation perdue ou erronée', 'Réclamation', 'Autre demande') then
    raise exception 'Choisissez l''objet de votre demande.' using errcode = 'P0001';
  end if;
  if char_length(new.message) < 10 then
    raise exception 'Décrivez votre demande en une phrase au moins.' using errcode = 'P0001';
  end if;
  if char_length(new.message) > 1500 then
    raise exception 'Votre message est trop long (1 500 caractères au plus).' using errcode = 'P0001';
  end if;
  if btrim(coalesce(new.phone, '')) <> '' then
    new.phone := public.normalize_phone(new.phone);
    if new.phone is null or new.phone !~ '^\+?[0-9]{8,15}$' then
      raise exception 'Numéro de téléphone incorrect' using errcode = 'P0001';
    end if;
  else
    new.phone := null;
  end if;

  -- Serveur (migrations, reprise) : pas d'autre règle
  if uid is null then
    return new;
  end if;

  new.id := gen_random_uuid();
  new.user_id := uid;
  new.client_id := public.my_client_id();
  if new.client_id is null and exists (select 1 from public.users u where u.id = uid and u.role = 'client') then
    new.client_id := public.ensure_client_for_user(uid);
  end if;
  new.status := 'nouvelle';
  new.reply := null;
  new.handled_by := null;
  new.handled_at := null;
  new.updates := '[]'::jsonb;
  new.created_at := now();
  new.updated_at := now();
  if new.contract_id is not null and not exists (
       select 1 from public.contracts k where k.id = new.contract_id and k.user_id = uid) then
    raise exception 'Contrat introuvable' using errcode = 'P0001';
  end if;

  -- Deux envois simultanés du même client : l'un attend l'autre
  perform pg_advisory_xact_lock(hashtextextended('amas.demande:' || uid::text, 0));
  select count(*) into v_open from public.client_requests r where r.user_id = uid and r.status <> 'traitee';
  if v_open >= 5 then
    raise exception 'Vous avez déjà 5 demandes en cours : notre équipe vous répond au plus vite.' using errcode = 'P0001';
  end if;
  if public.hit_rate_limit('demande:' || uid::text, 10, 86400) > 0 then
    raise exception 'Trop de demandes envoyées aujourd''hui. Réessayez demain ou appelez-nous.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists client_requests_write on public.client_requests;
create trigger client_requests_write before insert on public.client_requests
  for each row execute function public.client_requests_before_insert();

-- Accusé de réception dans l'espace du client
create or replace function public.client_requests_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null then
    insert into public.notifications (user_id, title, body, icon, category, data)
    values (new.user_id, 'Demande envoyée',
            'Nous avons bien reçu votre demande « ' || new.type || ' ». Notre équipe vous répond rapidement.',
            'headset', 'request_created', jsonb_build_object('requestId', new.id, 'link', '#help'));
  end if;
  return null;
end $$;

drop trigger if exists client_requests_notify on public.client_requests;
create trigger client_requests_notify after insert on public.client_requests
  for each row execute function public.client_requests_after_insert();

alter table public.client_requests enable row level security;
drop policy if exists client_requests_select_own on public.client_requests;
create policy client_requests_select_own on public.client_requests for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists client_requests_select_staff on public.client_requests;
create policy client_requests_select_staff on public.client_requests for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));
-- Le trigger impose l'auteur : la policy vérifie le résultat
drop policy if exists client_requests_insert_own on public.client_requests;
create policy client_requests_insert_own on public.client_requests for insert to authenticated
  with check (user_id = (select auth.uid()));
-- Ni modification ni suppression par l'API : l'équipe répond par handle_client_request()

-- L'équipe prend en charge une demande, puis la clôt avec sa réponse.
-- Le client est prévenu dans son espace ; l'e-mail éventuel part de l'application.
create or replace function public.handle_client_request(p_request uuid, p_status text, p_reply text default null)
returns public.client_requests language plpgsql security definer set search_path = public as $$
declare
  r public.client_requests%rowtype;
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_reply text := nullif(btrim(regexp_replace(coalesce(p_reply, ''), E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g')), '');
  v_client text;
  v_label text;
begin
  if not public.is_staff() then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  if v_status not in ('nouvelle', 'encours', 'traitee') then
    raise exception 'État de la demande inconnu' using errcode = 'P0001';
  end if;
  if v_reply is not null and char_length(v_reply) > 1500 then
    raise exception 'Réponse trop longue (1 500 caractères au plus)' using errcode = 'P0001';
  end if;
  select * into r from public.client_requests where id = p_request for update;
  -- Même réponse pour « n'existe pas » et « hors de votre portée »
  if not found or not (public.staff_scope() = 'all'
                       or (public.staff_scope() = 'own' and public.can_access_client(r.client_id))) then
    raise exception 'Demande introuvable' using errcode = 'P0001';
  end if;
  if v_status = 'traitee' and char_length(coalesce(v_reply, r.reply, '')) < 5 then
    raise exception 'Indiquez la réponse apportée au client' using errcode = 'P0001';
  end if;

  update public.client_requests
     set status = v_status,
         reply = coalesce(v_reply, reply),
         handled_by = auth.uid(),
         handled_at = now(),
         updated_at = now(),
         updates = (case when jsonb_array_length(updates) >= 50 then updates - 0 else updates end)
                   || jsonb_build_array(jsonb_build_object(
                        'at', now(), 'status', v_status, 'by', auth.uid(), 'note', coalesce(v_reply, '')))
   where id = r.id
  returning * into r;

  v_label := case v_status when 'nouvelle' then 'nouvelle' when 'encours' then 'en cours' else 'traitée' end;
  if r.user_id is not null then
    insert into public.notifications (user_id, title, body, icon, category, data)
    values (r.user_id, 'Votre demande : ' || v_label,
            left(coalesce(v_reply,
                 case when v_status = 'traitee' then 'Votre demande « ' || r.type || ' » a été traitée.'
                      else 'Notre équipe s''occupe de votre demande « ' || r.type || ' ».' end), 1000),
            'headset', 'request_update', jsonb_build_object('requestId', r.id, 'status', v_status, 'link', '#help'));
  end if;
  select c.full_name into v_client from public.clients c where c.id = r.client_id;
  perform public.audit_write('request.update', 'client', r.client_id::text,
    jsonb_build_object('client', coalesce(v_client, ''), 'demande', r.type,
                       'etat', case v_status when 'nouvelle' then 'Nouvelle' when 'encours' then 'En cours' else 'Traitée' end));
  return r;
end $$;

-- ------------------------------------------------------ 5) journal des e-mails
-- Un message = une ligne, qu'il soit parti (envoye), refusé par le prestataire
-- (echec) ou seulement enregistré faute de prestataire configuré (simule).
-- Écrit par les Edge Functions (service_role). L'équipe le lit dans sa portée.
create table if not exists public.email_log (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid references public.clients (id) on delete cascade,
  contract_id uuid references public.contracts (id) on delete set null,
  claim_id    uuid references public.claims (id) on delete set null,
  request_id  uuid references public.client_requests (id) on delete set null,
  kind        text not null,
  to_email    text not null,
  subject     text not null,
  body        text not null,
  status      text not null default 'envoye',
  error       text,
  provider_id text,
  step        int,
  auto        boolean not null default false,
  batch       text,
  sent_by     uuid references public.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint email_log_kind check (kind in (
    'rappel_avant', 'rappel_jour', 'rappel_apres', 'contrat', 'sinistre', 'bienvenue', 'demande', 'information', 'libre')),
  constraint email_log_status check (status in ('envoye', 'echec', 'simule')),
  constraint email_log_values check (
    char_length(to_email) between 3 and 120
    and char_length(subject) between 1 and 200
    and char_length(body) between 1 and 12000
    and char_length(coalesce(error, '')) <= 300
    and char_length(coalesce(provider_id, '')) <= 100
    and char_length(coalesce(batch, '')) <= 60
    and (step is null or step between -365 and 365))
);
create index if not exists idx_email_log_client on public.email_log (client_id, created_at desc);
create index if not exists idx_email_log_contract on public.email_log (contract_id, created_at desc);
create index if not exists idx_email_log_created on public.email_log (created_at desc);
comment on table public.email_log is 'Journal des e-mails envoyés aux clients (rappels d''échéance, confirmations, réponses, informations)';
comment on column public.email_log.status is 'envoye | echec | simule (aucun prestataire d''envoi configuré)';
comment on column public.email_log.step is 'Rappel d''échéance : seuil en jours (30 = trente jours avant ; -3 = trois jours après ; 0 = le jour même)';
comment on column public.email_log.auto is 'Envoi automatique (tâche planifiée ou événement), sans intervention de l''équipe';
comment on column public.email_log.batch is 'Lot d''un message d''information envoyé à un groupe de clients';

alter table public.email_log enable row level security;
drop policy if exists email_log_select_staff on public.email_log;
create policy email_log_select_staff on public.email_log for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));

-- ---------------------------------- 6) jamais deux contrats sur la même période
-- Un véhicule ne porte pas deux contrats en vigueur sur les mêmes jours. Un
-- renouvellement commence le lendemain de l'échéance. La règle des 60 jours
-- (« pas de renouvellement trop tôt ») est une règle de vente : elle reste dans
-- les Edge Functions, car un paiement en ligne déjà encaissé doit toujours
-- aboutir à un contrat, placé à la suite du dernier.
-- Les contrats annulés ou en attente n'occupent pas la période. Les lignes déjà
-- en base ne sont pas revues : la règle vaut pour les nouvelles écritures.
create or replace function public.contracts_no_overlap()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  k record;
begin
  if new.status not in ('active', 'expired') or new.vehicle_id is null
     or new.start_date is null or new.end_date is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status in ('active', 'expired')
     and new.vehicle_id is not distinct from old.vehicle_id
     and new.start_date is not distinct from old.start_date
     and new.end_date is not distinct from old.end_date then
    return null;
  end if;
  -- Deux ventes au même instant pour le même véhicule : l'une attend l'autre
  perform pg_advisory_xact_lock(hashtextextended('amas.contrat-vehicule:' || new.vehicle_id::text, 0));
  select c.contract_number, c.start_date, c.end_date into k
    from public.contracts c
   where c.vehicle_id = new.vehicle_id and c.id <> new.id
     and c.status in ('active', 'expired')
     and c.start_date <= new.end_date and c.end_date >= new.start_date
   order by c.end_date desc
   limit 1;
  if found then
    raise exception 'Ce véhicule est déjà assuré du % au % (contrat %) : deux contrats ne peuvent pas couvrir la même période.',
      to_char(k.start_date, 'DD/MM/YYYY'), to_char(k.end_date, 'DD/MM/YYYY'), k.contract_number
      using errcode = 'P0001';
  end if;
  return null;
end $$;

drop trigger if exists contracts_no_overlap on public.contracts;
create trigger contracts_no_overlap
  after insert or update of start_date, end_date, vehicle_id, status on public.contracts
  for each row execute function public.contracts_no_overlap();

-- Prochaine date d'effet possible pour un véhicule : le lendemain de l'échéance
-- la plus lointaine si elle n'est pas passée, sinon aujourd'hui. Sert au
-- paiement en ligne (webhook) : le contrat payé prend toujours la suite.
create or replace function public.next_contract_start(p_vehicle uuid)
returns table (start_date date, renewed_from uuid, covered_until date)
language sql stable security definer set search_path = public as $$
  with last as (
    select c.id, c.end_date
    from public.contracts c
    where c.vehicle_id = p_vehicle and c.status in ('active', 'expired')
    order by c.end_date desc
    limit 1
  )
  select
    case when l.end_date >= current_date then l.end_date + 1 else current_date end,
    case when l.end_date >= current_date - 365 then l.id end,
    case when l.end_date >= current_date then l.end_date end
  from (select 1) one
  left join last l on true;
$$;

-- ------------------------------------------------- 7) vérification publique
-- L'assureur affiché est Amas Assurances (nom de l'agence). Le nom de la
-- compagnie partenaire ne s'affiche que si l'agence l'a décidé. Un contrat
-- repris d'ailleurs n'a pas d'attestation Amas : il ne se vérifie pas ici.
-- « valid » : contrat actif et date du jour dans la période de garantie.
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
    (c.status = 'active' and current_date between c.start_date and c.end_date),
    c.contract_number,
    coalesce((select case when s.company_on_docs and nullif(btrim(s.company_name), '') is not null
                          then btrim(s.company_name)
                          else nullif(btrim(s.agency->>'name'), '') end
                from public.app_settings s where s.id), ic.name),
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
    and upper(c.verify_token) = upper(p_token)
    and c.channel <> 'reprise'
    and c.status <> 'pending';

  -- Mauvais code pour un contrat qui existe : tentative comptée
  if not found and exists (select 1 from public.contracts c where c.contract_number = p_number) then
    perform public.hit_rate_limit(k, 50, 3600);
  end if;
end $$;

-- ----------------------------------------- 8) coordonnées publiques de l'agence
-- Ce que le client voit dans « Aide et demandes » : nom, téléphone, WhatsApp,
-- e-mail, adresse. Rien d'interne (commission, compagnie, réglages).
create or replace function public.agency_public()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', coalesce(nullif(btrim(s.agency->>'name'), ''), 'Amas Assurances'),
    'phone', coalesce(s.agency->>'phone', ''),
    'whatsapp', coalesce(s.agency->>'whatsapp', ''),
    'email', coalesce(s.agency->>'email', ''),
    'address', coalesce(s.agency->>'address', ''))
  from public.app_settings s
  where s.id;
$$;

-- -------------------------------------------------------------- 9) privilèges
revoke all on public.client_requests, public.email_log from anon, authenticated;
grant select, insert on public.client_requests to authenticated;
grant select on public.email_log to authenticated;
grant all on public.client_requests, public.email_log to service_role;

-- Fonctions internes (triggers, mise en forme) : jamais appelées par l'API
revoke execute on function public.clean_day_list(jsonb, int[], boolean) from public, anon, authenticated;
revoke execute on function public.clean_mail_settings(jsonb) from public, anon, authenticated;
revoke execute on function public.clean_mail_templates(jsonb) from public, anon, authenticated;
revoke execute on function public.app_settings_mail_check() from public, anon, authenticated;
revoke execute on function public.client_requests_before_insert() from public, anon, authenticated;
revoke execute on function public.client_requests_after_insert() from public, anon, authenticated;
revoke execute on function public.contracts_no_overlap() from public, anon, authenticated;
revoke execute on function public.notify_expiring() from public, anon, authenticated;
revoke execute on function public.next_contract_start(uuid) from public, anon, authenticated;
grant execute on function public.next_contract_start(uuid) to service_role;

-- Équipe (le rôle et la portée sont vérifiés dans chaque fonction)
revoke execute on function public.client_prefs() from public, anon;
revoke execute on function public.handle_client_request(uuid, text, text) from public, anon;
grant execute on function public.client_prefs() to authenticated, service_role;
grant execute on function public.handle_client_request(uuid, text, text) to authenticated, service_role;

-- Public : vérification d'une attestation, coordonnées de l'agence
revoke execute on function public.verify_contract(text, text) from public;
grant execute on function public.verify_contract(text, text) to anon, authenticated;
revoke execute on function public.agency_public() from public;
grant execute on function public.agency_public() to anon, authenticated, service_role;
