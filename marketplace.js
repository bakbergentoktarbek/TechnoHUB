/* Local educational marketplace adapter. Not authentication or authorization. */
(() => {
  const key = 'technohub-marketplace-v1';
  const labels = ['Қабылданды','Жинақталуда','Жолда','Жеткізілді'];
  function read() { try { const d = JSON.parse(localStorage.getItem(key)); return d?.version === 1 ? d : null; } catch { return null; } }
  function write(d) { localStorage.setItem(key, JSON.stringify(d)); }
  function toCatalog(p) {
    return {id:p.id,sellerId:p.sellerId,name:p.name,brand:p.brand,category:p.category,
      categoryName:({laptops:'Ноутбуктер',smartphones:'Смартфондар',audio:'Аудио',accessories:'Аксессуарлар'})[p.category],
      price:p.price,oldPrice:null,badge:null,tags:Object.values(p.characteristics).slice(0,3),image:p.images[0],
      subtitle:p.description,specs:p.characteristics,specSummary:Object.values(p.characteristics).slice(0,3).join(' · '),
      displaySummary:p.characteristics['Экран'] || '',stock:p.stock};
  }
  function applyCatalog(catalog) {
    const d=read(); if(!d) return;
    for(const p of d.products) {
      const i=catalog.findIndex(x=>x.id===p.id);
      const allowed=p.status==='PUBLISHED' && p.stock>0 && p.images.length && d.sellers.some(s=>s.id===p.sellerId && s.status==='APPROVED');
      if(allowed) {const item=toCatalog(p); if(i<0)catalog.push(item);else catalog[i]=item;}
      else if(i>=0) catalog.splice(i,1);
    }
    for(const pid of d.deletedIds||[]){const i=catalog.findIndex(p=>p.id===pid);if(i>=0)catalog.splice(i,1);}
  }
  function splitOrder(order, phone) {
    const d=read(); if(!d) return;
    const grouped={};
    order.items.forEach(item=>{const p=d.products.find(p=>p.id===item.id);if(!p)return;(grouped[p.sellerId] ||= []).push({...item,sellerId:p.sellerId});});
    const parts=Object.entries(grouped).map(([sellerId,items],i)=>({id:`TH-${order.id}-${i+1}`,parentOrderId:order.id,sellerId,items,subtotal:items.reduce((s,x)=>s+x.price*x.quantity,0),status:'NEW',createdAt:new Date().toISOString(),buyerName:'Сатып алушы',phone,demo:false}));
    if(!parts.length)return;
    d.orders.unshift(...parts); write(d);
  }
  function orderParts(id) {const d=read();return d ? d.orders.filter(o=>o.parentOrderId===id).map(o=>({...o,storeName:d.sellers.find(s=>s.id===o.sellerId)?.storeName || 'Дүкен'})) : [];}
  const statusIndex=s=>({NEW:0,CONFIRMED:0,PACKED:1,SHIPPED:2,DELIVERED:3,CANCELLED:0})[s] ?? 0;
  function syncOrders(orders) {
    orders.forEach(order=>{const parts=orderParts(order.id);if(parts.length)order.status=Math.min(...parts.map(p=>statusIndex(p.status)));});
  }
  window.Marketplace={key,read,write,applyCatalog,splitOrder,orderParts,statusIndex,labels,toCatalog};
  window.Marketplace.syncOrders=syncOrders;
})();
