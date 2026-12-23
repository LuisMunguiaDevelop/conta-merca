import type { CreateOrderProductInput, OrderProduct, UpdateOrderProductInput } from "../../core/entities/order-product.js";
import type { OrderProductRepository } from "../../core/ports/order-product.repository.js";
import { neonPool } from "./neon.js";
type Row = { id:string|number; order:string|number; product_name:string|null; quantity:number|null; unity_price:string|number|null };
const select = "SELECT id, \"order\", product_name, quantity, unity_price FROM public.order_products";
export class NeonOrderProductRepository implements OrderProductRepository {
  async findAll(): Promise<OrderProduct[]> { const r=await neonPool.query<Row>(`${select} ORDER BY id`); return r.rows.map(row=>this.mapRow(row)); }
  async findById(id:string):Promise<OrderProduct|null>{const r=await neonPool.query<Row>(`${select} WHERE id=$1`,[id]);return r.rows[0]?this.mapRow(r.rows[0]):null;}
  async insert(input:CreateOrderProductInput):Promise<OrderProduct>{const r=await neonPool.query<Row>("INSERT INTO public.order_products (\"order\", product_name, quantity, unity_price) VALUES ($1,$2,$3,$4) RETURNING id, \"order\", product_name, quantity, unity_price",[input.order,input.productName??null,input.quantity??null,input.unityPrice??null]);if(!r.rows[0])throw new Error("The order product insert did not return a record.");return this.mapRow(r.rows[0]);}
  async update(id:string,input:UpdateOrderProductInput):Promise<OrderProduct|null>{const fields:string[]=[];const values:unknown[]=[];if(input.productName!==undefined){values.push(input.productName);fields.push(`product_name=$${values.length}`);}if(input.quantity!==undefined){values.push(input.quantity);fields.push(`quantity=$${values.length}`);}if(input.unityPrice!==undefined){values.push(input.unityPrice);fields.push(`unity_price=$${values.length}`);}if(!fields.length)return this.findById(id);values.push(id);const r=await neonPool.query<Row>(`UPDATE public.order_products SET ${fields.join(",")} WHERE id=$${values.length} RETURNING id, "order", product_name, quantity, unity_price`,values);return r.rows[0]?this.mapRow(r.rows[0]):null;}
  async delete(id:string):Promise<boolean>{const r=await neonPool.query("DELETE FROM public.order_products WHERE id=$1",[id]);return(r.rowCount??0)>0;}
  private mapRow(row:Row):OrderProduct{return{id:String(row.id),order:String(row.order),productName:row.product_name,quantity:row.quantity,unityPrice:row.unity_price===null?null:String(row.unity_price)};}
}
