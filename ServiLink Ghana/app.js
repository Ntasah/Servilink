const $=id=>document.getElementById(id);
let serviceData=[];
const icons=["⌁","ϟ","▦","⚒","⌂","▧","❄","✧","◎","◉","⌘","▣","♧","⇄","⌑","◇","≈","♻","⚙","⌕"];
async function loadServices(){
 try{const r=await fetch("/api/services");serviceData=await r.json();const grid=$("serviceGrid"),cat=$("categoryId");
 grid.innerHTML="";cat.innerHTML='<option value="">Choose a category</option>';
 serviceData.forEach((c,i)=>{const opt=document.createElement("option");opt.value=c.id;opt.textContent=c.name;cat.appendChild(opt);
 const card=document.createElement("article");card.className="service-card";const icon=document.createElement("div");icon.className="service-icon";icon.textContent=icons[i%icons.length];
 const h=document.createElement("h3");h.textContent=c.name;const p=document.createElement("p");p.textContent=c.services.slice(0,3).map(x=>x.name).join(" · ");
 card.append(icon,h,p);card.addEventListener("click",()=>{cat.value=c.id;updateServices();$("request").scrollIntoView({behavior:"smooth"});});grid.appendChild(card);});
 }catch(e){$("serviceGrid").textContent="Services are temporarily unavailable. Please try again later.";}
}
function updateServices(){const c=serviceData.find(x=>String(x.id)===$("categoryId").value);$("serviceId").innerHTML='<option value="">Select a service (optional)</option>';(c?.services||[]).forEach(s=>{const o=document.createElement("option");o.value=s.id;o.textContent=s.name;$("serviceId").appendChild(o);});}
$("categoryId").addEventListener("change",updateServices);
$("requestForm").addEventListener("submit",async e=>{
 e.preventDefault();const btn=e.submitter;btn.disabled=true;btn.textContent="Submitting…";
 const payload={customerName:$("customerName").value,phone:$("phone").value,categoryId:$("categoryId").value,serviceId:$("serviceId").value||null,description:$("description").value,region:$("region").value,city:$("city").value,community:$("community").value,landmark:$("landmark").value,preferredDate:$("preferredDate").value,preferredTime:$("preferredTime").value,consent:$("consent").checked};
 const msg=$("formMessage");msg.className="form-message";msg.textContent="";
 try{const r=await fetch("/api/requests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw new Error(data.error||"Could not submit your request.");
 msg.className="form-message success";msg.textContent=`✓ ${data.message} Your reference number is ${data.reference}. Please keep it for your records.`;$("requestForm").reset();updateServices();msg.scrollIntoView({behavior:"smooth",block:"center"});
 }catch(err){msg.className="form-message error";msg.textContent=err.message;}finally{btn.disabled=false;btn.innerHTML='Submit service request <span>→</span>';}
});
$("menuToggle").addEventListener("click",()=>$("main").previousElementSibling.querySelector("nav").classList.toggle("open"));
$("year").textContent=new Date().getFullYear();loadServices();
