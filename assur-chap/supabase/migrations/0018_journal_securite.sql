-- ============================================================================
-- Amas Assurances — 0018 : la sécurité des comptes de l'équipe au journal
--
--  1) Mot de passe changé : consigné par la base elle-même, quel que soit le
--     chemin (écran « Mon compte », lien « Mot de passe oublié ? », tableau de
--     bord Supabase). Seuls les comptes de l'équipe figurent au journal.
--  2) Code de sécurité activé ou retiré : l'application le signale, la base
--     vérifie que c'est vrai avant de l'écrire (log_event accepte deux
--     événements de plus).
--
-- Rejouable sans risque. Si 0016 est rejouée plus tard, rejouer celle-ci
-- ensuite (0016 redéfinit log_event sans ces deux événements).
-- ============================================================================

-- ------------------------------------------------- 1) mot de passe changé
-- Le service d'authentification écrit le nouveau mot de passe (chiffré) dans
-- auth.users : c'est là que la base le constate. Le journal ne doit jamais
-- empêcher un changement de mot de passe : toute erreur d'écriture est ignorée.
-- (Si l'hébergeur change un jour sa méthode de chiffrement, il rechiffre le mot
-- de passe à la connexion suivante : une ligne « mot de passe changé » peut
-- alors apparaître sans action de la personne.)
create or replace function public.audit_password_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role public.user_role;
  v_name text;
begin
  if new.encrypted_password is not distinct from old.encrypted_password then
    return new;
  end if;
  begin
    select u.role, u.full_name into v_role, v_name from public.users u where u.id = new.id;
    if v_role in ('agent', 'admin') then
      perform public.audit_write('mot_de_passe_modifie', 'user', new.id::text,
        jsonb_build_object('compte', public.clean_line(v_name)), new.id);
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;

do $$
begin
  drop trigger if exists on_auth_user_password_changed on auth.users;
  create trigger on_auth_user_password_changed after update on auth.users
    for each row when (old.encrypted_password is distinct from new.encrypted_password)
    execute function public.audit_password_change();
exception when insufficient_privilege then
  raise notice 'Journal des mots de passe : déclencheur non créé (droits insuffisants sur auth.users). Le reste de la migration est appliqué.';
end $$;

-- --------------------------------------- 2) code de sécurité activé / retiré
create or replace function public.log_event(p_action text, p_detail jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  u public.users%rowtype;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_detail jsonb := p_detail;
  v_security boolean;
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
  if v_action not in ('connexion', 'deconnexion', 'export', 'impression', 'verrouillage', 'import',
                      'code_active', 'code_desactive') then
    raise exception 'Événement inconnu' using errcode = 'P0001';
  end if;
  v_security := v_action in ('code_active', 'code_desactive');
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
  -- Sécurité du compte : la base n'écrit que ce qu'elle constate elle-même
  if v_security then
    if (v_action = 'code_active') <> exists (
         select 1 from auth.mfa_factors f where f.user_id = uid and f.status = 'verified') then
      return;
    end if;
    v_detail := jsonb_build_object('compte', public.clean_line(u.full_name));
  end if;
  -- Anti-inondation : au-delà de 240 événements par heure, on n'écrit plus
  if public.hit_rate_limit('journal:' || uid::text, 240, 3600) > 0 then
    return;
  end if;
  if v_detail is not null and (jsonb_typeof(v_detail) <> 'object' or char_length(v_detail::text) > 1000) then
    v_detail := jsonb_build_object('tronque', true);
  end if;
  if v_security then
    perform public.audit_write(v_action, 'user', uid::text, v_detail);
  else
    perform public.audit_write(v_action, null, null, v_detail);
  end if;
end $$;

-- ---------------------------------------------------------- 3) privilèges
revoke execute on function public.audit_password_change() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Rien à redéployer côté fonctions. Dans Supabase (Authentication) :
--   - URL Configuration : ajouter l'adresse de gestion.html et de app.html aux
--     « Redirect URLs » (le lien « Mot de passe oublié ? » y ramène la personne) ;
--   - Emails : traduire le modèle « Reset password » et brancher un service
--     d'envoi (SMTP) : l'envoi intégré de Supabase est limité à quelques
--     messages par heure.
-- ----------------------------------------------------------------------------
