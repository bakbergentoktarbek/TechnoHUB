/* All demo fixtures are isolated here; user data uses the same local adapter. */
(() => {
  const M=Marketplace;
  const categories={laptops:'Ноутбуктер',smartphones:'Смартфондар',audio:'Аудио',accessories:'Аксессуарлар'};
  const productStatuses={DRAFT:'Нобай',PENDING:'Тексеруде',PUBLISHED:'Жарияланды',OUT_OF_STOCK:'Қоймада жоқ',UNPUBLISHED:'Сатылымнан алынды',REJECTED:'Қабылданбады'};
  const orderStatuses={NEW:'Жаңа',CONFIRMED:'Расталды',PACKED:'Жинақталды',SHIPPED:'Жолда',DELIVERED:'Жеткізілді',CANCELLED:'Бас тартылды'};
  const nextStatus={NEW:'CONFIRMED',CONFIRMED:'PACKED',PACKED:'SHIPPED',SHIPPED:'DELIVERED'};
  const nextLabel={NEW:'Тапсырысты растау',CONFIRMED:'Жинақталғанын белгілеу',PACKED:'Жөнелтілгенін белгілеу',SHIPPED:'Жеткізілгенін белгілеу'};
  const id=prefix=>prefix+'-'+crypto.randomUUID();
  function seed() {
    const fixtures=TechnoHubSeed.map((p,i)=>({id:p.id,sellerId:i===1?'seller-other':'seller-demo',name:p.name,category:p.category,brand:p.brand,
      description:`${categories[p.category]} санатындағы ${p.name}. Сипаттамаларымен танысып, өзіңізге қажетті тауарды таңдаңыз.`,
      price:p.price,stock:12-i,images:['../'+p.image],characteristics:{...p.specs},status:'PUBLISHED',rejectionReason:'',sku:'TH-'+(101+i),createdAt:'2026-10-01T09:00:00Z',updatedAt:'2026-10-07T09:00:00Z',demo:true}));
    // Stored paths must resolve from the buyer root as well as /seller/.
    fixtures.forEach(p=>{p.images=p.images.map(x=>x.replace(/^\.\.\//,''));Object.keys(p.characteristics).forEach(k=>{p.characteristics[k]=p.characteristics[k].replace(' (In-ear)','').replace(' (Over-ear)','').replace('Basic ANC','Негізгі ANC').replace('Active ANC Pro','Белсенді ANC').replace('Lossless Audio','Жоғалтусыз дыбыс').replace('Space Gray','Сұр').replace(/(\d+)-core CPU/g,'$1 ядролы CPU').replace(/(\d+)-core GPU/g,'$1 ядролы GPU');});});
    const laptop=fixtures.find(p=>p.id==='macbook-pro-14-m3'), audio=fixtures.find(p=>p.id==='studio-headphones-pro');
    const extra=[['draft','DRAFT'],['pending','PENDING'],['rejected','REJECTED'],['empty','OUT_OF_STOCK']].map(([suffix,status],i)=>({...audio,id:'demo-'+suffix,name:'Studio Headphones Pro',status,stock:status==='OUT_OF_STOCK'?0:4,rejectionReason:status==='REJECTED'?'Тауар сипаттамалары толық емес. Қосылу түрін және жұмыс уақытын көрсетіңіз.':'',sku:'TH-'+(201+i)}));
    const order=(n,p,status,day)=>({id:'TH-'+n+'-1',parentOrderId:'TH-'+n,sellerId:'seller-demo',items:[{id:p.id,name:p.name,price:p.price,quantity:1,image:p.images[0]}],subtotal:p.price,status,createdAt:`2026-10-${day}T09:00:00Z`,buyerName:n===1042?'Асан Б.':'Айдос Қ.',phone:'+7 707 000 00 00',demo:true});
    return {version:1,sellers:[{id:'seller-demo',userId:'user-demo',storeName:'TechnoHub дүкені',description:'Ноутбуктер мен аудио құрылғылар дүкені.',phone:'+7 707 123 45 67',email:'store@example.kz',logo:'',status:'APPROVED',profile:{firstName:'Асан',lastName:'Болатов',email:'asan@example.kz',phone:'+7 707 123 45 67'}},{id:'seller-other',userId:'user-other',storeName:'Екінші дүкен',status:'APPROVED'}],products:[...fixtures,...extra],orders:[order(1042,laptop,'NEW','07'),order(1041,audio,'SHIPPED','06'),order(1039,audio,'DELIVERED','02'),{...order(1040,fixtures[1],'NEW','05'),id:'TH-1040-2',sellerId:'seller-other'}],reviews:[{id:'review-1',sellerId:'seller-demo',productId:laptop.id,name:'Айдос',rating:5,text:'Ноутбук тез жеткізілді, бәрі жақсы жұмыс істейді.',createdAt:'2026-10-07',reply:''},{id:'review-2',sellerId:'seller-demo',productId:audio.id,name:'Әлия',rating:4,text:'Дыбысы жақсы, қаптамасы бүтін келді.',createdAt:'2026-10-06',reply:''}]};
  }
  function db(){let d=M.read();if(!d){d=seed();M.write(d);}return d;}
  function save(d){M.write(d);window.dispatchEvent(new Event('seller-data-change'));}
  function activeId(){return sessionStorage.getItem('technohub-seller-id') || 'seller-demo';}
  function seller(){return db().sellers.find(s=>s.id===activeId());}
  function approved(){return seller()?.status==='APPROVED';}
  function ownedProducts(){return db().products.filter(p=>p.sellerId===activeId());}
  function ownedOrders(){return db().orders.filter(o=>o.sellerId===activeId());}
  function changeProduct(p){if(!approved() || p.sellerId!==activeId())throw Error('Бұл тауарға қолжетімділік жоқ.');const d=db();const i=d.products.findIndex(x=>x.id===p.id);if(i>=0 && d.products[i].sellerId!==activeId())throw Error('Бұл тауарға қолжетімділік жоқ.');p.updatedAt=new Date().toISOString();if(i<0)d.products.push(p);else d.products[i]=p;save(d);}
  function deleteProduct(pid){const d=db(),p=d.products.find(p=>p.id===pid&&p.sellerId===activeId());if(!p || !approved())throw Error('Тауар табылмады.');if(!['DRAFT','REJECTED','UNPUBLISHED'].includes(p.status))throw Error('Алдымен тауарды сатылымнан алыңыз.');d.products=d.products.filter(x=>x.id!==pid);(d.deletedIds ||= []).push(pid);save(d);}
  function updateOrder(oid,target){const d=db(),o=d.orders.find(x=>x.id===oid&&x.sellerId===activeId());if(!o||!approved())throw Error('Тапсырыс табылмады.');if(nextStatus[o.status]!==target && !(target==='CANCELLED'&&['NEW','CONFIRMED'].includes(o.status)))throw Error('Бұл күйге ауысуға болмайды.');o.status=target;save(d);}
  function register(fields){const d=db();if(d.sellers.some(s=>s.email?.toLowerCase()===fields.email.toLowerCase()))throw Error('Бұл электрондық поштаға өтінім берілген.');const s={...fields,id:id('seller'),userId:id('user'),status:'PENDING_APPROVAL',description:'',logo:'',profile:{firstName:fields.name,lastName:'',email:fields.email,phone:fields.phone}};d.sellers.push(s);save(d);sessionStorage.setItem('technohub-seller-id',s.id);return s;}
  window.SellerData={roles:{BUYER:'BUYER',SELLER:'SELLER',ADMIN:'ADMIN'},db,save,seller,activeId,approved,ownedProducts,ownedOrders,changeProduct,deleteProduct,updateOrder,register,id,categories,productStatuses,orderStatuses,nextStatus,nextLabel};
})();
