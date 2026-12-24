-- ============================================================================
--  Fotos enviadas pelo painel no Supabase Storage (bucket "fotos")
--  Antes, cada foto ia dentro dos dados (texto base64 de 100–200 KB) e todo
--  visitante baixava todas elas ao abrir qualquer página. Agora o painel envia a
--  foto para cá e guarda só o endereço dela.
--
--  Precisa do supabase/lojas-parceiras.sql já rodado (usa is_admin() e lojas).
--  Pode rodar mais de uma vez.
-- ============================================================================

-- Bucket público (qualquer um vê as fotos), até 3 MB por foto, só imagens.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 3145728, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Quem envia: o admin (qualquer pasta) e o lojista (só a pasta dele,
-- lojas/<id do login>/...). Só o admin troca ou apaga.
drop policy if exists "fotos: admin envia" on storage.objects;
drop policy if exists "fotos: admin altera" on storage.objects;
drop policy if exists "fotos: admin apaga" on storage.objects;
drop policy if exists "fotos: lojista envia" on storage.objects;

create policy "fotos: admin envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.is_admin());
create policy "fotos: admin altera" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and public.is_admin()) with check (bucket_id = 'fotos' and public.is_admin());
create policy "fotos: admin apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and public.is_admin());
create policy "fotos: lojista envia" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = 'lojas'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (select 1 from public.lojas l where l.dono = auth.uid())
  );
