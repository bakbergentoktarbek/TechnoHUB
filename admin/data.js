/* Local moderation adapter; ADMIN_DEMO is not a server-authorized identity. */
(() => {
  const D=SellerData;
  const sellerStatuses={PENDING_APPROVAL:'Тексеруде',APPROVED:'Мақұлданды',REJECTED:'Қабылданбады'};
  function log(d,kind,id,action,before,after,reason='') {
    (d.audit ||= []).unshift({id:D.id('audit'),actor:'ADMIN_DEMO',kind,entityId:id,action,before,after,reason,createdAt:new Date().toISOString()});
  }
  function decide(kind,id,approve,reason='') {
    const d=D.db(),items=kind==='seller'?d.sellers:d.products,item=items.find(x=>x.id===id);
    const pending=kind==='seller'?'PENDING_APPROVAL':'PENDING';
    if(!item||item.status!==pending)throw Error('Бұл жазба тексеруді күтпейді. Бетті жаңартыңыз.');
    reason=reason.trim();if(!approve&&!reason)throw Error('Қабылдамау себебін көрсетіңіз.');
    if(reason.length>1000)throw Error('Себеп мәтіні 1000 таңбадан аспауы керек.');
    if(approve&&kind==='product') {
      if(!d.sellers.some(s=>s.id===item.sellerId&&s.status==='APPROVED'))throw Error('Алдымен сатушы өтінімін мақұлдаңыз.');
      if(!item.name.trim()||!item.brand.trim()||!item.description.trim()||!D.categories[item.category]||!Number.isSafeInteger(item.price)||item.price<=0||!Number.isSafeInteger(item.stock)||item.stock<0||!item.images.length||!Object.values(item.characteristics).some(v=>v.trim()))throw Error('Тауар ақпараты толық емес. Сатушыға түзетуге қайтарыңыз.');
    }
    const target=approve?(kind==='seller'?'APPROVED':item.stock>0?'PUBLISHED':'OUT_OF_STOCK'):'REJECTED';
    log(d,kind,id,approve?'APPROVE':'REJECT',item.status,target,approve?'':reason);
    item.status=target;item.rejectionReason=approve?'':reason;item.updatedAt=new Date().toISOString();D.save(d);
  }
  function order(id,target) {
    const d=D.db(),o=d.orders.find(x=>x.id===id);if(!o)throw Error('Тапсырыс табылмады.');
    if(D.nextStatus[o.status]!==target&&!(target==='CANCELLED'&&['NEW','CONFIRMED'].includes(o.status)))throw Error('Бұл күйге ауысуға болмайды.');
    log(d,'order',id,'STATUS',o.status,target);o.status=target;D.save(d);
  }
  window.AdminData={sellerStatuses,decide,order};
})();
