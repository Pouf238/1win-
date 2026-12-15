-- ============================================================================
-- Amas Assurances — Migration 0009 : nouvelle marque + verrouillage des rôles
-- ============================================================================
-- 1) Marque : préfixe des numéros de contrat, message de bienvenue, couleur par
--    défaut. Les contrats déjà émis (préfixe AC-) restent valides et vérifiables.
-- 2) Sécurité : un utilisateur ne peut plus devenir admin/agent par lui-même :
--    a. le rôle n'est plus lu depuis les métadonnées d'inscription (modifiables
--       par n'importe quel client qui appelle l'API Auth) ;
--    b. un utilisateur ne peut plus modifier role / referral_code / referred_by
--       sur sa propre ligne (la policy users_update_self autorisait toutes les
--       colonnes).
-- ============================================================================

-- ------------------------------------------------------------------ 1) Marque
alter table public.contracts
  alter column contract_number set default
    'AMAS-' || to_char(now(),'YYYY') || '-' || lpad((floor(random()*900000)+100000)::text, 6, '0');

alter table public.insurance_companies
  alter column brand_color set default '#1B42A1';

-- ------------------------------------------- 2a) profil créé à l'inscription
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare ref_code text; referrer uuid;
begin
  ref_code := coalesce(new.raw_user_meta_data->>'referral_code', null);
  if ref_code is not null then
    select id into referrer from public.users where referral_code = ref_code;
  end if;

  -- Tout nouveau compte est 'client'. La promotion agent/admin se fait côté
  -- serveur (SQL editor, service_role ou un admin connecté).
  insert into public.users (id, full_name, email, phone, role, referral_code, referred_by)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', new.phone),
    'client',
    public.gen_referral_code(coalesce(new.raw_user_meta_data->>'full_name','AM')),
    referrer
  );

  if referrer is not null then
    insert into public.referrals (referrer_id, referred_id, code, status)
    values (referrer, new.id, ref_code, 'joined');
  end if;

  insert into public.notifications (user_id, title, body, icon, category)
  values (new.id, 'Bienvenue sur Amas Assurances', 'Ajoutez un véhicule pour obtenir votre premier devis.', 'shield', 'welcome');

  return new;
end $$;

-- ------------------------------- 2b) colonnes protégées de public.users
-- Autorisé sans restriction : connexions sans utilisateur (SQL editor,
-- migrations, service_role des Edge Functions) et administrateurs.
create or replace function public.protect_user_privileged_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.referral_code is distinct from old.referral_code
     or new.referred_by is distinct from old.referred_by then
    raise exception 'Modification non autorisée d''un champ protégé du profil'
      using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists users_protect_privileged on public.users;
create trigger users_protect_privileged before update on public.users
  for each row execute function public.protect_user_privileged_columns();
