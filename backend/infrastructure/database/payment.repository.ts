import type { CreatePaymentInput, Payment, UpdatePaymentInput } from "../../core/entities/payment.js";
import type { PaymentRepository } from "../../core/ports/payment.repository.js";
import { neonPool } from "./neon.js";
type Row={id:string|number;created_at:string|Date;"order":string|number|null;amount:string|number|null;type:string|null;description:string|null;date:string|Date|null;confirmed:boolean|null;account:string|number|null;cents_adjustment:boolean|null};
export class NeonPaymentRepository implements PaymentRepository{
 async findAll():Promise<Payment[]>{const r=await neonPool.query<Row>('SELECT id,created_at,"order",amount,type,description,date,confirmed,account,cents_adjustment FROM public.payments ORDER BY id');return r.rows.map(row=>this.mapRow(row));}
 async findById(id:string):Promise<Payment|null>{const r=await neonPool.query<Row>('SELECT id,created_at,"order",amount,type,description,date,confirmed,account,cents_adjustment FROM public.payments WHERE id=$1',[id]);return r.rows[0]?this.mapRow(r.rows[0]):null;}
 async insert(input:CreatePaymentInput):Promise<Payment>{
   if(!input.order)throw new Error("Order id is required.");
   const inserted=await neonPool.query<{id:string|number}>(
     "SELECT public.add_payment($1,$2,$3,$4,$5::date,$6,$7) AS id",
     [input.order,input.amount??null,input.type??null,input.description??null,input.date??null,input.confirmed??false,input.account??null],
   );
   const paymentId=inserted.rows[0]?.id;
   if(paymentId===undefined)throw new Error("The payment insert did not return a record.");
   const payment=await this.findById(String(paymentId));
   if(!payment)throw new Error("The payment insert did not return a record.");
   return payment;
 }
 async update(id:string,input:UpdatePaymentInput):Promise<Payment|null>{
   if(input.confirmed===true){
     await neonPool.query("SELECT public.confirm_payment($1)",[id]);
     const confirmedPayment=await this.findById(id);
     const fields:string[]=[];const values:unknown[]=[];const map:Record<string,string>={order:'"order"',amount:"amount",type:"type",description:"description",date:"date",account:"account",centsAdjustment:"cents_adjustment"};
     for(const[key,column]of Object.entries(map)){if((input as Record<string,unknown>)[key]!==undefined){values.push((input as Record<string,unknown>)[key]);fields.push(`${column}=$${values.length}`);}}
     if(fields.length){values.push(id);await neonPool.query(`UPDATE public.payments SET ${fields.join(",")} WHERE id=$${values.length}`,values);}
     return this.findById(id);
   }
   const fields:string[]=[];const values:unknown[]=[];const map:Record<string,string>={order:'"order"',amount:"amount",type:"type",description:"description",date:"date",confirmed:"confirmed",account:"account",centsAdjustment:"cents_adjustment"};
   for(const[key,column]of Object.entries(map)){if((input as Record<string,unknown>)[key]!==undefined){values.push((input as Record<string,unknown>)[key]);fields.push(`${column}=$${values.length}`);}}
   if(!fields.length)return this.findById(id);
   values.push(id);
   const r=await neonPool.query<Row>(`UPDATE public.payments SET ${fields.join(",")} WHERE id=$${values.length} RETURNING id,created_at,"order",amount,type,description,date,confirmed,account,cents_adjustment`,values);
   if(r.rows[0]?.order)await neonPool.query("SELECT public.recalculate_order_payment($1)",[r.rows[0].order]);
   return r.rows[0]?this.mapRow(r.rows[0]):null;
 }
 async delete(id:string):Promise<boolean>{
   const existing=await this.findById(id);
   const r=await neonPool.query("DELETE FROM public.payments WHERE id=$1",[id]);
   const deleted=(r.rowCount??0)>0;
   if(deleted&&existing?.order)await neonPool.query("SELECT public.recalculate_order_payment($1)",[existing.order]);
   return deleted;
 }
 private mapRow(row:Row):Payment{return{id:String(row.id),createdAt:row.created_at instanceof Date?row.created_at.toISOString():String(row.created_at),order:row.order===null?null:String(row.order),amount:row.amount===null?null:String(row.amount),type:row.type,description:row.description,date:row.date===null?null:(row.date instanceof Date?row.date.toISOString().slice(0,10):String(row.date)),confirmed:row.confirmed??false,account:row.account===null?null:String(row.account),centsAdjustment:row.cents_adjustment??false};}
}
