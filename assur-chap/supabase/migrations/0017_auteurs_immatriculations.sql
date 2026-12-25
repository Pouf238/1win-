-- ============================================================================
-- Amas Assurances — Migration 0017 : auteur d'une annulation, immatriculations
--
-- 1) Qui a annulé un contrat, qui l'a noté « non renouvelé » : l'information
--    n'était qu'au journal d'activité, que seul le gérant peut lire. Elle est
--    maintenant portée par le contrat, pour que sa fiche l'affiche à l'équipe.
-- 2) Au guichet, une immatriculation ne peut pas être assurée deux fois sur la
--    même période, même si elle a été saisie sur deux fiches clients (doublon de
--    saisie, véhicule vendu d'un client à un autre). En cas de vente du
--    véhicule, le gérant annule d'abord le contrat du vendeur.
--    Les souscriptions en ligne ne sont pas concernées : un paiement déjà
--    encaissé aboutit toujours à un contrat.
--
-- Migration rejouable : chaque instruction peut être exécutée plusieurs fois.
-- ============================================================================

-- ------------------------------------------------ 1) auteur des décisions
alter table public.contracts
  add column if not exists cancelled_by uuid references public.users(id) on delete set null,
  add column if not exists lost_by uuid references public.users(id) on delete set null;

comment on column public.contracts.cancelled_by is 'Membre de l''équipe qui a annulé le contrat (posé par la base, jamais par le navigateur)';
comment on column public.contracts.lost_by is 'Membre de l''équipe qui a noté le contrat « non renouvelé » (posé par la base)';

-- La base écrit elle-même ces deux colonnes, d'après le compte connecté : une
-- valeur envoyée par le navigateur est ignorée. Les écritures du serveur et de
-- maintenance (aucun compte connecté) ne sont pas touchées.
create or replace function public.contracts_author()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.cancelled_by := case when new.status = 'cancelled' then v_uid end;
    new.lost_by := case when new.lost_at is not null then v_uid end;
    return new;
  end if;
  new.cancelled_by := case
    when new.status = 'cancelled' and old.status is distinct from 'cancelled' then v_uid
    when new.status = 'cancelled' then old.cancelled_by
  end;
  -- Décision notée, ou reprise avec un autre motif : l'auteur est celui qui vient d'écrire
  new.lost_by := case
    when new.lost_at is null then null
    when old.lost_at is null or new.lost_at is distinct from old.lost_at
      or new.lost_reason is distinct from old.lost_reason then v_uid
    else old.lost_by
  end;
  return new;
end $$;

drop trigger if exists contracts_author on public.contracts;
create trigger contracts_author
  before insert or update on public.contracts
  for each row execute function public.contracts_author();

-- Décisions déjà enregistrées : l'auteur est repris du journal d'activité
update public.contracts c set cancelled_by = a.actor
  from (select distinct on (entity_id) entity_id, actor
          from public.audit_log
         where action = 'contrat_annule' and entity = 'contract' and actor is not null
         order by entity_id, at desc) a
 where c.status = 'cancelled' and c.cancelled_by is null and a.entity_id = c.id::text
   and exists (select 1 from public.users u where u.id = a.actor);

update public.contracts c set lost_by = a.actor
  from (select distinct on (entity_id) entity_id, actor
          from public.audit_log
         where action = 'contrat_perdu' and entity = 'contract' and actor is not null
         order by entity_id, at desc) a
 where c.lost_at is not null and c.lost_by is null and a.entity_id = c.id::text
   and exists (select 1 from public.users u where u.id = a.actor);

-- ----------------------------------------- 2) une immatriculation, un contrat
-- Clé de comparaison d'une immatriculation : majuscules, sans espaces ni tirets
-- (« 1234 ab 01 », « 1234-AB-01 » et « 1234AB01 » désignent le même véhicule).
create or replace function public.plate_key(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g');
$$;

create index if not exists idx_vehicles_plate_key on public.vehicles (public.plate_key(plate));

-- Même règle qu'en 0014 (jamais deux contrats sur la même période pour un
-- véhicule), étendue pour les contrats du guichet et les contrats repris : la
-- période ne doit pas non plus être couverte par un contrat portant la même
-- immatriculation sur une autre fiche.
create or replace function public.contracts_no_overlap()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  k record;
  v_plate text;
  v_key text := '';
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
  if new.channel in ('guichet', 'reprise') then
    select v.plate, public.plate_key(v.plate) into v_plate, v_key from public.vehicles v where v.id = new.vehicle_id;
    v_key := coalesce(v_key, '');
  end if;
  -- Deux ventes au même instant pour le même véhicule : l'une attend l'autre
  if v_key <> '' then
    perform pg_advisory_xact_lock(hashtextextended('amas.contrat-immatriculation:' || v_key, 0));
  end if;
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
  if v_key <> '' then
    select c.contract_number, c.start_date, c.end_date into k
      from public.vehicles v
      join public.contracts c on c.vehicle_id = v.id
     where public.plate_key(v.plate) = v_key and v.id <> new.vehicle_id
       and c.id <> new.id and c.status in ('active', 'expired')
       and c.start_date <= new.end_date and c.end_date >= new.start_date
     order by c.end_date desc
     limit 1;
    if found then
      raise exception 'L''immatriculation % est déjà assurée du % au % (contrat %) sur une autre fiche : deux contrats ne peuvent pas couvrir la même période. Si le véhicule a été vendu, le gérant annule d''abord ce contrat.',
        v_plate, to_char(k.start_date, 'DD/MM/YYYY'), to_char(k.end_date, 'DD/MM/YYYY'), k.contract_number
        using errcode = 'P0001';
    end if;
  end if;
  return null;
end $$;

-- Souscription en ligne : avant d'ouvrir un paiement, le serveur vérifie que
-- l'immatriculation n'est pas déjà assurée sur une autre fiche pour la période
-- demandée (on n'encaisse pas deux fois le même véhicule). Renvoie l'échéance du
-- contrat en conflit, ou null. Réservée au serveur.
create or replace function public.plate_cover_conflict(p_vehicle uuid, p_start date, p_end date)
returns date language sql stable security definer set search_path = public as $$
  select max(c.end_date)
    from public.vehicles me
    join public.vehicles v on public.plate_key(v.plate) = public.plate_key(me.plate) and v.id <> me.id
    join public.contracts c on c.vehicle_id = v.id
   where me.id = p_vehicle and public.plate_key(me.plate) <> ''
     and c.status in ('active', 'expired')
     and c.start_date <= p_end and c.end_date >= p_start;
$$;

-- ---------------------------------------------------------- 3) privilèges
revoke execute on function public.contracts_author() from public, anon, authenticated;
revoke execute on function public.contracts_no_overlap() from public, anon, authenticated;
revoke execute on function public.plate_cover_conflict(uuid, date, date) from public, anon, authenticated;
grant execute on function public.plate_cover_conflict(uuid, date, date) to service_role;

-- ----------------------------------------------------------------------------
-- Après cette migration : redéployer les fonctions guichet-vente (elle transmet
-- le nouveau message de refus au guichet) et cinetpay-initiate (contrôle de
-- l'immatriculation avant le paiement en ligne).
-- ----------------------------------------------------------------------------
