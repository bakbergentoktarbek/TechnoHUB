(() => {
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>new Intl.NumberFormat('kk-KZ').formatToParts(v).map(p=>p.type==='group'?' ':p.value).join('')+' ₸';
  const date=v=>new Intl.DateTimeFormat('kk-KZ',{timeZone:'Asia/Qyzylorda',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(v));
  const image=v=>v?.startsWith('assets/')?'../'+v:v;
  const badge=(status,order=false)=>`<span class="status-badge status-${esc(status.toLowerCase())}">${esc((order?SellerData.orderStatuses:SellerData.productStatuses)[status]||'Күйі белгісіз')}</span>`;
  const button=(text,action='',cls='',extra='')=>`<button type="button" class="s-btn ${cls}" ${action?`data-action="${action}"`:''} ${extra}>${text}</button>`;
  const link=(text,href,cls='')=>`<a class="s-btn ${cls}" href="#${href}">${text}</a>`;
  const empty=(title,text,action='')=>`<div class="empty-state"><div class="empty-symbol" aria-hidden="true">□</div><h2>${title}</h2><p>${text}</p>${action}</div>`;
  const field=(key,label,value='',type='text',required=false)=>`<label class="s-field">${label}${required?' <span aria-label="Міндетті">*</span>':''}<input name="${key}" type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='number'?'min="0" step="1"':''}></label>`;
  function toast(text,error=false){return TechnoHubNotify.show(text,error?'error':/жүктелуде|өңделуде|сақталуда/i.test(text)?'info':'success','sellerToast');}
  let trigger;
  function modal(title,body,actionText,action){const d=document.getElementById('sellerDialog');trigger=document.activeElement;document.getElementById('dialogContent').innerHTML=`<h2 id="dialogTitle">${title}</h2>${body}<div class="s-actions">${button('Бас тарту','close-dialog')}${actionText?button(actionText,action,'primary'):''}</div>`;d.showModal();}
  function error(form,text){const e=form.querySelector('.form-error');e.textContent=text;e.hidden=false;e.focus();}
  function validate(form){const invalid=[...form.elements].find(el=>el.name&&!el.disabled&&(!el.checkValidity()||(el.required&&!el.value.trim())));if(invalid){invalid.setAttribute('aria-invalid','true');error(form,invalid.type==='email'?'Электрондық поштаны дұрыс енгізіңіз.':invalid.type==='number'?'Нөлден кем емес бүтін сан енгізіңіз.':'Міндетті өрістерді толтырыңыз.');invalid.focus();return false;}form.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));return true;}
  document.getElementById('sellerDialog').addEventListener('close',()=>{trigger?.isConnected&&trigger.focus();});
  window.SellerUI={esc,money,date,image,badge,button,link,empty,field,toast,modal,error,validate};
})();
