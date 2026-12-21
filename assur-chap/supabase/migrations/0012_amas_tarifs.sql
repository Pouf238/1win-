-- ============================================================================
-- Amas Assurances — Migration 0012 : tarif officiel Amas, Amas seul assureur
-- ============================================================================
--  1) Amas Assurances est le seul assureur de la plateforme : les autres
--     compagnies sont supprimées si aucun devis ni contrat ne les cite,
--     désactivées sinon (l'historique reste lisible) ; leurs clés d'API sont
--     effacées. Seule la responsabilité civile est proposée.
--  2) Véhicules : catégorie de la fiche tarifaire (VP, TPC, TPM, deux-roues),
--     charge utile et cylindrée. La valeur du véhicule n'est plus demandée.
--  3) Devis et contrats : durées de 1 à 12 mois et détail de la prime
--     (tariff_detail : catégorie, tranche, lignes de la fiche).
--  4) Un véhicule assuré ne change plus d'immatriculation ni de catégorie
--     (sinon un contrat payé pour une moto pouvait couvrir une voiture).
--  5) Statistiques : taux de conversion ; commission des agents calculée sur
--     la prime nette (hors accessoires, taxe, CEDEAO et FGA).
--
-- Le montant à payer est calculé par l'Edge Function cinetpay-initiate à partir
-- de la grille officielle (functions/_shared/tarifs-data.ts), jamais par le
-- navigateur.
-- ============================================================================

-- ------------------------------------------------------------ 1) Amas seul
insert into public.insurance_companies (name, slug, brand_color, rating, claim_days, description, is_active)
values ('Amas Assurances', 'amas', '#1B42A1', null, null,
        'Assurance automobile 100 % en ligne : responsabilité civile au tarif officiel Amas.', true)
on conflict (slug) do update set
  name = excluded.name, brand_color = excluded.brand_color,
  description = excluded.description, is_active = true;

insert into public.insurance_plans (company_id, code, name, guarantees, price_multiplier, franchise_rule, rating_config, is_active)
select id, 'tiers', 'Responsabilité civile',
       '["Responsabilité civile","Défense et recours","Individuelle personnes transportées (voitures particulières)"]'::jsonb,
       1.00, '{"type":"fixed","amount":0}'::jsonb,
       '{"source":"grille officielle Amas (assur-chap/data/tarifs-amas.json)"}'::jsonb, true
from public.insurance_companies where slug = 'amas'
on conflict (company_id, code) do update set
  name = excluded.name, guarantees = excluded.guarantees, price_multiplier = excluded.price_multiplier,
  franchise_rule = excluded.franchise_rule, rating_config = excluded.rating_config, is_active = true;

-- Seule la responsabilité civile d'Amas reste proposée
update public.insurance_plans p set is_active = false
from public.insurance_companies c
where c.id = p.company_id and (c.slug <> 'amas' or p.code <> 'tiers');

-- Autres compagnies : supprimées si rien ne les cite, sinon désactivées
delete from public.insurance_companies c
where c.slug <> 'amas'
  and not exists (select 1 from public.contracts x where x.company_id = c.id)
  and not exists (select 1 from public.contracts x join public.insurance_plans p on p.id = x.plan_id where p.company_id = c.id)
  and not exists (select 1 from public.quotes q where q.selected_company_id = c.id);

update public.insurance_companies
set is_active = false, api_endpoint = null, api_config = '{}'::jsonb
where slug <> 'amas';

-- -------------------------------------------------------------- 2) véhicules
alter table public.vehicles
  add column if not exists tariff_category text not null default 'vp',
  add column if not exists payload_kg int,
  add column if not exists engine_cc int;

-- Une moto ou un camion n'a pas de puissance fiscale sur la fiche Amas
alter table public.vehicles alter column fiscal_power drop not null;
-- Le tarif Amas ne dépend pas de la valeur du véhicule
alter table public.vehicles alter column value drop not null;

do $$
begin
  begin
    alter table public.vehicles add constraint vehicles_tariff_category
      check (tariff_category in ('vp', 'tpc', 'tpm', 'cyclo'));
  exception when duplicate_object then null; end;
  begin
    alter table public.vehicles add constraint vehicles_tariff_ranges
      check ((payload_kg is null or payload_kg between 50 and 80000)
             and (engine_cc is null or engine_cc between 20 and 3000));
  exception when duplicate_object then null; end;
  begin
    -- Le critère qui choisit la tranche doit être connu pour la catégorie
    alter table public.vehicles add constraint vehicles_tariff_basis
      check (case tariff_category
               when 'vp' then fiscal_power is not null
               when 'tpc' then payload_kg is not null
               when 'tpm' then payload_kg is not null
               when 'cyclo' then engine_cc is not null
               else true -- catégorie inconnue : refusée par vehicles_tariff_category
             end);
  exception when duplicate_object then null; end;
end $$;

comment on column public.vehicles.tariff_category is 'Fiche tarifaire Amas : vp (véhicule particulier), tpc (propre compte), tpm (transport public de marchandises), cyclo (deux-roues)';
comment on column public.vehicles.fiscal_power is 'Puissance fiscale en CV (voitures particulières)';
comment on column public.vehicles.payload_kg is 'Charge utile en kg (TPC, TPM) : CU de la carte grise, ou PTAC moins poids à vide';
comment on column public.vehicles.engine_cc is 'Cylindrée en cm³ (deux-roues)';
comment on column public.vehicles.value is 'Ancienne valeur déclarée : n''entre plus dans le tarif Amas';

-- ------------------------------------------------------- 3) devis et contrats
alter table public.quotes drop constraint if exists quotes_duration_months_check;
alter table public.quotes add constraint quotes_duration_months_check check (duration_months between 1 and 12);

alter table public.quotes add column if not exists tariff_detail jsonb;
alter table public.contracts add column if not exists tariff_detail jsonb;

do $$
begin
  begin
    alter table public.contracts add constraint contracts_duration_range
      check (duration_months between 1 and 12) not valid;
  exception when duplicate_object then null; end;
end $$;

comment on column public.quotes.tariff_detail is 'Fiche Amas appliquée : catégorie, tranche, durée et lignes (RC, DR, IPT, prime nette, accessoires, taxe, CEDEAO, FGA, TTC)';
comment on column public.contracts.tariff_detail is 'Fiche Amas appliquée : catégorie, tranche, durée et lignes (RC, DR, IPT, prime nette, accessoires, taxe, CEDEAO, FGA, TTC)';

-- ------------------------------------------------ 4) véhicule assuré verrouillé
create or replace function public.protect_insured_vehicle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Serveur (service_role) et administrateurs : pas de restriction
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if (new.user_id is distinct from old.user_id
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

drop trigger if exists vehicles_protect_insured on public.vehicles;
create trigger vehicles_protect_insured before update on public.vehicles
  for each row execute function public.protect_insured_vehicle();

revoke execute on function public.protect_insured_vehicle() from public, anon, authenticated;

-- ----------------------------------------------------------- 5) statistiques
create or replace function public.admin_dashboard_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'clients',       (select count(*) from public.users where role = 'client'),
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
  where exists (select 1 from public.users, me where public.users.id = me.id and public.users.role in ('agent', 'admin'));
$$;
