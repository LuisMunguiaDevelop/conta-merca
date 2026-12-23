import type { BankAccount, CreateBankAccountInput, UpdateBankAccountInput } from "../../core/entities/bank-account.js";
import type { BankAccountRepository } from "../../core/ports/bank-account.repository.js";
import { neonPool } from "./neon.js";
type Row={id:string|number;name:string|null;bank_account:string|null};
export class NeonBankAccountRepository implements BankAccountRepository{
 async findAll():Promise<BankAccount[]>{const r=await neonPool.query<Row>("SELECT id,name,bank_account FROM public.bank_accounts ORDER BY id");return r.rows.map(row=>this.mapRow(row));}
 async findById(id:string):Promise<BankAccount|null>{const r=await neonPool.query<Row>("SELECT id,name,bank_account FROM public.bank_accounts WHERE id=$1",[id]);return r.rows[0]?this.mapRow(r.rows[0]):null;}
 async insert(input:CreateBankAccountInput):Promise<BankAccount>{const r=await neonPool.query<Row>("INSERT INTO public.bank_accounts(name,bank_account) VALUES($1,$2) RETURNING id,name,bank_account",[input.name??null,input.bankAccount??null]);if(!r.rows[0])throw new Error("The bank account insert did not return a record.");return this.mapRow(r.rows[0]);}
 async update(id:string,input:UpdateBankAccountInput):Promise<BankAccount|null>{const fields:string[]=[];const values:unknown[]=[];if(input.name!==undefined){values.push(input.name);fields.push(`name=$${values.length}`);}if(input.bankAccount!==undefined){values.push(input.bankAccount);fields.push(`bank_account=$${values.length}`);}if(!fields.length)return this.findById(id);values.push(id);const r=await neonPool.query<Row>(`UPDATE public.bank_accounts SET ${fields.join(",")} WHERE id=$${values.length} RETURNING id,name,bank_account`,values);return r.rows[0]?this.mapRow(r.rows[0]):null;}
 async delete(id:string):Promise<boolean>{const r=await neonPool.query("DELETE FROM public.bank_accounts WHERE id=$1",[id]);return(r.rowCount??0)>0;}
 private mapRow(row:Row):BankAccount{return{id:String(row.id),name:row.name,bankAccount:row.bank_account};}
}
