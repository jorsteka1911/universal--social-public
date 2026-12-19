-- ⚠️ PROPUESTA — NO APLICADA. Requiere autorización expresa del propietario.
-- Objetivo: rendimiento (aviso "auth_rls_initplan" del asesor de Supabase).
-- Cambia auth.uid() por (select auth.uid()) para que Postgres lo calcule UNA vez
-- por consulta en lugar de una vez por fila. NO cambia quién puede ver o modificar qué:
-- la condición es la misma; solo cambia cómo se evalúa.
-- Generado el 19/12/2026 desde pg_policies (34 reglas; el asesor cuenta 33 avisos
-- porque agrupa algunas). Todo va en UNA transacción: si una falla, no cambia nada.
-- Antes de aplicar: copia de pg_policies y prueba con ROLLBACK (como en perfiles).
-- Reversión: supabase/propuestas/20261219_rls_auth_uid_initplan.down.sql
BEGIN;
ALTER POLICY gyste_call_invites_select ON public.gyste_call_invites USING (((recipient_id = (select auth.uid())) OR (caller_id = (select auth.uid()))));
ALTER POLICY gyste_comments_delete_own ON public.gyste_comments USING ((user_id = (select auth.uid())));
ALTER POLICY gyste_comments_insert_own ON public.gyste_comments WITH CHECK ((user_id = (select auth.uid())));
ALTER POLICY gyste_follows_delete_own ON public.gyste_follows USING ((follower_id = (select auth.uid())));
ALTER POLICY gyste_follows_insert_own ON public.gyste_follows WITH CHECK ((follower_id = (select auth.uid())));
ALTER POLICY hidden_moderator_insert ON public.gyste_hidden_posts WITH CHECK ((( SELECT gyste_private.is_moderator() AS is_moderator) AND (hidden_by = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM gyste_reports r WHERE (r.post_id = gyste_hidden_posts.post_id)))));
ALTER POLICY gyste_messages_insert_sender ON public.gyste_messages WITH CHECK ((sender_id = (select auth.uid())));
ALTER POLICY gyste_messages_read_participant ON public.gyste_messages USING (((sender_id = (select auth.uid())) OR (recipient_id = (select auth.uid()))));
ALTER POLICY gyste_messages_update_recipient ON public.gyste_messages USING ((recipient_id = (select auth.uid()))) WITH CHECK ((recipient_id = (select auth.uid())));
ALTER POLICY gyste_notifications_read_own ON public.gyste_notifications USING ((user_id = (select auth.uid())));
ALTER POLICY gyste_notifications_update_own ON public.gyste_notifications USING ((user_id = (select auth.uid()))) WITH CHECK ((user_id = (select auth.uid())));
ALTER POLICY audience_owner_insert ON public.gyste_post_audience WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1 FROM posts p WHERE ((p.id = gyste_post_audience.post_id) AND (p.user_id = (select auth.uid())) AND (p.audience = ANY (ARRAY['selected'::text, 'except'::text])))))));
ALTER POLICY presence_insert ON public.gyste_presence WITH CHECK ((user_id = (select auth.uid())));
ALTER POLICY presence_read ON public.gyste_presence USING (((user_id = (select auth.uid())) OR (visible AND gyste_private.can_contact(user_id) AND (EXISTS ( SELECT 1 FROM gyste_messages m WHERE (((m.sender_id = (select auth.uid())) AND (m.recipient_id = gyste_presence.user_id)) OR ((m.recipient_id = (select auth.uid())) AND (m.sender_id = gyste_presence.user_id))))))));
ALTER POLICY presence_update ON public.gyste_presence USING ((user_id = (select auth.uid()))) WITH CHECK ((user_id = (select auth.uid())));
ALTER POLICY gyste_profiles_insert_own ON public.gyste_profiles WITH CHECK ((user_id = (select auth.uid())));
ALTER POLICY gyste_profiles_update_own ON public.gyste_profiles USING ((user_id = (select auth.uid()))) WITH CHECK ((user_id = (select auth.uid())));
ALTER POLICY push_delete_own ON public.gyste_push_subscriptions USING (((select auth.uid()) = user_id));
ALTER POLICY push_insert_own ON public.gyste_push_subscriptions WITH CHECK (((select auth.uid()) = user_id));
ALTER POLICY push_update_own ON public.gyste_push_subscriptions USING (((select auth.uid()) = user_id)) WITH CHECK (((select auth.uid()) = user_id));
ALTER POLICY gyste_spaces_create_own ON public.gyste_spaces WITH CHECK ((owner_id = (select auth.uid())));
ALTER POLICY gyste_spaces_update_own ON public.gyste_spaces USING ((owner_id = (select auth.uid()))) WITH CHECK ((owner_id = (select auth.uid())));
ALTER POLICY stories_visible ON public.gyste_stories USING (((expires_at > now()) AND gyste_private.can_contact(user_id) AND ((user_id = (select auth.uid())) OR (audience = 'members'::text) OR ((audience = 'mutual'::text) AND gyste_private.audience_allowed(id, user_id, 'friends'::text)))));
ALTER POLICY gyste_story_poll_votes_insert_visible ON public.gyste_story_poll_votes WITH CHECK (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM gyste_story_polls p WHERE ((p.id = gyste_story_poll_votes.poll_id) AND gyste_story_visible(p.story_id) AND (gyste_story_poll_votes.option_index >= 0) AND (gyste_story_poll_votes.option_index < jsonb_array_length(p.options)))))));
ALTER POLICY gyste_story_poll_votes_select_own ON public.gyste_story_poll_votes USING (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM gyste_story_polls p WHERE ((p.id = gyste_story_poll_votes.poll_id) AND gyste_story_visible(p.story_id))))));
ALTER POLICY gyste_story_poll_votes_update_own_visible ON public.gyste_story_poll_votes USING (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM gyste_story_polls p WHERE ((p.id = gyste_story_poll_votes.poll_id) AND gyste_story_visible(p.story_id)))))) WITH CHECK (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM gyste_story_polls p WHERE ((p.id = gyste_story_poll_votes.poll_id) AND gyste_story_visible(p.story_id) AND (gyste_story_poll_votes.option_index >= 0) AND (gyste_story_poll_votes.option_index < jsonb_array_length(p.options)))))));
ALTER POLICY gyste_story_polls_insert_own_story ON public.gyste_story_polls WITH CHECK (((created_by = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM gyste_stories s WHERE ((s.id = gyste_story_polls.story_id) AND (s.user_id = (select auth.uid())) AND (s.expires_at > now()))))));
ALTER POLICY perfiles_actualizar_propietario ON public.perfiles USING (((select auth.uid()) = id)) WITH CHECK (((select auth.uid()) = id));
ALTER POLICY photo_update_type ON public.photo_reactions USING (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM posts p WHERE (p.id = photo_reactions.post_id))))) WITH CHECK (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1 FROM posts p WHERE (p.id = photo_reactions.post_id)))));
ALTER POLICY "Users can create their own posts" ON public.posts WITH CHECK (((select auth.uid()) = user_id));
ALTER POLICY "Users can delete their own posts" ON public.posts USING (((select auth.uid()) = user_id));
ALTER POLICY "Borrar reacciones" ON public.reactions USING (((select auth.uid()) = user_id));
ALTER POLICY "Insertar reacciones" ON public.reactions WITH CHECK (((select auth.uid()) = user_id));
ALTER POLICY "Lectura de reacciones propias" ON public.reactions USING (((select auth.uid()) = user_id));
COMMIT;
