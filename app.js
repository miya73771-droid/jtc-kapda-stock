(() => {
'use strict';
const $ = id => document.getElementById(id);
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const configured = !!(window.APP_CONFIG?.SUPABASE_URL && window.APP_CONFIG?.SUPABASE_ANON_KEY);
let supa = null, user = null, demoMode = !configured, recoveryMode = false;
let products = [], sales = [], cart = [], selectedLabels = new Map();
let settings = {name:'JHARKHAND TRADE CENTER',phone:'',address:'',gstNumber:'',udyamNumber:'',tagStyle:'professional'};
const localKey='kapda_barcode_demo_v1';
let localData = {products:[],sales:[],settings};
let toastTimer;

function toast(msg,error=false){$('toast').textContent=msg;$('toast').classList.remove('hidden','error');if(error)$('toast').classList.add('error');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.add('hidden'),3500)}
function setConnection(text,good=false){$('connectionBadge').textContent=text;$('connectionBadge').className='badge '+(good?'good':'warn')}
function loadLocal(){try{localData=JSON.parse(localStorage.getItem(localKey))||localData}catch{};products=localData.products||[];sales=localData.sales||[];settings={...settings,...localData.settings};}
function saveLocal(){localData={products,sales,settings};localStorage.setItem(localKey,JSON.stringify(localData));}
async function init(){
  if(configured && window.supabase){supa=window.supabase.createClient(window.APP_CONFIG.SUPABASE_URL,window.APP_CONFIG.SUPABASE_ANON_KEY);const {data}=await supa.auth.getSession();user=data.session?.user||null;supa.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY'){recoveryMode=true;$('resetPanel').classList.remove('hidden');$('authPanel').classList.add('hidden');$('appPanel').classList.add('hidden');$('resetMessage').textContent='Naya password set kar sakte hain.';return;}user=session?.user||null;refreshAuth();if(user)loadCloud();});}
  else {loadLocal();setConnection('Demo mode · local only');$('setupNotice').classList.remove('hidden');}
  refreshAuth();
  if(user) await loadCloud(); else if(demoMode) renderAll();
}
function refreshAuth(){
  const cloudReady=!!supa;
  $('authPanel').classList.toggle('hidden',demoMode||!!user||recoveryMode);
  $('resetPanel').classList.toggle('hidden',!recoveryMode);
  $('appPanel').classList.toggle('hidden',!demoMode&&!user||recoveryMode);
  $('logoutBtn').classList.toggle('hidden',!user);
  if(demoMode){$('authPanel').classList.add('hidden');$('appPanel').classList.remove('hidden');}
  if(user){setConnection('Cloud connected',true);$('setupNotice').classList.add('hidden');}
}
async function loadCloud(){
  if(!supa||!user)return;
  try{
    const [pr,sr,st]=await Promise.all([
      supa.from('products').select('*').order('created_at',{ascending:false}),
      supa.from('sales').select('id,receipt_no,customer_name,total,created_at,sale_items(quantity)').order('created_at',{ascending:false}).limit(300),
      supa.from('shop_settings').select('*').maybeSingle()
    ]);
    if(pr.error)throw pr.error;if(sr.error)throw sr.error;
    products=(pr.data||[]).map(p=>({...p,barcode:p.barcode||p.sku}));
    sales=(sr.data||[]).map(s=>({...s,items:s.sale_items?.reduce((a,x)=>a+Number(x.quantity),0)||0}));
    if(st.data)settings={name:st.data.shop_name||'JHARKHAND TRADE CENTER',phone:st.data.phone||'',address:st.data.address||'',gstNumber:st.data.gst_number||'',udyamNumber:st.data.udyam_number||'',tagStyle:st.data.tag_style||'professional'};
    renderAll();
  }catch(e){toast('Cloud data load nahi hua: '+e.message,true)}
}
async function cloudSaveProduct(p){
  const payload={...p,user_id:user.id};delete payload.id;delete payload.created_at;delete payload.updated_at;
  if(p.id){const r=await supa.from('products').update(payload).eq('id',p.id).select().single();if(r.error)throw r.error;return r.data;}
  const r=await supa.from('products').insert(payload).select().single();if(r.error)throw r.error;return r.data;
}
async function persistSettings(){
  if(demoMode){saveLocal();return}
  const r=await supa.from('shop_settings').upsert({user_id:user.id,shop_name:settings.name,phone:settings.phone,address:settings.address,gst_number:settings.gstNumber||'',udyam_number:settings.udyamNumber||'',tag_style:settings.tagStyle},{onConflict:'user_id'});
  if(r.error)throw r.error;
}
function newBarcode(){return 'KD'+Date.now().toString().slice(-9)+Math.floor(Math.random()*90+10)}
function productFromForm(){
  const cost=Number($('pCost').value||0),markup=Number($('pMarkup').value||0);
  const selling=Math.round((cost+(cost*markup/100))*100)/100;
  $('pPrice').value=selling.toFixed(2);
  return {name:$('pName').value.trim(),category:$('pCategory').value.trim(),size:$('pSize').value.trim(),color:$('pColor').value.trim(),cost_price:cost,markup_percent:markup,selling_price:selling,stock_qty:Math.floor(Number($('pStock').value)),low_stock_at:Math.floor(Number($('pLow').value||0))};
}
function formatDateTime(value){
  if(!value)return 'Not available';
  const d=new Date(value);if(Number.isNaN(d.getTime()))return 'Not available';
  return d.toLocaleString('en-IN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true});
}
function updateCalculatedSellingPrice(){
  const cost=Number($('pCost').value||0),markup=Number($('pMarkup').value||0);
  if($('pCost').value===''){$('pPrice').value='';return;}
  $('pPrice').value=(Math.round((cost+cost*markup/100)*100)/100).toFixed(2);
}
function renderAll(){ $('shopTitle').textContent=settings.name||'Kapda Stock';fillSettings();renderDashboard();renderProducts();renderLabels();renderSales();renderCart();fillBillingProductNames();}
function fillBillingProductNames(){const dl=$('billProductNames');if(dl)dl.innerHTML=[...new Set(products.map(p=>p.name).filter(Boolean))].sort().map(n=>`<option value="${escapeHtml(n)}"></option>`).join('');}
function fillSettings(){$('sName').value=settings.name||'';$('sPhone').value=settings.phone||'';$('sAddress').value=settings.address||'';$('sGst').value=settings.gstNumber||'';$('sUdyam').value=settings.udyamNumber||'';$('sTagStyle').value=settings.tagStyle||'professional'}
function renderDashboard(){
  $('statProducts').textContent=products.length;
  $('statUnits').textContent=products.reduce((a,p)=>a+Number(p.stock_qty||0),0);
  $('statValue').textContent=money(products.reduce((a,p)=>a+Number(p.stock_qty||0)*Number(p.cost_price||0),0));
  const today=new Date().toDateString();$('statSales').textContent=money(sales.filter(s=>new Date(s.created_at||s.date).toDateString()===today).reduce((a,s)=>a+Number(s.total||0),0));
  const lows=products.filter(p=>Number(p.stock_qty)<=Number(p.low_stock_at??2));
  $('lowStock').innerHTML=lows.length?`<div class="table-wrap"><table><thead><tr><th>Product</th><th>Code</th><th>Stock</th></tr></thead><tbody>${lows.map(p=>`<tr><td>${escapeHtml(p.name)} ${escapeHtml(p.size||'')}</td><td class="code">${escapeHtml(p.barcode||p.sku)}</td><td class="stock-low">${Number(p.stock_qty)}</td></tr>`).join('')}</tbody></table></div>`:'Abhi koi low-stock product nahi.';
}
function matchesNameAndExactPrice(p,nameValue,priceValue){
 const name=String(nameValue||'').toLowerCase().trim();
 const priceText=String(priceValue??'').trim();
 const nameMatch=!name||String(p.name||'').toLowerCase().includes(name);
 const priceMatch=!priceText||(!Number.isNaN(Number(priceText))&&Math.round(Number(p.selling_price||0)*100)===Math.round(Number(priceText)*100));
 return nameMatch&&priceMatch;
}
function renderProducts(){
 const q=$('productSearch').value;
 const priceQ=$('productPriceSearch').value;
 const rows=products.filter(p=>matchesNameAndExactPrice(p,q,priceQ));
 $('productsBody').innerHTML=rows.map(p=>`<tr><td><input type="checkbox" class="stock-tag-check" data-stock-tag="${escapeHtml(p.id)}" aria-label="${escapeHtml(p.name)} tag select" ${selectedLabels.has(String(p.id))?'checked':''}></td><td><strong>${escapeHtml(p.name)}</strong><br><span class="muted">${escapeHtml(p.category||'')}</span></td><td>${escapeHtml(p.size||'—')} / ${escapeHtml(p.color||'—')}</td><td class="code">${escapeHtml(p.barcode||p.sku||'')}</td><td>${money(p.cost_price)}</td><td>${money(p.selling_price)}</td><td class="${Number(p.stock_qty)<=Number(p.low_stock_at??0)?'stock-low':''}">${Number(p.stock_qty||0)}</td><td class="small">${formatDateTime(p.created_at)}</td><td class="small">${p.updated_at&&Math.floor(new Date(p.updated_at).getTime()/1000)>Math.floor(new Date(p.created_at||0).getTime()/1000)?formatDateTime(p.updated_at):'Not Edited'}</td><td><div class="row-actions"><button class="tiny-btn" data-edit="${escapeHtml(p.id)}">Edit</button><button class="tiny-btn" data-tag-one="${escapeHtml(p.id)}">Tag</button></div></td></tr>`).join('');
 $('productCount').textContent=`${rows.length} of ${products.length} products · ${selectedLabels.size} tag selections`;
 $('productsBody').querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editProduct(b.dataset.edit));
 $('productsBody').querySelectorAll('[data-tag-one]').forEach(b=>b.onclick=()=>{const id=String(b.dataset.tagOne);selectedLabels.set(id,selectedLabels.get(id)||1);goToPriceTagProduct(id);});
 $('productsBody').querySelectorAll('[data-stock-tag]').forEach(c=>c.onchange=()=>{const id=String(c.dataset.stockTag);if(c.checked)selectedLabels.set(id,selectedLabels.get(id)||1);else selectedLabels.delete(id);$('productCount').textContent=`${rows.length} of ${products.length} products · ${selectedLabels.size} tag selections`;});
}
function renderProductFormMatches(){
 const host=$('productFormMatches');
 if(!host)return;
 const criteria={name:$('pName').value.trim(),category:$('pCategory').value.trim(),size:$('pSize').value.trim(),color:$('pColor').value.trim(),sellingPrice:$('pPrice').value.trim()};
 const hasQuery=Object.values(criteria).some(Boolean);
 if(!hasQuery){host.innerHTML='';host.classList.add('hidden');return;}
 const norm=v=>String(v||'').trim().toLocaleLowerCase();
 const rows=products.filter(p=>
   (!criteria.name||norm(p.name).includes(norm(criteria.name)))&&
   (!criteria.category||norm(p.category).includes(norm(criteria.category)))&&
   (!criteria.size||norm(p.size).includes(norm(criteria.size)))&&
   (!criteria.color||norm(p.color).includes(norm(criteria.color)))&&
   (!criteria.sellingPrice||(!Number.isNaN(Number(criteria.sellingPrice))&&Math.round(Number(p.selling_price||0)*100)===Math.round(Number(criteria.sellingPrice)*100)))
 );
 host.classList.remove('hidden');
 host.innerHTML=`<div class="match-head"><strong>${rows.length} matching product(s)</strong><span>Product par click karke edit karein</span></div>`+
 (rows.length?`<div class="match-list">${rows.map(p=>`<button type="button" class="match-product" data-match-edit="${escapeHtml(p.id)}"><span><strong>${escapeHtml(p.name||'')}</strong><small>${escapeHtml(p.category||'-')} · ${escapeHtml(p.size||'-')} · ${escapeHtml(p.color||'-')}</small></span><span class="match-numbers"><strong>${money(p.selling_price)}</strong><small>Stock: ${Number(p.stock_qty||0)} · ${escapeHtml(p.barcode||p.sku||'')}</small></span><span class="match-edit-label">Edit</span></button>`).join('')}</div>`:'<p class="match-empty">In chaar fields se koi purana product match nahi hua. Aap ise naya product bana sakte hain.</p>')+
 `<div class="match-footer"><button type="button" class="btn secondary" id="addMatchingVariantBtn">+ Add another product with these details</button></div>`;
 host.querySelectorAll('[data-match-edit]').forEach(b=>b.onclick=()=>editProduct(b.dataset.matchEdit));
 const addBtn=$('addMatchingVariantBtn');
 if(addBtn)addBtn.onclick=()=>{
   $('productId').value='';
   $('productFormTitle').textContent='Add another product';
   $('pCost').value='';$('pMarkup').value='0';$('pPrice').value='';$('pStock').value='';$('pLow').value='0';
   $('barcodePreview').textContent='Naye product ko save karte waqt naya unique barcode milega.';
   $('pCost').focus();
 };
}
function setupProductFieldSuggestions(){
 ['pName','pCategory','pSize','pColor','pPrice'].forEach(id=>{
   const input=$(id);if(input&&!input.dataset.matchReady){input.dataset.matchReady='1';input.addEventListener('input',renderProductFormMatches);}
 });
}
function showProductForm(p=null){
 $('productForm').reset();$('productId').value=p?.id||'';$('productFormTitle').textContent=p?'Edit product':'Add product';
 $('pName').value=p?.name||'';$('pCategory').value=p?.category||'';$('pSize').value=p?.size||'';$('pColor').value=p?.color||'';
 $('pCost').value=p?.cost_price??'';$('pMarkup').value=(p&&Number(p.cost_price)>0&&(Number(p.markup_percent||0)===0||p.markup_percent==null)&&Number(p.selling_price)!==Number(p.cost_price)?Math.max(0,((Number(p.selling_price)-Number(p.cost_price))/Number(p.cost_price))*100).toFixed(2):(p?.markup_percent??'0'));$('pPrice').value=p?.selling_price??'';$('pStock').value=p?.stock_qty??'';$('pLow').value=p?.low_stock_at??0;if(!p)updateCalculatedSellingPrice();
 $('barcodePreview').textContent=p?`Barcode: ${p.barcode||p.sku}`:'Naya unique barcode save karte waqt banega.';
 $('productFormPanel').classList.remove('hidden');setupProductFieldSuggestions();renderProductFormMatches();$('pName').focus();
}
function editProduct(id){const p=products.find(x=>String(x.id)===String(id));if(p)showProductForm(p)}
async function submitProduct(e){
 e.preventDefault();const p=productFromForm();if(!p.name)return;
 const id=$('productId').value;const old=products.find(x=>String(x.id)===String(id));
 p.barcode=old?.barcode||old?.sku||newBarcode();p.sku=p.barcode;
 try{
  if(demoMode){p.id=old?.id||crypto.randomUUID();p.created_at=old?.created_at||new Date().toISOString();p.updated_at=old?new Date().toISOString():null;products=old?products.map(x=>x.id===p.id?p:x):[p,...products];saveLocal();}
  else {const saved=await cloudSaveProduct({...p,id:old?.id});products=old?products.map(x=>String(x.id)===String(saved.id)?saved:x):[saved,...products];}
  $('productFormPanel').classList.add('hidden');renderAll();toast(old?'Product updated':'Product saved with barcode');
 }catch(err){toast('Save failed: '+err.message,true)}
}
function renderLabels(){
 const q=$('labelSearch').value;
 const priceQ=$('labelPriceSearch').value;
 const rows=products.filter(p=>matchesNameAndExactPrice(p,q,priceQ));
 $('labelList').innerHTML=rows.map(p=>`<label class="label-choice"><input type="checkbox" data-label-check="${p.id}" ${selectedLabels.has(String(p.id))||selectedLabels.has(p.id)?'checked':''}><span class="details"><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.size||'No size')} · ${escapeHtml(p.color||'No colour')} · ${money(p.selling_price)}</small></span><input class="qty" type="number" min="1" max="100" value="${selectedLabels.get(String(p.id))||selectedLabels.get(p.id)||1}" data-label-qty="${p.id}" aria-label="Tag quantity"></label>`).join('')||'<div class="empty">Pehle Products tab mein product add karein.</div>';
 $('labelList').querySelectorAll('[data-label-check]').forEach(c=>c.onchange=()=>{const id=c.dataset.labelCheck;const qty=$('labelList').querySelector(`[data-label-qty="${CSS.escape(id)}"]`);if(c.checked){const raw=String(qty?.value??'').trim();selectedLabels.set(id,Math.max(1,Math.min(100,raw===''?1:Number(raw)||1)))}else selectedLabels.delete(id)});
 $('labelList').querySelectorAll('[data-label-qty]').forEach(i=>{
   const sync=()=>{const id=i.dataset.labelQty;const raw=String(i.value??'').trim();const check=$('labelList').querySelector(`[data-label-check="${CSS.escape(id)}"]`);if(raw===''){selectedLabels.delete(id);if(check)check.checked=false;return}const qty=Math.max(1,Math.min(100,Number(raw)||1));selectedLabels.set(id,qty);if(check)check.checked=true;};
   i.addEventListener('input',sync);i.addEventListener('change',sync);
 });
}
function printLabels(){
 const ids=[...selectedLabels.keys()];if(!ids.length){toast('Print karne ke liye product select karein.',true);return}
 const chosen=ids.map(id=>({p:products.find(x=>String(x.id)===String(id)),n:selectedLabels.get(id)})).filter(x=>x.p);
 let tags=[];
 chosen.forEach(({p,n})=>{for(let i=0;i<n;i++)tags.push(`<article class="price-tag ${settings.tagStyle==='simple'?'tag-simple':''}"><div class="shop">JHARKHAND TRADE CENTER</div><div class="tag-rule"></div><div class="tag-details"><div class="tag-row"><b>Product</b><span>:</span><span>${escapeHtml(p.name||'')}</span></div><div class="tag-row"><b>Category</b><span>:</span><span>${escapeHtml(p.category||'-')}</span></div><div class="tag-row"><b>Size</b><span>:</span><span>${escapeHtml(p.size||'-')}</span></div><div class="tag-row"><b>Color</b><span>:</span><span>${escapeHtml(p.color||'-')}</span></div></div><div class="tag-rule"></div><div class="price">${money(p.selling_price)}</div><svg data-barcode="${escapeHtml(p.barcode||p.sku)}"></svg><div class="barcode-number">${escapeHtml(p.barcode||p.sku)}</div><div class="tag-email">jharkhandtradecenter@gmail.com</div></article>`)});
 $('printArea').innerHTML=`<div class="print-grid">${tags.join('')}</div>`;
 try{document.querySelectorAll('#printArea svg[data-barcode]').forEach(svg=>JsBarcode(svg,svg.dataset.barcode,{format:'CODE128',displayValue:false,margin:0,height:34,width:1.3}));}catch(e){toast('Barcode library load nahi hui. Internet check karein.',true);return}
 document.body.classList.remove('printing-bill');document.body.classList.add('printing-labels');window.print();setTimeout(()=>document.body.classList.remove('printing-labels'),800);
}
function printMrpLabels(){
 const ids=[...selectedLabels.keys()];
 if(!ids.length){toast('MRP print karne ke liye product select karein.',true);return}
 const chosen=ids.map(id=>({p:products.find(x=>String(x.id)===String(id)),n:selectedLabels.get(id)})).filter(x=>x.p);
 const tags=[];
 chosen.forEach(({p,n})=>{for(let i=0;i<n;i++)tags.push(`<article class="mrp-tag"><div class="mrp-brand"><span class="mrp-brand-top">JHARKHAND TRADE</span><span class="mrp-brand-bottom">CENTER</span></div><div class="mrp-price">MRP ${money(p.selling_price)}</div></article>`)});
 const sheets=[];
 for(let i=0;i<tags.length;i+=65){sheets.push(`<div class="mrp-sheet">${tags.slice(i,i+65).join('')}</div>`)}
 $('printArea').innerHTML=sheets.join('');
 document.body.classList.remove('printing-bill','printing-labels');
 document.body.classList.add('printing-mrp-labels');
 window.print();
 setTimeout(()=>document.body.classList.remove('printing-mrp-labels'),800);
}
function showBarcodeProductDetails(p){
 const host=$('barcodeProductDetails');if(!host)return;
 host.classList.remove('hidden');
 host.innerHTML=`<h3>Scanned Product Details</h3><div class="form-grid">
 <div><strong>Shop name</strong><br>${escapeHtml(settings.name||'JHARKHAND TRADE CENTER')}</div>
 <div><strong>Product name</strong><br>${escapeHtml(p.name||'')}</div>
 <div><strong>Category</strong><br>${escapeHtml(p.category||'—')}</div>
 <div><strong>Selling price</strong><br>${money(p.selling_price)}</div>
 <div><strong>Colour</strong><br>${escapeHtml(p.color||'—')}</div>
 <div><strong>Size</strong><br>${escapeHtml(p.size||'—')}</div>
 <div><strong>Barcode / Product code</strong><br><span class="code">${escapeHtml(p.barcode||p.sku||'')}</span></div>
 <div><strong>Shop address</strong><br>${escapeHtml(settings.address||'Not added')}</div>
 <div><strong>GST number</strong><br>${escapeHtml(settings.gstNumber||'Not added')}</div>
 <div><strong>Udyam registration number</strong><br>${escapeHtml(settings.udyamNumber||'Not added')}</div>
 </div>`;
}
function addCartByCode(code){
 code=String(code||'').trim();if(!code)return;
 const p=products.find(p=>String(p.barcode||p.sku).toLowerCase()===code.toLowerCase()||String(p.sku||'').toLowerCase()===code.toLowerCase());
 if(!p){$('billingMessage').textContent='Product nahi mila. Pehle Products mein add karein.';toast('Barcode/product code nahi mila.',true);return}
 showBarcodeProductDetails(p);
 const existing=cart.find(x=>String(x.id)===String(p.id));const qty=existing?existing.qty+1:1;
 if(qty>Number(p.stock_qty)){toast('Stock mein itni quantity nahi hai.',true);return}
 if(existing)existing.qty++;else cart.push({id:p.id,barcode:p.barcode||p.sku,name:p.name,size:p.size,color:p.color,price:Number(p.selling_price),qty:1});
 $('billingMessage').textContent=`Added: ${p.name} ${p.size||''}`;renderCart();$('scanInput').value='';$('scanInput').focus();
}
function addCartByDetails(){
 const name=$('billProductName').value.trim().toLowerCase();
 const category=$('billProductCategory').value.trim().toLowerCase();
 const priceText=$('billProductPrice').value.trim();
 if(!name){toast('Product name bharein.',true);return;}
 let found=products.filter(p=>String(p.name||'').trim().toLowerCase()===name);
 if(category)found=found.filter(p=>String(p.category||'').trim().toLowerCase()===category);
 if(priceText!=='')found=found.filter(p=>Math.round(Number(p.selling_price||0)*100)===Math.round(Number(priceText)*100));
 if(!found.length){toast('Is naam, category aur price ka product nahi mila. Products & Stock mein pehle add karein.',true);return;}
 if(found.length>1){toast('Is naam ke multiple variants hain. Sahi Category aur Selling Price bhi bharein.',true);return;}
 addCartByCode(found[0].barcode||found[0].sku);
 $('billProductName').value='';$('billProductCategory').value='';$('billProductPrice').value='';
}
function renderCart(){
 $('cartBody').innerHTML=cart.map((x,i)=>`<tr><td><strong>${escapeHtml(x.name)}</strong><br><span class="muted">${escapeHtml(x.size||'')} ${escapeHtml(x.color||'')}</span></td><td>${money(x.price)}</td><td><div class="row-actions"><button class="tiny-btn" data-minus="${i}">−</button><strong>${x.qty}</strong><button class="tiny-btn" data-plus="${i}">+</button></div></td><td>${money(x.price*x.qty)}</td><td><button class="tiny-btn" data-remove="${i}">Remove</button></td></tr>`).join('')||'<tr><td colspan="5" class="empty">Abhi bill mein koi product nahi.</td></tr>';
 $('cartTotal').textContent=money(cart.reduce((a,x)=>a+x.price*x.qty,0));
 $('cartBody').querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{const x=cart[+b.dataset.minus];x.qty--;if(x.qty<=0)cart.splice(+b.dataset.minus,1);renderCart()});
 $('cartBody').querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>{const x=cart[+b.dataset.plus],p=products.find(p=>String(p.id)===String(x.id));if(x.qty+1>Number(p.stock_qty)){toast('Stock limit reached.',true);return}x.qty++;renderCart()});
 $('cartBody').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{cart.splice(+b.dataset.remove,1);renderCart()});
}
async function checkout(){
 if(!cart.length){toast('Bill mein pehle product add karein.',true);return}
 const total=cart.reduce((a,x)=>a+x.price*x.qty,0);
 for(const x of cart){const p=products.find(p=>String(p.id)===String(x.id));if(!p||x.qty>Number(p.stock_qty)){toast('Stock badal gaya hai. Cart dobara check karein.',true);return}}
 const sale={id:crypto.randomUUID(),receipt_no:'BILL-'+Date.now().toString().slice(-8),customer_name:$('customerName').value.trim(),total,created_at:new Date().toISOString(),items:cart.reduce((a,x)=>a+x.qty,0),lines:cart.map(x=>({...x}))};
 try{
  if(demoMode){
   cart.forEach(x=>{const p=products.find(p=>String(p.id)===String(x.id));p.stock_qty=Number(p.stock_qty)-x.qty;p.updated_at=new Date().toISOString()});
   sales.unshift(sale);saveLocal();
  }else{
   const {data,error}=await supa.rpc('checkout_sale',{p_customer_name:sale.customer_name,p_items:cart.map(x=>({product_id:x.id,quantity:x.qty,unit_price:x.price}))});
   if(error)throw error;
   sale.receipt_no=data?.receipt_no||sale.receipt_no;
   await loadCloud();
  }
  printBill(sale);cart=[];$('customerName').value='';renderAll();toast('Sale complete. Stock update ho gaya.');
 }catch(e){toast('Sale save nahi hui: '+e.message,true)}
}
function printBill(s){
 const wholesale=$('billType')?.value==='wholesale';
 const rows=wholesale?s.lines.map(x=>`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml($('invoiceHsn').value||'')}</td><td>General</td><td class="num">${x.qty}</td><td>${escapeHtml($('invoiceUnit').value||'Pcs.')}</td><td class="num">${money(x.price)}</td><td class="num">${Number($('invoiceDiscount').value||0).toFixed(2)}</td><td class="num">${money(x.price*(1-Number($('invoiceDiscount').value||0)/100))}</td><td class="num">${money(x.price*x.qty*(1-Number($('invoiceDiscount').value||0)/100))}</td></tr>`).join('') : s.lines.map(x=>`<tr><td>${escapeHtml(x.name)} ${escapeHtml(x.size||'')}</td><td>${x.qty}</td><td>${money(x.price*x.qty)}</td></tr>`).join('');
 const discount=Math.min(100,Math.max(0,Number($('invoiceDiscount')?.value||0)));
 const total=wholesale?s.lines.reduce((a,x)=>a+x.price*x.qty*(1-discount/100),0):s.total;
 if(wholesale){
  $('printArea').innerHTML=`<div class="tax-invoice"><div class="inv-top"><div><b>GSTIN / UIN:</b> __________________</div><div class="copy">Original Copy</div></div><h2>WHOLESALE INVOICE</h2><h1>${escapeHtml(settings.name||'JHARKHAND TRADE CENTER')}</h1><p class="center">${escapeHtml(settings.address||'')}${settings.phone?' · '+escapeHtml(settings.phone):''}</p><div class="inv-meta"><div>Invoice No.: ${escapeHtml(s.receipt_no)}<br>Date: ${new Date(s.created_at).toLocaleDateString('en-IN')}<br>Place of Supply: Jharkhand (20)<br>Reverse Charge: N</div><div>GR/RR No.: ___________<br>Transport: ___________<br>Vehicle No.: ___________<br>Station: ___________</div></div><div class="party-grid"><div><b>Billed to:</b><br>${escapeHtml($('buyerName').value||s.customer_name||'Walk-in')}<br>${escapeHtml($('buyerAddress').value||'')}<br>GSTIN / UIN: ${escapeHtml($('buyerGstin').value||'')}</div><div><b>Shipped to:</b><br>${escapeHtml($('shipName').value||$('buyerName').value||s.customer_name||'Walk-in')}<br>${escapeHtml($('shipAddress').value||$('buyerAddress').value||'')}</div></div><table><thead><tr><th>S.N.</th><th>Description of Goods</th><th>HSN/SAC</th><th>Mill</th><th>Qty.</th><th>Unit</th><th>Rate</th><th>Disc %</th><th>Price</th><th>Amount (₹)</th></tr></thead><tbody>${s.lines.map((x,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(x.name)} ${escapeHtml(x.size||'')}</td><td>${escapeHtml($('invoiceHsn').value||'')}</td><td>General</td><td>${x.qty}</td><td>${escapeHtml($('invoiceUnit').value||'Pcs.')}</td><td>${money(x.price)}</td><td>${discount.toFixed(2)}</td><td>${money(x.price*(1-discount/100))}</td><td>${money(x.price*x.qty*(1-discount/100))}</td></tr>`).join('')}</tbody></table><div class="inv-total">Total Qty: ${s.lines.reduce((a,x)=>a+x.qty,0)} ${escapeHtml($('invoiceUnit').value||'Pcs.')} <b>Grand Total: ${money(total)}</b></div><div class="inv-footer"><div><b>Terms & Conditions</b><br>1. Goods once sold will not be taken back.<br>2. Subject to Jharkhand jurisdiction only.</div><div><b>Receiver's Signature:</b><br><br><br><b>for ${escapeHtml(settings.name||'JHARKHAND TRADE CENTER')}</b></div></div></div>`;
 }else{
  $('printArea').innerHTML=`<div class="bill-print"><h2>${escapeHtml(settings.name)}</h2><p style="text-align:center">${escapeHtml(settings.address||'')}${settings.phone?' · '+escapeHtml(settings.phone):''}</p><hr><p>Bill: ${escapeHtml(s.receipt_no)}</p><p>Date: ${new Date(s.created_at).toLocaleString('en-IN')}</p><p>Customer: ${escapeHtml(s.customer_name||'Walk-in')}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="total">Total: ${money(s.total)}</div><p style="text-align:center;margin-top:14px">Thank you. Visit again!</p></div>`;
 }
 document.body.classList.remove('printing-labels');document.body.classList.add('printing-bill');window.print();setTimeout(()=>document.body.classList.remove('printing-bill'),800);
}
function renderSales(){
 $('salesBody').innerHTML=sales.map(s=>`<tr><td class="code">${escapeHtml(s.receipt_no||s.id||'')}</td><td>${new Date(s.created_at||s.date).toLocaleString('en-IN')}</td><td>${escapeHtml(s.customer_name||'Walk-in')}</td><td>${Number(s.items||s.sale_items?.reduce((a,x)=>a+x.quantity,0)||0)}</td><td><strong>${money(s.total)}</strong></td></tr>`).join('')||'<tr><td colspan="5" class="empty">Abhi koi sale record nahi.</td></tr>';
 $('salesCount').textContent=`${sales.length} recent sales`;
}
function downloadCSV(filename,rows){
 const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
async function loadDocuments(){
  const list=$('documentsList');
  if(!supa||!user){list.innerHTML='<p class="empty">Documents ke liye Supabase account se login karein.</p>';return}
  list.innerHTML='<p class="empty">Documents load ho rahe hain…</p>';
  const {data,error}=await supa.from('user_documents').select('id,document_name,file_path,content_type,size_bytes,created_at').order('created_at',{ascending:false});
  if(error){list.innerHTML='<p class="empty">Documents setup pending hai. README mein diye SQL setup ko Supabase SQL Editor mein run karein. Error: '+escapeHtml(error.message)+'</p>';return}
  if(!data?.length){list.innerHTML='<p class="empty">Abhi koi document nahi. Upar se pehla document add karein.</p>';return}
  list.innerHTML=data.map(d=>`<article class="document-card"><div class="document-icon">${d.content_type==='application/pdf'?'PDF':'IMG'}</div><div class="document-info"><strong>${escapeHtml(d.document_name)}</strong><small>${escapeHtml(d.file_path.split('/').slice(1).join('/'))} · ${(Number(d.size_bytes||0)/1024).toFixed(0)} KB · ${new Date(d.created_at).toLocaleDateString('en-IN')}</small></div><div class="actions"><button class="tiny-btn" data-doc-view="${escapeHtml(d.id)}">View / Download</button><button class="tiny-btn" data-doc-delete="${escapeHtml(d.id)}">Delete</button></div></article>`).join('');
  list.querySelectorAll('[data-doc-view]').forEach(b=>b.onclick=async()=>{const d=data.find(x=>x.id===b.dataset.docView);if(!d)return;const {data:link,error}=await supa.storage.from('jtc-private-documents').createSignedUrl(d.file_path,60);if(error){toast('Document open nahi hua: '+error.message,true);return}window.open(link.signedUrl,'_blank','noopener')});
  list.querySelectorAll('[data-doc-delete]').forEach(b=>b.onclick=async()=>{const d=data.find(x=>x.id===b.dataset.docDelete);if(!d||!confirm('Kya aap "'+d.document_name+'" delete karna chahte hain?'))return;const rm=await supa.storage.from('jtc-private-documents').remove([d.file_path]);if(rm.error){toast('File delete nahi hui: '+rm.error.message,true);return}const del=await supa.from('user_documents').delete().eq('id',d.id);if(del.error){toast('Record delete nahi hua: '+del.error.message,true);return}toast('Document delete ho gaya.');loadDocuments()});
}
$('documentForm').onsubmit=async e=>{
 e.preventDefault();if(!supa||!user){$('documentMessage').textContent='Pehle apne account se login karein.';return}
 const name=$('documentName').value.trim(),file=$('documentFile').files[0];if(!name||!file)return;
 const allowed=['application/pdf','image/jpeg','image/png'];if(!allowed.includes(file.type)){ $('documentMessage').textContent='Sirf PDF, JPG ya PNG file upload karein.';return }
 if(file.size>10*1024*1024){$('documentMessage').textContent='File 10 MB se chhoti honi chahiye.';return}
 $('uploadDocumentBtn').disabled=true;$('documentMessage').textContent='Upload ho raha hai…';
 const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100),path=user.id+'/'+crypto.randomUUID()+'_'+safe;
 try{const up=await supa.storage.from('jtc-private-documents').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;
 const ins=await supa.from('user_documents').insert({user_id:user.id,document_name:name,file_path:path,content_type:file.type,size_bytes:file.size});if(ins.error){await supa.storage.from('jtc-private-documents').remove([path]);throw ins.error}
 $('documentForm').reset();$('documentMessage').textContent='Document securely upload ho gaya.';toast('Document upload ho gaya.');await loadDocuments();
 }catch(err){const msg=String(err.message||err);const detail=/bucket.*not found|not found.*bucket/i.test(msg)?'Storage bucket nahi mila. Supabase SQL Editor mein jtc_existing_database_update.sql ya documents_storage_setup.sql run karein.':'Upload fail hua: '+msg;$('documentMessage').textContent=detail;toast(detail,true)}finally{$('uploadDocumentBtn').disabled=false}
};
$('refreshDocumentsBtn').onclick=loadDocuments;
function switchTab(tab){document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));document.querySelectorAll('.tab-content').forEach(s=>s.classList.toggle('hidden',s.id!=='tab-'+tab));if(tab==='billing')$('scanInput').focus();if(tab==='documents')loadDocuments()}
function renderTagSelectionModal(){
 const rows=[...selectedLabels.entries()].map(([id,qty])=>({p:products.find(x=>String(x.id)===String(id)),id:String(id),qty})).filter(x=>x.p);
 $('tagModalList').innerHTML=rows.length?rows.map(({p,id,qty})=>`<div class="tag-modal-row"><input type="checkbox" data-modal-tag-check="${escapeHtml(id)}" checked aria-label="${escapeHtml(p.name)} select"><div class="tag-modal-product"><strong>${escapeHtml(p.name||'')}</strong><small>${escapeHtml(p.category||'No category')} · ${escapeHtml(p.size||'No size')} · ${escapeHtml(p.color||'No colour')}</small><small>Price: ${money(p.selling_price)} · Barcode: ${escapeHtml(p.barcode||p.sku||'')}</small></div><label class="tag-modal-qty">Tags quantity<input type="number" min="1" max="100" value="${Math.max(1,Math.min(100,Number(qty)||1))}" data-modal-tag-qty="${escapeHtml(id)}"></label></div>`).join(''):'<p class="empty">Koi product select nahi hai. Popup band karke Products & Stock mein product select karein.</p>';
 $('tagModalCount').textContent=`${rows.length} product(s) selected`;
 $('tagModalList').querySelectorAll('[data-modal-tag-check]').forEach(c=>c.onchange=()=>{const id=String(c.dataset.modalTagCheck);if(!c.checked)selectedLabels.delete(id);renderTagSelectionModal();});
 $('tagModalList').querySelectorAll('[data-modal-tag-qty]').forEach(i=>i.onchange=()=>{const id=String(i.dataset.modalTagQty);const q=Math.max(1,Math.min(100,Number(i.value)||1));selectedLabels.set(id,q);i.value=q;$('tagModalCount').textContent=`${selectedLabels.size} product(s) selected`;});
 $('modalPrintTagsBtn').disabled=!rows.length;$('modalPrintMrpBtn').disabled=!rows.length;
}
function openTagSelectionModal(){renderTagSelectionModal();$('tagSelectionModal').classList.remove('hidden');document.body.classList.add('tag-modal-open');}
function closeTagSelectionModal(){$('tagSelectionModal').classList.add('hidden');document.body.classList.remove('tag-modal-open');}
function goToPriceTagProduct(id){openTagSelectionModal();}
$('closeTagModalBtn').onclick=closeTagSelectionModal;
document.querySelectorAll('[data-close-tag-modal]').forEach(x=>x.onclick=closeTagSelectionModal);
$('modalPrintTagsBtn').onclick=()=>{if(!selectedLabels.size){toast('Print karne ke liye product select karein.',true);return;}closeTagSelectionModal();printLabels();};
$('modalPrintMrpBtn').onclick=()=>{if(!selectedLabels.size){toast('Print karne ke liye product select karein.',true);return;}closeTagSelectionModal();printMrpLabels();};
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{if(b.dataset.tab==='labels')renderLabels();switchTab(b.dataset.tab)});
document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>switchTab(b.dataset.goto));
$('newProductBtn').onclick=()=>showProductForm();$('cancelProductBtn').onclick=()=>$('productFormPanel').classList.add('hidden');$('productForm').onsubmit=submitProduct; $('pCost').addEventListener('input',updateCalculatedSellingPrice);$('pMarkup').addEventListener('input',updateCalculatedSellingPrice);
$('productSearch').oninput=renderProducts;$('productPriceSearch').oninput=renderProducts;
function toggleShownTagSelection(searchId,priceId,buttonId,renderFn){
 const shown=products.filter(p=>matchesNameAndExactPrice(p,$(searchId).value,$(priceId).value));
 if(!shown.length){toast('Koi matching product nahi mila.',true);return;}
 const allSelected=shown.every(p=>selectedLabels.has(String(p.id)));
 shown.forEach(p=>{const id=String(p.id);if(allSelected)selectedLabels.delete(id);else if(!selectedLabels.has(id))selectedLabels.set(id,1);});
 renderFn();
 $(buttonId).textContent=allSelected?'Select all shown for tags':'Deselect all shown';
}
$('selectAllStockTagsBtn').onclick=()=>toggleShownTagSelection('productSearch','productPriceSearch','selectAllStockTagsBtn',renderProducts);
$('goSelectedStockTagsBtn').onclick=()=>{if(!selectedLabels.size){toast('Pehle Products & Stock mein checkbox se product select karein.',true);return;}goToPriceTagProduct([...selectedLabels.keys()][0]);};
$('labelSearch').oninput=renderLabels;$('labelPriceSearch').oninput=renderLabels;$('printLabelsBtn').onclick=printLabels;$('printMrpLabelsBtn').onclick=printMrpLabels;
$('selectAllLabelsBtn').onclick=()=>toggleShownTagSelection('labelSearch','labelPriceSearch','selectAllLabelsBtn',renderLabels);
$('scanInput').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addCartByCode($('scanInput').value)}};$('addByCodeBtn').onclick=()=>addCartByCode($('scanInput').value);
$('addByDetailsBtn').onclick=addCartByDetails;$('billType').onchange=()=> $('wholesaleFields').classList.toggle('hidden',$('billType').value!=='wholesale');
$('clearCartBtn').onclick=()=>{cart=[];renderCart()};$('checkoutBtn').onclick=checkout;
$('settingsForm').onsubmit=async e=>{e.preventDefault();settings={name:$('sName').value.trim()||'My Clothing Store',phone:$('sPhone').value.trim(),address:$('sAddress').value.trim(),gstNumber:$('sGst').value.trim(),udyamNumber:$('sUdyam').value.trim(),tagStyle:$('sTagStyle').value};try{await persistSettings();renderAll();toast('Settings saved.')}catch(err){toast(err.message,true)}};
$('exportProductsBtn').onclick=()=>downloadCSV('kapda-products.csv',[['Name','Category','Size','Colour','Barcode','Cost','Selling price','Stock','Low stock at'],...products.map(p=>[p.name,p.category,p.size,p.color,p.barcode||p.sku,p.cost_price,p.selling_price,p.stock_qty,p.low_stock_at])]);
$('exportSalesBtn').onclick=()=>downloadCSV('kapda-sales.csv',[['Bill','Date','Customer','Items','Total'],...sales.map(s=>[s.receipt_no,s.created_at,s.customer_name,s.items,s.total])]);
function authEmail(){return $('authEmail').value.trim().toLowerCase()}
function authReady(){if(!supa){$('authMessage').textContent='Cloud setup nahi hai. config.js aur Supabase setup check karein.';return false}if(!authEmail()){ $('authMessage').textContent='Pehle email address bharein.';return false }return true}
$('loginBtn').onclick=async()=>{if(!authReady())return;const password=$('authPassword').value;if(!password){$('authMessage').textContent='Password bharein.';return} $('loginBtn').disabled=true;try{const {error}=await supa.auth.signInWithPassword({email:authEmail(),password});$('authMessage').textContent=error?friendlyAuthError(error.message):'Login successful.';if(error)toast(friendlyAuthError(error.message),true)}catch(e){$('authMessage').textContent=friendlyAuthError(e.message)}finally{$('loginBtn').disabled=false}};
$('signupBtn').onclick=async()=>{if(!authReady())return;const password=$('authPassword').value;if(password.length<8){$('authMessage').textContent='Password kam se kam 8 characters ka hona chahiye.';return} $('signupBtn').disabled=true;try{const {data,error}=await supa.auth.signUp({email:authEmail(),password,options:{emailRedirectTo:window.location.origin+window.location.pathname}});if(error){$('authMessage').textContent='Account nahi bana: '+friendlyAuthError(error.message);return} $('authMessage').textContent=data.session?'Account ban gaya aur login ho gaya.':'Account request ho gayi. Email inbox/spam mein verification link check karein, phir login karein.'}catch(e){$('authMessage').textContent='Account nahi bana: '+friendlyAuthError(e.message)}finally{$('signupBtn').disabled=false}};
$('forgotPasswordBtn').onclick=async()=>{if(!authReady())return;$('forgotPasswordBtn').disabled=true;try{const {error}=await supa.auth.resetPasswordForEmail(authEmail(),{redirectTo:window.location.origin+window.location.pathname});$('authMessage').textContent=error?'Reset email nahi bheja gaya: '+friendlyAuthError(error.message):'Agar is email par account hai, to password reset link bhej diya gaya hai. Inbox aur Spam folder check karein.';if(error)toast(friendlyAuthError(error.message),true)}catch(e){$('authMessage').textContent='Reset email nahi bheja gaya: '+friendlyAuthError(e.message)}finally{$('forgotPasswordBtn').disabled=false}};
$('saveNewPasswordBtn').onclick=async()=>{if(!supa){$('resetMessage').textContent='Cloud setup available nahi hai.';return}const p1=$('newPassword').value,p2=$('confirmNewPassword').value;if(p1.length<8){$('resetMessage').textContent='Naya password kam se kam 8 characters ka hona chahiye.';return}if(p1!==p2){$('resetMessage').textContent='Dono passwords match nahi karte.';return}$('saveNewPasswordBtn').disabled=true;try{const {error}=await supa.auth.updateUser({password:p1});if(error){$('resetMessage').textContent='Password update nahi hua: '+friendlyAuthError(error.message);return}$('resetMessage').textContent='Password update ho gaya. Ab naye password se login kar sakte hain.';$('newPassword').value='';$('confirmNewPassword').value='';await supa.auth.signOut();user=null;recoveryMode=false;$('resetPanel').classList.add('hidden');$('authPanel').classList.remove('hidden');refreshAuth();$('authMessage').textContent='Naya password save ho gaya. Ab login karein.'}catch(e){$('resetMessage').textContent='Password update nahi hua: '+friendlyAuthError(e.message)}finally{$('saveNewPasswordBtn').disabled=false}};
$('cancelResetBtn').onclick=()=>{recoveryMode=false;$('resetPanel').classList.add('hidden');$('authPanel').classList.remove('hidden');refreshAuth()};
function friendlyAuthError(message){const m=String(message||'').toLowerCase();if(m.includes('invalid login credentials'))return 'Email ya password galat hai.';if(m.includes('user already registered'))return 'Is email se account pehle se bana hua hai. Login ya Forgot password use karein.';if(m.includes('password should be at least'))return 'Password kam se kam 8 characters ka rakhein.';if(m.includes('email not confirmed'))return 'Pehle email inbox/spam mein verification link kholkar email confirm karein.';if(m.includes('rate limit'))return 'Bahut baar request bheji gayi. Kuch der baad dobara try karein.';return message||'Kuch galat hua. Dobara try karein.'}
$('logoutBtn').onclick=async()=>{if(supa)await supa.auth.signOut();user=null;refreshAuth()};
init();
})();