-- ============================================================================
--  Amas Assurances — Migration 0015 : file d'envoi des e-mails
--
--  0014 a posé les réglages (app_settings.email), les modèles et le journal
--  (email_log). Cette migration ajoute ce qui fait partir les messages :
--   1) À qui peut-on écrire : adresse, refus du client, compte non confirmé
--   2) La file d'envoi (email_outbox)
--   3) Les événements qui y déposent un message : contrat émis, suivi de
--      sinistre, ouverture d'un compte
--   4) Les rappels d'échéance, pour tous les clients qui ont une adresse
--      (compte en ligne ou client de l'agence)
--   5) Les envois de l'équipe : un e-mail à un client, la réponse à une
--      demande, un message d'information à un groupe (gérant)
--   6) Le service d'envoi (Edge Function send-email) : prise en charge,
--      compte rendu, nouvel essai
--   7) Privilèges
--
--  La base n'envoie rien elle-même : elle décide, sous les droits de
--  l'appelant, QUI reçoit QUOI, et l'écrit dans la file. L'Edge Function
--  send-email vide la file (prestataire d'envoi), puis consigne chaque message
--  dans email_log. L'adresse du destinataire est toujours relue ici, jamais
--  reçue du navigateur.
--
--  À planifier (en-tête x-internal-secret ou clé service_role) :
--   · expiry-reminders : une fois par jour, prépare les rappels du jour ;
--   · send-email       : toutes les 5 minutes, vide la file.
--
--  Migration rejouable : chaque instruction peut être exécutée plusieurs fois.
-- ============================================================================

-- ------------------------------------------------ 1) à qui peut-on écrire ?
-- Famille d'un type d'e-mail (les trois rappels forment « echeance »)
create or replace function public.mail_group(p_kind text)
returns text language sql immutable set search_path = public as $$
  select case when p_kind in ('rappel_avant', 'rappel_jour', 'rappel_apres') then 'echeance' else p_kind end;
$$;

create or replace function public.mail_kind_label(p_kind text)
returns text language sql immutable set search_path = public as $$
  select case p_kind
    when 'rappel_avant' then 'Rappel avant l''échéance'
    when 'rappel_jour' then 'Rappel le jour de l''échéance'
    when 'rappel_apres' then 'Relance après expiration'
    when 'contrat' then 'Contrat émis'
    when 'sinistre' then 'Suivi de sinistre'
    when 'bienvenue' then 'Bienvenue'
    when 'demande' then 'Réponse à une demande'
    when 'information' then 'Information'
    else 'Message' end;
$$;

-- Texte libre d'un message : sans caractères de contrôle, fins de ligne
-- unifiées, deux lignes vides au plus, borné.
create or replace function public.mail_text(p text, p_max int default 2000)
returns text language sql immutable set search_path = public as $$
  select nullif(left(btrim(regexp_replace(
           replace(replace(regexp_replace(coalesce(p, ''), E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g'),
                           E'\r\n', E'\n'), E'\r', E'\n'),
           E'\n{3,}', E'\n\n', 'g'), E' \t\n'), greatest(coalesce(p_max, 2000), 0)), '');
$$;

-- Adresse d'envoi d'un client : celle de sa fiche, si elle en a la forme et ne
-- contient aucun caractère qui aurait un sens dans un en-tête de message.
create or replace function public.client_mail(p_client uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when z.m is not null and char_length(z.m) between 6 and 120
               and z.m ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'
               and z.m = translate(z.m, '<>(),;:"\[]', '')
              then z.m end
  from (select lower(btrim(c.email)) as m from public.clients c where c.id = p_client) z;
$$;

-- Pourquoi ce client ne reçoit pas ce type d'e-mail (null : il peut le
-- recevoir). Mêmes règles, dans le même ordre, que l'application de gestion :
-- les suites d'un contrat, d'un sinistre ou d'une demande restent envoyées à
-- qui a seulement coupé les e-mails « d'information » dans son espace.
create or replace function public.mail_refusal(p_client uuid, p_kind text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  g text := public.mail_group(p_kind);
  v_no_email boolean;
  v_no_reminder boolean;
  v_user uuid;
  -- Préférences du compte en ligne ; un client sans compte n'en a pas
  v_mail boolean;
  v_news boolean;
  v_renewal boolean;
begin
  select k.no_email, k.no_reminder, k.user_id into v_no_email, v_no_reminder, v_user
  from public.clients k where k.id = p_client;
  if not found then
    return 'Client introuvable.';
  end if;
  if public.client_mail(p_client) is null then
    return 'Aucune adresse e-mail valide sur la fiche.';
  end if;
  if v_no_email then
    return 'Ce client ne souhaite pas recevoir d''e-mails.';
  end if;
  if v_user is not null then
    select x.notify_email, x.notify_news, x.notify_renewal into v_mail, v_news, v_renewal
    from public.users x where x.id = v_user;
  end if;
  if v_mail is false and g not in ('demande', 'contrat', 'sinistre') then
    return 'Ce client a désactivé les e-mails dans son espace.';
  end if;
  if g = 'echeance' and v_no_reminder then
    return 'Ce client a demandé à ne plus être relancé.';
  end if;
  if g = 'echeance' and v_renewal is false then
    return 'Ce client a désactivé les rappels d''échéance dans son espace.';
  end if;
  if g = 'information' and v_news is false then
    return 'Ce client a refusé les messages d''information.';
  end if;
  return null;
end $$;

-- Adresse recopiée d'un compte en ligne dont l'e-mail n'est pas confirmé :
-- n'importe qui peut ouvrir un compte avec l'adresse d'un tiers. On n'écrit à
-- cette adresse qu'une fois confirmée. Une adresse saisie ou corrigée par
-- l'équipe fait foi.
create or replace function public.mail_unconfirmed(p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.clients c
    join auth.users a on a.id = c.user_id
    where c.id = p_client
      and a.email_confirmed_at is null
      and lower(btrim(coalesce(a.email, ''))) = lower(btrim(coalesce(c.email, ''))));
$$;

create or replace function public.mail_block(p_client uuid, p_kind text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    public.mail_refusal(p_client, p_kind),
    case when public.mail_unconfirmed(p_client)
         then 'L''adresse e-mail de ce compte n''est pas encore confirmée.' end);
$$;

-- Les e-mails automatiques sont-ils activés pour cette famille ?
create or replace function public.mail_event_on(p_group text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select (s.email->'auto') is distinct from 'false'::jsonb
       and (s.email->'events'->p_group) is distinct from 'false'::jsonb
    from public.app_settings s where s.id), true);
$$;

-- Fiches (dans la portée de l'appelant) dont l'adresse attend sa confirmation :
-- l'application les signale avant un envoi.
create or replace function public.clients_mail_pending()
returns setof uuid language sql stable security definer set search_path = public as $$
  select c.id
  from public.clients c
  where public.staff_scope() <> 'none'
    and (public.staff_scope() = 'all' or c.agent_id = auth.uid())
    and c.user_id is not null
    and public.mail_unconfirmed(c.id);
$$;

-- ---------------------------------------------------------- 2) file d'envoi
-- Une ligne = un message à envoyer. Elle disparaît dès que le message est
-- consigné dans email_log (envoyé, simulé ou en échec). subject / body : texte
-- rédigé par l'équipe ; sinon le service d'envoi applique le modèle du type.
create table if not exists public.email_outbox (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  kind        text not null,
  contract_id uuid references public.contracts (id) on delete cascade,
  claim_id    uuid references public.claims (id) on delete cascade,
  request_id  uuid references public.client_requests (id) on delete cascade,
  step        int,
  subject     text,
  body        text,
  extra       jsonb not null default '{}'::jsonb,
  auto        boolean not null default true,
  notify      boolean not null default false,
  batch       text,
  queued_by   uuid references public.users (id) on delete set null,
  to_email    text,
  attempts    int not null default 0,
  last_error  text,
  locked_at   timestamptz,
  send_after  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  constraint email_outbox_kind check (kind in (
    'rappel_avant', 'rappel_jour', 'rappel_apres', 'contrat', 'sinistre', 'bienvenue', 'demande', 'information', 'libre')),
  constraint email_outbox_values check (
    char_length(coalesce(subject, '')) <= 200
    and char_length(coalesce(body, '')) <= 6000
    and jsonb_typeof(extra) = 'object' and char_length(extra::text) <= 4000
    and char_length(coalesce(batch, '')) <= 60
    and char_length(coalesce(to_email, '')) <= 120
    and char_length(coalesce(last_error, '')) <= 300
    and (step is null or step between -365 and 365)
    and attempts between 0 and 100)
);
create index if not exists idx_email_outbox_due on public.email_outbox (send_after, created_at);
create index if not exists idx_email_outbox_client on public.email_outbox (client_id);
create index if not exists idx_email_outbox_contract on public.email_outbox (contract_id);
create index if not exists idx_email_outbox_claim on public.email_outbox (claim_id);
create index if not exists idx_email_outbox_request on public.email_outbox (request_id);
-- Jamais deux messages automatiques identiques en attente
create unique index if not exists email_outbox_one_reminder on public.email_outbox (contract_id)
  where auto and kind in ('rappel_avant', 'rappel_jour', 'rappel_apres');
create unique index if not exists email_outbox_one_contract on public.email_outbox (contract_id)
  where auto and kind = 'contrat';
create unique index if not exists email_outbox_one_welcome on public.email_outbox (client_id)
  where auto and kind = 'bienvenue';
comment on table public.email_outbox is 'File d''envoi des e-mails : messages décidés par la base, en attente du service d''envoi';
comment on column public.email_outbox.extra is 'Précisions pour le modèle : status et note (sinistre), objet et detail (demande)';
comment on column public.email_outbox.auto is 'Message automatique (événement ou rappel planifié) ; false : envoyé par un membre de l''équipe';
comment on column public.email_outbox.notify is 'Déposer aussi le message dans l''espace du client (notification)';
comment on column public.email_outbox.locked_at is 'Pris en charge par le service d''envoi (repris après 15 minutes sans compte rendu)';

alter table public.email_outbox enable row level security;
drop policy if exists email_outbox_select_staff on public.email_outbox;
create policy email_outbox_select_staff on public.email_outbox for select to authenticated
  using ((select public.staff_scope()) = 'all'
         or ((select public.staff_scope()) = 'own' and public.can_access_client(client_id)));

-- Dépôt d'un message. Null si le même message automatique attend déjà.
create or replace function public.mail_enqueue(
  p_client uuid, p_kind text,
  p_contract uuid default null, p_claim uuid default null, p_request uuid default null,
  p_step int default null, p_extra jsonb default null,
  p_subject text default null, p_body text default null,
  p_auto boolean default true, p_notify boolean default false,
  p_batch text default null, p_after timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.email_outbox (client_id, kind, contract_id, claim_id, request_id, step, extra,
                                   subject, body, auto, notify, batch, queued_by, send_after)
  values (p_client, p_kind, p_contract, p_claim, p_request, p_step, coalesce(p_extra, '{}'::jsonb),
          p_subject, p_body, coalesce(p_auto, true), coalesce(p_notify, false), p_batch,
          case when coalesce(p_auto, true) then null else auth.uid() end, coalesce(p_after, now()))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  return null;
end $$;

-- ------------------------------------------------------------ 3) événements
-- Aucun de ces déclencheurs ne fait échouer l'opération qui le provoque : une
-- vente, une déclaration ou une inscription aboutit même si le message ne peut
-- pas être mis en file.

-- Contrat émis (en ligne ou en agence). Jamais pour une reprise : le contrat a
-- été souscrit ailleurs. Un contrat remis en vigueur après une annulation ne
-- redonne pas lieu à un message.
create or replace function public.mail_on_contract()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new boolean := tg_op = 'INSERT';
begin
  begin
    if not v_new then
      v_new := old.status = 'pending';
    end if;
    if v_new and new.status = 'active' and new.channel <> 'reprise' and new.client_id is not null
       and public.mail_event_on('contrat')
       and public.mail_block(new.client_id, 'contrat') is null
       and not exists (select 1 from public.email_log l where l.contract_id = new.id and l.kind = 'contrat')
    then
      perform public.mail_enqueue(new.client_id, 'contrat', new.id);
    end if;
  exception when others then
    raise warning 'e-mail de contrat non mis en file (contrat %) : %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists mail_contract on public.contracts;
create trigger mail_contract after insert or update of status on public.contracts
  for each row execute function public.mail_on_contract();

-- Libellés d'un dossier de sinistre, tels que le client les lit
create or replace function public.claim_status_label(p_status text)
returns text language sql immutable set search_path = public as $$
  select case p_status
    when 'received' then 'Déclaration reçue'
    when 'reviewing' then 'En cours d''expertise'
    when 'expert_assigned' then 'Expert mandaté'
    when 'approved' then 'Approuvé'
    when 'rejected' then 'Rejeté'
    when 'paid' then 'Indemnisé'
    when 'closed' then 'Clôturé'
    else coalesce(p_status, '') end;
$$;

create or replace function public.claim_status_note(p_status text)
returns text language sql immutable set search_path = public as $$
  select case p_status
    when 'reviewing' then 'Votre dossier est en cours d''étude par nos services.'
    when 'expert_assigned' then 'Un expert a été mandaté : il vous contactera pour fixer un rendez-vous.'
    when 'approved' then 'Votre dossier est accepté : la prise en charge est accordée.'
    when 'paid' then 'Votre indemnisation a été versée. Le dossier est clôturé.'
    when 'rejected' then 'Votre dossier n''a pas pu être pris en charge. Contactez-nous pour plus d''informations.'
    when 'closed' then 'Votre dossier est clôturé.'
    else null end;
$$;

-- Note saisie par l'équipe avec le changement d'état : dernière ligne ajoutée
-- au suivi du dossier ([{date, label, note}]).
create or replace function public.claim_last_note(p_old jsonb, p_new jsonb)
returns text language sql immutable set search_path = public as $$
  select case
    when jsonb_typeof(p_new) = 'array' and jsonb_array_length(p_new) > 0
         and (p_old is null or jsonb_typeof(p_old) <> 'array' or jsonb_array_length(p_new) > jsonb_array_length(p_old))
    then nullif(left(btrim(regexp_replace(coalesce(p_new->-1->>'note', ''), '[[:cntrl:]]+', ' ', 'g')), 500), '')
  end;
$$;

-- Notification dans l'espace du client : l'état en clair, et la note de
-- l'équipe si elle en a saisi une.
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
            jsonb_build_object('claimId', new.id, 'link', '#claims'));
  elsif (TG_OP = 'UPDATE' and new.status is distinct from old.status) then
    insert into public.notifications (user_id, title, body, icon, category, data)
    values (new.user_id, 'Sinistre : ' || public.claim_status_label(new.status::text),
            left(coalesce(public.claim_last_note(old.updates, new.updates),
                          public.claim_status_note(new.status::text),
                          'Votre dossier a été mis à jour.'), 1000),
            'warning', 'claim_update',
            jsonb_build_object('claimId', new.id, 'status', new.status, 'link', '#claims'));
  end if;
  return new;
end $$;

-- Suivi de sinistre par e-mail : à la déclaration, puis à chaque changement
-- d'état. Un seul message en attente par dossier : le dernier état remplace le
-- précédent s'il n'est pas encore parti.
create or replace function public.mail_on_claim()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_note text;
begin
  begin
    if new.client_id is null then
      return null;
    end if;
    if tg_op = 'UPDATE' then
      if new.status is not distinct from old.status then
        return null;
      end if;
      v_note := public.claim_last_note(old.updates, new.updates);
    end if;
    if public.mail_event_on('sinistre') and public.mail_block(new.client_id, 'sinistre') is null then
      delete from public.email_outbox o
      where o.claim_id = new.id and o.kind = 'sinistre' and o.auto and o.locked_at is null;
      perform public.mail_enqueue(new.client_id, 'sinistre', new.contract_id, new.id, null, null,
        jsonb_strip_nulls(jsonb_build_object('status', new.status, 'note', v_note)));
    end if;
  exception when others then
    raise warning 'e-mail de sinistre non mis en file (dossier %) : %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists mail_sinistre on public.claims;
create trigger mail_sinistre after insert or update of status on public.claims
  for each row execute function public.mail_on_claim();

-- Bienvenue : à la création de la fiche d'un compte qui vient de s'ouvrir.
-- Le message attend dans la file que l'adresse soit confirmée.
create or replace function public.mail_on_client_file()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.user_id is not null and new.origin = 'en_ligne'
       and exists (select 1 from public.users u
                    where u.id = new.user_id and u.role = 'client' and u.created_at > now() - interval '1 day')
       and public.mail_event_on('bienvenue')
       and public.mail_refusal(new.id, 'bienvenue') is null
       and not exists (select 1 from public.email_log l where l.client_id = new.id and l.kind = 'bienvenue')
    then
      perform public.mail_enqueue(new.id, 'bienvenue');
    end if;
  exception when others then
    raise warning 'e-mail de bienvenue non mis en file (fiche %) : %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists mail_bienvenue on public.clients;
create trigger mail_bienvenue after insert on public.clients
  for each row execute function public.mail_on_client_file();

-- ------------------------------------------------------ 4) rappels d'échéance
-- Pour chaque véhicule, son dernier contrat (émis ou repris, non annulé). On
-- écrit au seuil franchi le plus récemment : N jours avant l'échéance, le jour
-- même, puis N jours après. Un contrat court n'est pas rappelé trop tôt (un
-- seuil doit tenir trois fois dans sa durée). Rien n'est envoyé si le client a
-- déjà été rappelé depuis ce seuil (par la tâche ou par l'équipe), si le
-- renouvellement est déclaré perdu, ou plus de trois jours après le dernier
-- seuil. Trois échecs d'envoi sur un même seuil : on n'insiste plus.
create or replace function public.mail_queue_reminders(p_today date default current_date, p_manual boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_today date := coalesce(p_today, current_date);
  v_email jsonb;
  v_before int[];
  v_after int[];
  v_steps int[];
  v_max_before int;
  v_max_after int;
  v_total int;
  v_t int;
  v_crossed date;
  v_days int;
  v_kind text;
  r record;
  n int := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('amas.mail.reminders', 0));
  select s.email into v_email from public.app_settings s where s.id;
  if v_email is not null
     and (v_email->'auto') is distinct from 'false'::jsonb
     and (v_email->'events'->'echeance') is distinct from 'false'::jsonb then
    select coalesce(array_agg(distinct x::int), '{}') into v_before
    from jsonb_array_elements_text(case when jsonb_typeof(v_email->'beforeDays') = 'array'
                                        then v_email->'beforeDays' else '[]'::jsonb end) x
    where x ~ '^[0-9]{1,3}$' and x::int between 1 and 365;
    select coalesce(array_agg(distinct x::int), '{}') into v_after
    from jsonb_array_elements_text(case when jsonb_typeof(v_email->'afterDays') = 'array'
                                        then v_email->'afterDays' else '[]'::jsonb end) x
    where x ~ '^[0-9]{1,3}$' and x::int between 1 and 365;
    v_max_before := greatest(coalesce((select max(t) from unnest(v_before) t), 0), 1);
    v_max_after := coalesce((select max(t) from unnest(v_after) t), 0);

    for r in
      select lc.id, lc.client_id, lc.start_date, lc.end_date
      from (
        select distinct on (c.vehicle_id) c.id, c.client_id, c.start_date, c.end_date, c.lost_at
        from public.contracts c
        where c.status in ('active', 'expired') and c.vehicle_id is not null
        order by c.vehicle_id, c.end_date desc, c.created_at desc
      ) lc
      where lc.lost_at is null and lc.client_id is not null
        and lc.end_date between v_today - (v_max_after + 3) and v_today + v_max_before
      order by lc.end_date
    loop
      -- Seuils « avant » utiles pour la durée de ce contrat
      v_total := greatest(1, r.end_date - r.start_date + 1);
      select array_agg(t) into v_steps from unnest(v_before) t where t * 3 <= v_total;
      if v_steps is null and cardinality(v_before) > 0 then
        v_steps := array[(select min(t) from unnest(v_before) t)];
      end if;
      -- Dernier seuil franchi
      select m.t, m.at into v_t, v_crossed
      from (
        select 0 as t, r.end_date as at
        union all select t, r.end_date - t from unnest(coalesce(v_steps, '{}'::int[])) t
        union all select -t, r.end_date + t from unnest(v_after) t
      ) m
      where m.at <= v_today
      order by m.at desc
      limit 1;
      continue when not found;
      continue when v_today - (r.end_date + v_max_after) > 3;

      v_days := r.end_date - v_today;
      v_kind := case when v_days < 0 then 'rappel_apres' when v_days = 0 then 'rappel_jour' else 'rappel_avant' end;
      continue when public.mail_block(r.client_id, v_kind) is not null;
      continue when exists (
        select 1 from public.email_log l
        where l.contract_id = r.id and l.kind in ('rappel_avant', 'rappel_jour', 'rappel_apres')
          and l.status <> 'echec' and l.created_at >= v_crossed::timestamptz);
      continue when exists (
        select 1 from public.email_outbox o
        where o.contract_id = r.id and o.kind in ('rappel_avant', 'rappel_jour', 'rappel_apres'));
      continue when (
        select count(*) from public.email_log l
        where l.contract_id = r.id and l.kind in ('rappel_avant', 'rappel_jour', 'rappel_apres')
          and l.status = 'echec' and l.auto and l.created_at >= v_crossed::timestamptz) >= 3;

      if public.mail_enqueue(r.client_id, v_kind, r.id, null, null, v_t) is not null then
        n := n + 1;
      end if;
    end loop;
  end if;

  if n > 0 or coalesce(p_manual, false) then
    perform public.audit_write('email.auto', null, null,
      jsonb_build_object('envoyes', n, 'mode', case when coalesce(p_manual, false) then 'lancement manuel' else 'automatique' end));
  end if;
  return n;
end $$;

-- Tâche planifiée (Edge Function expiry-reminders)
create or replace function public.queue_expiry_reminders()
returns int language sql security definer set search_path = public as $$
  select public.mail_queue_reminders(current_date, false);
$$;

-- Lancement à la main, par le gérant, depuis l'application
create or replace function public.run_email_reminders()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé au gérant' using errcode = '42501';
  end if;
  return jsonb_build_object('sent', public.mail_queue_reminders(current_date, true));
end $$;

-- ------------------------------------------------- 5) envois de l'équipe
-- État d'un client au regard de ses contrats : le plus urgent de ses véhicules
-- (expired > soon > ok / upcoming > lost > none), comme dans l'application.
create or replace function public.client_cover_state(p_client uuid, p_today date default current_date)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select z.st
    from (
      select case
               when lc.end_date < p_today then case when lc.lost_at is not null then 'lost' else 'expired' end
               when lc.start_date > p_today and not exists (
                      select 1 from public.contracts x
                      where x.vehicle_id = v.id and x.status in ('active', 'expired')
                        and x.start_date <= p_today and x.end_date >= p_today) then 'upcoming'
               when lc.end_date - p_today <= 30 then 'soon'
               else 'ok' end as st,
             lc.end_date - p_today as days
      from public.vehicles v
      join lateral (
        select c.start_date, c.end_date, c.lost_at
        from public.contracts c
        where c.vehicle_id = v.id and c.status in ('active', 'expired')
        order by c.end_date desc, c.created_at desc
        limit 1) lc on true
      where v.client_id = p_client
    ) z
    order by case z.st when 'expired' then 5 when 'soon' then 4 when 'ok' then 3 when 'upcoming' then 3
                       when 'lost' then 1 else 0 end desc, z.days
    limit 1), 'none');
$$;

-- Un e-mail à un client : relance, réponse, message libre. Le texte est celui
-- que l'équipe a relu ; l'adresse est celle de la fiche.
create or replace function public.queue_email(
  p_client uuid, p_kind text, p_subject text, p_body text,
  p_contract uuid default null, p_claim uuid default null, p_request uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_kind text := lower(btrim(coalesce(p_kind, '')));
  v_subject text := left(public.clean_line(p_subject), 150);
  v_body text := public.mail_text(p_body, 5000);
  v_why text;
  v_name text;
  v_contract uuid;
  v_claim uuid;
  v_request uuid;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  -- Même réponse pour « n'existe pas » et « hors de votre portée »
  select c.full_name into v_name from public.clients c where c.id = p_client;
  if not found or not public.can_access_client(p_client) then
    raise exception 'Client introuvable' using errcode = 'P0001';
  end if;
  if v_kind not in ('rappel_avant', 'rappel_jour', 'rappel_apres', 'contrat', 'sinistre', 'bienvenue', 'demande') then
    v_kind := 'libre';
  end if;
  v_why := public.mail_block(p_client, v_kind);
  if v_why is not null then
    raise exception '%', v_why using errcode = 'P0001';
  end if;
  if coalesce(char_length(v_subject), 0) < 3 then
    raise exception 'Indiquez l''objet de l''e-mail.' using errcode = 'P0001';
  end if;
  if coalesce(char_length(v_body), 0) < 10 then
    raise exception 'Écrivez le message.' using errcode = 'P0001';
  end if;

  -- Garde-fous : un compte ne peut pas inonder les clients, et un client ne
  -- reçoit pas une rafale de messages (verrous pris dans le même ordre partout)
  perform pg_advisory_xact_lock(hashtextextended('amas.mail.staff.' || auth.uid()::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('amas.mail.client.' || p_client::text, 0));
  if (select count(*) from (
        select 1 from public.email_log l
        where l.sent_by = auth.uid() and not l.auto and l.batch is null and l.created_at > now() - interval '1 hour'
        union all
        select 1 from public.email_outbox o
        where o.queued_by = auth.uid() and not o.auto and o.batch is null and o.created_at > now() - interval '1 hour'
      ) z) >= 60 then
    raise exception 'Trop d''e-mails envoyés en peu de temps. Réessayez dans quelques minutes.' using errcode = 'P0001';
  end if;
  if (select count(*) from (
        select 1 from public.email_log l
        where l.client_id = p_client and not l.auto and l.batch is null and l.created_at > now() - interval '1 day'
        union all
        select 1 from public.email_outbox o
        where o.client_id = p_client and not o.auto and o.batch is null and o.created_at > now() - interval '1 day'
      ) z) >= 10 then
    raise exception 'Ce client a déjà reçu plusieurs e-mails aujourd''hui. Réessayez demain.' using errcode = 'P0001';
  end if;

  -- Contrat, sinistre, demande : rattachés seulement s'ils sont à ce client
  if p_contract is not null then
    select c.id into v_contract from public.contracts c where c.id = p_contract and c.client_id = p_client;
  end if;
  if p_claim is not null then
    select c.id into v_claim from public.claims c where c.id = p_claim and c.client_id = p_client;
  end if;
  if p_request is not null then
    select r.id into v_request from public.client_requests r where r.id = p_request and r.client_id = p_client;
  end if;
  -- Une relance de l'équipe remplace le rappel automatique encore en attente
  if public.mail_group(v_kind) = 'echeance' and v_contract is not null then
    delete from public.email_outbox o
    where o.contract_id = v_contract and o.auto and o.locked_at is null
      and o.kind in ('rappel_avant', 'rappel_jour', 'rappel_apres');
  end if;

  v_id := public.mail_enqueue(p_client, v_kind, v_contract, v_claim, v_request, null, null,
                              v_subject, v_body, false, v_kind in ('libre', 'demande'));
  perform public.audit_write('email', 'client', p_client::text,
    jsonb_build_object('client', coalesce(v_name, ''), 'type', public.mail_kind_label(v_kind), 'objet', v_subject));
  return v_id;
end $$;

-- Réponse à une demande, envoyée aussi par e-mail (case cochée au moment de
-- clore la demande). Null, sans erreur, si le client ne reçoit pas d'e-mail :
-- la réponse reste visible dans son espace.
create or replace function public.queue_request_reply(p_request uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.client_requests%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Accès réservé à l''équipe' using errcode = '42501';
  end if;
  select * into r from public.client_requests where id = p_request;
  if not found or r.client_id is null or not public.can_access_client(r.client_id) then
    raise exception 'Demande introuvable' using errcode = 'P0001';
  end if;
  if r.status <> 'traitee' or char_length(btrim(coalesce(r.reply, ''))) < 5 then
    raise exception 'Clôturez la demande avec une réponse avant de l''envoyer par e-mail' using errcode = 'P0001';
  end if;
  if public.mail_block(r.client_id, 'demande') is not null then
    return null;
  end if;
  -- Une seule fois par réponse
  if exists (select 1 from public.email_log l
              where l.request_id = r.id and l.kind = 'demande' and l.auto = false
                and l.created_at >= coalesce(r.handled_at, r.updated_at))
     or exists (select 1 from public.email_outbox o where o.request_id = r.id and o.kind = 'demande') then
    return null;
  end if;
  return public.mail_enqueue(r.client_id, 'demande', null, null, r.id, null,
    jsonb_build_object('objet', r.type, 'detail', r.reply), null, null, false, false);
end $$;

-- Message d'information à un groupe de clients (gérant). Le texte peut contenir
-- {nom} et {agence} : le service d'envoi les remplit pour chaque destinataire
-- et ajoute la mention de désinscription. Les clients qui ont refusé les
-- informations, ou tout e-mail, ne sont jamais destinataires.
create or replace function public.queue_info(p_segment text, p_subject text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_segment text := lower(btrim(coalesce(p_segment, '')));
  v_subject text := left(public.clean_line(p_subject), 150);
  v_body text := public.mail_text(p_body, 4000);
  v_label text;
  v_batch text;
  v_state text;
  c record;
  n int := 0;
begin
  if not public.is_admin() then
    raise exception 'Réservé au gérant' using errcode = '42501';
  end if;
  v_label := case v_segment
    when 'tous' then 'Tous les clients'
    when 'assures' then 'Clients assurés'
    when 'bientot' then 'Échéance dans les 30 jours'
    when 'expires' then 'Contrat expiré'
    when 'prospects' then 'Prospects (jamais assurés)' end;
  if v_label is null then
    raise exception 'Choisissez les destinataires.' using errcode = 'P0001';
  end if;
  if coalesce(char_length(v_subject), 0) < 3 then
    raise exception 'Indiquez l''objet du message.' using errcode = 'P0001';
  end if;
  if coalesce(char_length(v_body), 0) < 20 then
    raise exception 'Écrivez le message (au moins une phrase).' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('amas.mail.info', 0));
  if (select count(distinct z.batch) from (
        select l.batch from public.email_log l where l.batch is not null and l.created_at > now() - interval '1 day'
        union all
        select o.batch from public.email_outbox o where o.batch is not null and o.created_at > now() - interval '1 day'
      ) z) >= 10 then
    raise exception 'Trop de messages d''information envoyés aujourd''hui (10 au plus). Réessayez demain.' using errcode = 'P0001';
  end if;

  v_batch := 'lot_' || replace(gen_random_uuid()::text, '-', '');
  for c in select k.id from public.clients k order by k.created_at, k.id loop
    continue when public.mail_block(c.id, 'information') is not null;
    if v_segment <> 'tous' then
      v_state := public.client_cover_state(c.id);
      continue when not case v_segment
        when 'assures' then v_state in ('ok', 'soon', 'upcoming')
        when 'bientot' then v_state = 'soon'
        when 'expires' then v_state in ('expired', 'lost')
        when 'prospects' then v_state = 'none'
        else false end;
    end if;
    n := n + 1;
    if n > 2000 then
      raise exception 'Trop de destinataires pour un seul envoi (2 000 au plus).' using errcode = 'P0001';
    end if;
    perform public.mail_enqueue(c.id, 'information', null, null, null, null, null,
                                v_subject, v_body, false, true, v_batch);
  end loop;
  if n = 0 then
    raise exception 'Aucun destinataire : aucun client de ce groupe ne peut recevoir d''e-mail.' using errcode = 'P0001';
  end if;
  perform public.audit_write('email.info', null, null,
    jsonb_build_object('destinataires', n, 'cible', v_label, 'objet', v_subject));
  return jsonb_build_object('sent', n, 'batch', v_batch);
end $$;

-- ------------------------------------------------------ 6) service d'envoi
-- Tout ce qu'il faut pour rédiger un message de la file
create or replace function public.mail_job(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'to', o.to_email, 'step', o.step, 'auto', o.auto, 'batch', o.batch,
    'attempts', o.attempts, 'subject', o.subject, 'body', o.body, 'extra', o.extra,
    'client', jsonb_build_object('id', c.id, 'kind', c.kind, 'civility', c.civility, 'last_name', c.last_name,
                                 'first_name', c.first_name, 'company_name', c.company_name, 'full_name', c.full_name),
    'contract', case when k.id is null then null else jsonb_build_object(
                  'id', k.id, 'number', k.contract_number, 'start_date', k.start_date, 'end_date', k.end_date,
                  'months', k.duration_months, 'premium', k.premium, 'verify_token', k.verify_token,
                  'status', k.status) end,
    'vehicle', case when v.id is null then null else jsonb_build_object(
                 'brand', v.brand, 'model', v.model, 'plate', v.plate, 'tariff_category', v.tariff_category,
                 'fiscal_power', v.fiscal_power, 'fuel', v.fuel, 'payload_kg', v.payload_kg,
                 'engine_cc', v.engine_cc) end,
    'claim', case when m.id is null then null else jsonb_build_object('id', m.id, 'type', m.type, 'status', m.status) end,
    'request', case when q.id is null then null else jsonb_build_object('id', q.id, 'type', q.type, 'reply', q.reply) end)
  from public.email_outbox o
  join public.clients c on c.id = o.client_id
  left join public.contracts k on k.id = o.contract_id
  left join public.vehicles v on v.id = k.vehicle_id
  left join public.claims m on m.id = o.claim_id
  left join public.client_requests q on q.id = o.request_id
  where o.id = p_id;
$$;

-- Consigne un message dans le journal et le retire de la file (une seule
-- transaction). Dépose aussi la copie dans l'espace du client si demandé.
create or replace function public.mail_close(
  p_id uuid, p_status text, p_subject text default null, p_body text default null,
  p_error text default null, p_provider text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  o public.email_outbox%rowtype;
  v_subject text;
  v_body text;
  v_user uuid;
begin
  if p_status not in ('envoye', 'echec', 'simule') then
    raise exception 'État d''envoi inconnu' using errcode = 'P0001';
  end if;
  select * into o from public.email_outbox where id = p_id for update;
  if not found then
    return false;
  end if;
  v_subject := left(coalesce(public.clean_line(p_subject), public.clean_line(o.subject), '(sans objet)'), 200);
  v_body := coalesce(public.mail_text(p_body, 12000), public.mail_text(o.body, 12000), '(message non rédigé)');
  insert into public.email_log (client_id, contract_id, claim_id, request_id, kind, to_email, subject, body,
                                status, error, provider_id, step, auto, batch, sent_by)
  values (o.client_id, o.contract_id, o.claim_id, o.request_id, o.kind,
          coalesce(o.to_email, public.client_mail(o.client_id), 'inconnue'),
          v_subject, v_body, p_status,
          left(public.clean_line(p_error), 300), left(public.clean_line(p_provider), 100),
          o.step, o.auto, o.batch, o.queued_by);
  if o.notify then
    select c.user_id into v_user from public.clients c where c.id = o.client_id;
    if v_user is not null then
      insert into public.notifications (user_id, title, body, icon, category, data)
      values (v_user, left(v_subject, 120),
              left(btrim(regexp_replace(split_part(v_body, E'\n--', 1), '[[:space:]]+', ' ', 'g')), 160),
              'mail', 'message', jsonb_build_object('link', '#notifications', 'kind', o.kind));
    end if;
  end if;
  delete from public.email_outbox where id = o.id;
  return true;
end $$;

-- Le service d'envoi prend des messages en charge. Chaque message est revu au
-- dernier moment : le client a pu se désinscrire, le contrat être renouvelé ou
-- annulé depuis la mise en file. Renvoie les messages à rédiger et à envoyer.
-- Deux services lancés en même temps ne prennent jamais le même message.
create or replace function public.mail_take(p_limit int default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.email_outbox%rowtype;
  v_id uuid;
  v_max int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_jobs jsonb := '[]'::jsonb;
  v_why text;
  v_log boolean;
  v_gone boolean;
  n int := 0;
begin
  for v_id in
    select q.id from public.email_outbox q
    where q.send_after <= now() and (q.locked_at is null or q.locked_at < now() - interval '15 minutes')
    order by (q.batch is not null), q.created_at, q.id
    limit v_max * 4
  loop
    exit when n >= v_max;
    select * into o from public.email_outbox q
    where q.id = v_id and q.send_after <= now()
      and (q.locked_at is null or q.locked_at < now() - interval '15 minutes')
    for update skip locked;
    continue when not found;

    v_why := null;
    v_log := not o.auto;
    if o.attempts >= 6 then
      v_why := 'Envoi abandonné après plusieurs essais';
      v_log := true;
    elsif o.created_at < now() - interval '3 days' and o.kind <> 'bienvenue' then
      v_why := 'Non envoyé : délai dépassé';
      v_log := true;
    else
      v_why := public.mail_refusal(o.client_id, o.kind);
      if v_why is null and public.mail_unconfirmed(o.client_id) then
        if o.kind = 'bienvenue' and o.auto and o.created_at > now() - interval '7 days' then
          update public.email_outbox set send_after = now() + interval '30 minutes' where id = o.id;
          continue;
        end if;
        v_why := 'L''adresse e-mail de ce compte n''est pas encore confirmée.';
      end if;
      -- Le message a-t-il encore un objet ? (contrat annulé ; rappel d'un
      -- contrat renouvelé ou déclaré perdu entre-temps)
      if v_why is null and o.auto and o.contract_id is not null and o.kind <> 'sinistre' then
        v_gone := false;
        select true into v_gone
        from public.contracts k
        where k.id = o.contract_id
          and (k.status not in ('active', 'expired')
               or (o.kind <> 'contrat' and (
                     k.lost_at is not null
                     or exists (select 1 from public.contracts x
                                 where x.vehicle_id = k.vehicle_id and x.id <> k.id
                                   and x.status in ('active', 'expired') and x.end_date > k.end_date))));
        if coalesce(v_gone, false) then
          v_why := 'Sans objet';
        end if;
      end if;
    end if;
    if v_why is not null then
      -- Devenu sans objet ou refusé par le client : un message automatique est
      -- retiré sans bruit. Tout le reste est consigné en échec, avec la raison,
      -- pour que l'équipe le voie dans le journal.
      if v_log then
        -- Non rédigé : le texte d'un message de groupe contient encore ses
        -- variables, il ne va pas dans l'espace du client.
        update public.email_outbox set notify = false where id = o.id and kind = 'information';
        perform public.mail_close(o.id, 'echec', null, null, v_why, null);
      else
        delete from public.email_outbox where id = o.id;
      end if;
      continue;
    end if;
    update public.email_outbox
       set locked_at = now(), attempts = attempts + 1, to_email = public.client_mail(o.client_id)
     where id = o.id;
    v_jobs := v_jobs || jsonb_build_array(public.mail_job(o.id));
    n := n + 1;
  end loop;
  return v_jobs;
end $$;

-- Nouvel essai plus tard (prestataire indisponible, trop de demandes)
create or replace function public.mail_retry(p_id uuid, p_error text default null, p_delay int default 300, p_count boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.email_outbox
     set locked_at = null,
         last_error = left(public.clean_line(p_error), 300),
         send_after = now() + make_interval(secs => least(greatest(coalesce(p_delay, 300), 30), 86400)),
         attempts = case when coalesce(p_count, true) then attempts else greatest(attempts - 1, 0) end
   where id = p_id;
  return found;
end $$;

-- Messages encore en attente (pour le compte rendu du service d'envoi)
create or replace function public.mail_pending()
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.email_outbox;
$$;

-- ------------------------------------------------------------ 7) privilèges
revoke all on public.email_outbox from anon, authenticated;
grant select on public.email_outbox to authenticated;
grant all on public.email_outbox to service_role;

-- Fonctions internes (règles, déclencheurs, mise en file) : jamais par l'API
revoke execute on function public.mail_group(text) from public, anon, authenticated;
revoke execute on function public.mail_kind_label(text) from public, anon, authenticated;
revoke execute on function public.mail_text(text, int) from public, anon, authenticated;
revoke execute on function public.client_mail(uuid) from public, anon, authenticated;
revoke execute on function public.mail_refusal(uuid, text) from public, anon, authenticated;
revoke execute on function public.mail_unconfirmed(uuid) from public, anon, authenticated;
revoke execute on function public.mail_block(uuid, text) from public, anon, authenticated;
revoke execute on function public.mail_event_on(text) from public, anon, authenticated;
revoke execute on function public.mail_enqueue(uuid, text, uuid, uuid, uuid, int, jsonb, text, text, boolean, boolean, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.mail_on_contract() from public, anon, authenticated;
revoke execute on function public.mail_on_claim() from public, anon, authenticated;
revoke execute on function public.mail_on_client_file() from public, anon, authenticated;
revoke execute on function public.notify_claim_change() from public, anon, authenticated;
revoke execute on function public.claim_status_label(text) from public, anon, authenticated;
revoke execute on function public.claim_status_note(text) from public, anon, authenticated;
revoke execute on function public.claim_last_note(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.client_cover_state(uuid, date) from public, anon, authenticated;
revoke execute on function public.mail_queue_reminders(date, boolean) from public, anon, authenticated;
revoke execute on function public.mail_job(uuid) from public, anon, authenticated;

-- Service d'envoi et tâche planifiée : clé service_role uniquement
revoke execute on function public.queue_expiry_reminders() from public, anon, authenticated;
revoke execute on function public.mail_take(int) from public, anon, authenticated;
revoke execute on function public.mail_close(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.mail_retry(uuid, text, int, boolean) from public, anon, authenticated;
revoke execute on function public.mail_pending() from public, anon, authenticated;
grant execute on function public.queue_expiry_reminders() to service_role;
grant execute on function public.mail_take(int) to service_role;
grant execute on function public.mail_close(uuid, text, text, text, text, text) to service_role;
grant execute on function public.mail_retry(uuid, text, int, boolean) to service_role;
grant execute on function public.mail_pending() to service_role;

-- Équipe (le rôle et la portée sont vérifiés dans chaque fonction)
revoke execute on function public.queue_email(uuid, text, text, text, uuid, uuid, uuid) from public, anon;
revoke execute on function public.queue_request_reply(uuid) from public, anon;
revoke execute on function public.queue_info(text, text, text) from public, anon;
revoke execute on function public.run_email_reminders() from public, anon;
revoke execute on function public.clients_mail_pending() from public, anon;
grant execute on function public.queue_email(uuid, text, text, text, uuid, uuid, uuid) to authenticated, service_role;
grant execute on function public.queue_request_reply(uuid) to authenticated, service_role;
grant execute on function public.queue_info(text, text, text) to authenticated, service_role;
grant execute on function public.run_email_reminders() to authenticated, service_role;
grant execute on function public.clients_mail_pending() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Après cette migration :
--   · déployer les Edge Functions send-email et expiry-reminders (et les
--     fonctions de vente, qui déclenchent l'envoi après un contrat) ;
--   · renseigner RESEND_API_KEY et RESEND_FROM (adresse d'un domaine vérifié
--     chez le prestataire). Sans clé, rien ne part : chaque message est
--     consigné dans le journal avec l'état « simule » ;
--   · planifier expiry-reminders (une fois par jour) et send-email (toutes les
--     5 minutes) ;
--   · garder la confirmation de l'adresse e-mail activée à l'inscription
--     (Supabase : Authentication > Sign In / Providers > Email > « Confirm
--     email ») : c'est elle qui empêche d'écrire à l'adresse d'un tiers.
-- ----------------------------------------------------------------------------
