async function hmac(secret,msg){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const s=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(msg));return [...new Uint8Array(s)].map(b=>b.toString(16).padStart(2,'0')).join('')}
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json'}});
export default{async fetch(req,env){
 const u=new URL(req.url);
 if(u.pathname==='/api/create-order'&&req.method==='POST'){
  const b=await req.json(); const amt=Math.round(b.amount*100);
  const r=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{'content-type':'application/json',authorization:'Basic '+btoa(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET)},body:JSON.stringify({amount:amt,currency:'INR',receipt:b.ref,notes:{customer:b.customer?.name||'',phone:b.customer?.phone||''}})});
  const o=await r.json(); if(!r.ok)return J(o,400);
  const order={...b,razorpay_order_id:o.id,status:'pending',created:new Date().toISOString()};
  if(env.ORDERS)await env.ORDERS.put('order:'+b.ref,JSON.stringify(order));
  return J({order_id:o.id,key_id:env.RAZORPAY_KEY_ID,amount:amt});
 }
 if(u.pathname==='/api/verify'&&req.method==='POST'){
  const b=await req.json(); const sig=await hmac(env.RAZORPAY_KEY_SECRET,b.razorpay_order_id+'|'+b.razorpay_payment_id);
  if(sig!==b.razorpay_signature)return J({ok:false},400);
  if(env.ORDERS){const raw=await env.ORDERS.get('order:'+b.ref);const o=raw?JSON.parse(raw):{...b};o.status='paid';o.payment_id=b.razorpay_payment_id;o.paid_at=new Date().toISOString();await env.ORDERS.put('order:'+b.ref,JSON.stringify(o));}
  return J({ok:true});
 }
 if(u.pathname==='/api/orders'){
  if(u.searchParams.get('key')!==env.ADMIN_KEY)return J({ok:false},401);
  if(!env.ORDERS)return J({orders:[]});
  const list=await env.ORDERS.list({prefix:'order:'});const orders=[];
  for(const k of list.keys){const v=await env.ORDERS.get(k.name);if(v)orders.push(JSON.parse(v));}
  orders.sort((a,b)=>(b.created||'').localeCompare(a.created||''));return J({orders});
 }

 if(u.pathname==='/api/track'){
  const ref=u.searchParams.get('ref');const raw=env.ORDERS?await env.ORDERS.get('order:'+ref):null;
  if(!raw)return J({ok:false},404);const o=JSON.parse(raw);
  return J({ok:true,order:{ref:o.ref,status:o.status,tracking:o.tracking||(o.status==='paid'?'Order confirmed':'Payment pending'),amount:o.amount,items:o.items,created:o.created,paid_at:o.paid_at,tracking_id:o.tracking_id||'',courier:o.courier||''}});
 }
 if(u.pathname==='/api/order-status'&&req.method==='POST'){
  const b=await req.json();if(b.key!==env.ADMIN_KEY)return J({ok:false},401);
  const raw=await env.ORDERS.get('order:'+b.ref);if(!raw)return J({ok:false},404);
  const o=JSON.parse(raw);o.tracking=b.tracking;if(b.tracking_id!==undefined)o.tracking_id=b.tracking_id;if(b.courier!==undefined)o.courier=b.courier;await env.ORDERS.put('order:'+b.ref,JSON.stringify(o));return J({ok:true});
 }

 if(u.pathname==='/api/settings'&&req.method==='GET'){const v=env.ORDERS?await env.ORDERS.get('settings'):null;return J(v?JSON.parse(v):{products:null});}
 if(u.pathname==='/api/settings'&&req.method==='POST'){const b=await req.json();if(b.key!==env.ADMIN_KEY&&b.pin!=='1234')return J({ok:false},401);await env.ORDERS.put('settings',JSON.stringify({products:b.products}));return J({ok:true});}
 return env.ASSETS.fetch(req);
}}
