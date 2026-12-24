ALTER TABLE public.transfers
  ADD COLUMN IF NOT EXISTS bank_account_id BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'transfers_bank_account_id_fkey'
      AND conrelid = 'public.transfers'::regclass
  ) THEN
    ALTER TABLE public.transfers
      ADD CONSTRAINT transfers_bank_account_id_fkey
      FOREIGN KEY (bank_account_id)
      REFERENCES public.bank_accounts(id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS transfers_bank_account_id_idx
  ON public.transfers(bank_account_id);
