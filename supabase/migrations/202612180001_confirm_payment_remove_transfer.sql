create or replace function public.confirm_payment_and_remove_transfer(
  p_transfer_id bigint,
  p_payment_id bigint
)
returns void
language plpgsql
set search_path = public
as $$
declare
  transfer_amount numeric;
  payment_amount numeric;
begin
  select amount
  into transfer_amount
  from public.transfers
  where id = p_transfer_id
    and confirmed = false
  for update;

  if not found then
    raise exception 'Transfer % was not found or is no longer pending.', p_transfer_id;
  end if;

  select amount
  into payment_amount
  from public.payments
  where id = p_payment_id
    and confirmed = false
  for update;

  if not found then
    raise exception 'Payment % was not found or is already confirmed.', p_payment_id;
  end if;

  if payment_amount is distinct from transfer_amount then
    raise exception 'Payment % does not match transfer %.', p_payment_id, p_transfer_id;
  end if;

  update public.payments
  set confirmed = true
  where id = p_payment_id;

  delete from public.transfers
  where id = p_transfer_id;
end;
$$;

revoke all on function public.confirm_payment_and_remove_transfer(bigint, bigint) from public;
grant execute on function public.confirm_payment_and_remove_transfer(bigint, bigint) to authenticated;

grant delete on table public.transfers to authenticated;
create policy "Authenticated users can delete transfers"
  on public.transfers
  for delete
  to authenticated
  using (true);
