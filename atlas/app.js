"use strict";
const $=id=>document.getElementById(id);
const map=L.map("map",{worldCopyJump:true,minZoom:2,maxZoom:18}).setView([44,-40],3);
const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
tiles.on("tileerror",()=>{$("mapNote").textContent="Basemap unavailable. Your family markers remain usable; check internet access. Location markers are life events, not verified migration routes.";});
const layer=L.layerGroup().addTo(map);
let data,people,branches=new Map(),byChild=new Map(),byPerson=new Map(),filtered=[],limit=40,minYear,maxYear;
const colors={paternal:"#315e52",maternal:"#ac6545",both:"#626581",self:"#626581"};
const branchLabel={paternal:"Father's side",maternal:"Mother's side",both:"Both sides",self:"Starting person"};
const year=d=>{const m=String(d||"").match(/\b\d{4}\b/);return m?Number(m[0]):null};
const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const valid=e=>Number.isFinite(e.latitude)&&Number.isFinite(e.longitude)&&Math.abs(e.latitude)<=90&&Math.abs(e.longitude)<=180;
const approximate=e=>e.geocode_status==="approximate"||/broad|country|county|state|region|ceremonial/i.test(e.precision||"");
const key=e=>e.latitude.toFixed(5)+","+e.longitude.toFixed(5);
function elem(tag,t,cls){const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n}
function btn(title,sub,fn){const b=elem("button",undefined,"item");b.append(elem("strong",title),elem("span",sub));b.onclick=fn;return b}
function detail(title,subtitle){const p=$("details");p.replaceChildren(elem("p","PEOPLE & PLACES","eyebrow"),elem("h2",title),elem("p",subtitle));return p}
function branch(id){const b=branches.get(id);return b?.size===2?"both":b?.has("paternal")?"paternal":b?.has("maternal")?"maternal":"self"}
function showPerson(id){const p=people.get(id);if(!p)return;const box=detail(p.name,"Generation "+p.generation+" · "+branchLabel[branch(id)]);const es=byPerson.get(id)||[];
for(const e of es){const div=elem("div");div.append(elem("h3",e.event_type[0].toUpperCase()+e.event_type.slice(1)),elem("p",[e.date,e.place_original].filter(Boolean).join(" · ")||"Details unknown"));if(valid(e)){div.append(elem("span",approximate(e)?"Approximate location":e.precision||"Mapped","pill"));if(e.map_place&&e.map_place!==e.place_original)div.append(elem("p","Mapped as: "+e.map_place));const b=elem("button","Show on map");b.onclick=()=>map.setView([e.latitude,e.longitude],approximate(e)?5:12);div.append(b)}else div.append(elem("span","Not geocoded","pill"));if(e.notes)div.append(elem("p",e.notes));box.append(div)}
const relatives=byChild.get(id)||[];if(relatives.length){box.append(elem("h3","Parents"));for(const r of relatives){const pr=people.get(r.parent_id);if(pr)box.append(btn(pr.name,r.role,()=>showPerson(pr.person_id)))}}
if(!es.length)box.append(elem("p","No recorded life events."));
if(innerWidth<1100)box.scrollIntoView({block:"nearest",behavior:"smooth"});
}
function showPlace(es){const e=es[0];const box=detail(e.map_place||e.place_original||"Recorded location",es.length+" matching life event"+(es.length===1?"":"s"));if(es.some(approximate))box.append(elem("span","Includes approximate locations","pill"));for(const item of es.sort((a,b)=>(year(a.date)||9999)-(year(b.date)||9999)))box.append(btn(item.name,[item.event_type,item.date,item.place_original].filter(Boolean).join(" · "),()=>showPerson(item.person_id)));if(innerWidth<1100)box.scrollIntoView({block:"nearest",behavior:"smooth"});}
function filterPeople(p){const b=$("branch").value;return p.generation<=Number($("generation").value)&&(b==="all"||branch(p.person_id)===b||(b!=="both"&&branch(p.person_id)==="both"))}
function filterEvent(e){const p=people.get(e.person_id);if(!p||!filterPeople(p))return false;const t=$("eventType").value;if(t!=="all"&&(t==="other"?["birth","death"].includes(e.event_type):t!==e.event_type))return false;const y=year(e.date);if(y===null?!$("undated").checked:y<Number($("startYear").value)||y>Number($("endYear").value))return false;if(!$("approx").checked&&approximate(e))return false;return normalize([e.name,e.place_original,e.map_place].join(" ")).includes(normalize($("search").value))}
function fit(){if(!filtered.length)return;map.fitBounds(L.latLngBounds(filtered.map(e=>[e.latitude,e.longitude])),{padding:[30,30],maxZoom:11})}
function update(){layer.clearLayers();$("genLabel").value=$("generation").value;const matching=data.events.filter(filterEvent);filtered=matching.filter(valid);const grouped=new Map();for(const e of filtered){const k=key(e);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(e)}
for(const es of grouped.values()){const e=es[0],bs=new Set(es.map(x=>branch(x.person_id))),b=bs.size===1?[...bs][0]:"both",a=es.every(approximate);const marker=L.circleMarker([e.latitude,e.longitude],{radius:Math.min(17,5+Math.sqrt(es.length)*2),color:colors[b],weight:a?2:1.5,fillColor:colors[b],fillOpacity:a?.12:.74,dashArray:a?"4 3":null}).addTo(layer);marker.bindTooltip(elem("span",(e.map_place||e.place_original)+" · "+es.length+" events"));marker.on("click",()=>showPlace(es))}
const ids=new Set(matching.map(e=>e.person_id));const query=normalize($("search").value);const list=data.people.filter(p=>filterPeople(p)&&(ids.has(p.person_id)||(!query||normalize(p.name).includes(query))&&$("eventType").value==="all"&&$("undated").checked&&Number($("startYear").value)===minYear&&Number($("endYear").value)===maxYear&&$("approx").checked));$("peopleList").replaceChildren(...list.slice(0,limit).map(p=>btn(p.name,"Gen "+p.generation+" · "+[year(p.birth_date),year(p.death_date)].map(x=>x||"?").join("–")+" · "+branchLabel[branch(p.person_id)],()=>showPerson(p.person_id))));$("directoryCount").textContent=list.length+" people";$("more").hidden=list.length<=limit;$("resultCount").textContent=filtered.length+" mapped events · "+grouped.size+" locations · "+(matching.length-filtered.length)+" unmapped";
}
fetch("../data/processed/atlas/families.json").then(r=>{if(!r.ok)throw Error("families.json not found");return r.json()}).then(d=>{data=d;people=new Map(d.people.map(p=>[p.person_id,p]));for(const r of d.relationships){if(!byChild.has(r.child_id))byChild.set(r.child_id,[]);byChild.get(r.child_id).push(r)}for(const e of d.events){if(!byPerson.has(e.person_id))byPerson.set(e.person_id,[]);byPerson.get(e.person_id).push(e)}const root=d.people.find(p=>p.generation===0);function walk(id,b){if(!branches.has(id))branches.set(id,new Set());if(branches.get(id).has(b))return;branches.get(id).add(b);for(const r of byChild.get(id)||[])walk(r.parent_id,b)}for(const r of byChild.get(root.person_id)||[])walk(r.parent_id,r.role==="father"?"paternal":"maternal");const years=d.events.map(e=>year(e.date)).filter(y=>y!==null);minYear=Math.min(...years);maxYear=Math.max(...years);$("peopleCount").textContent=d.people.length-1;$("eventCount").textContent=d.events.filter(valid).length;$("placeCount").textContent=new Set(d.events.filter(valid).map(key)).size;$("generationCount").textContent=Math.max(...d.people.map(p=>p.generation));function reset(){for(const id of ["branch","eventType"])$(id).value="all";$("search").value="";$("generation").value=$("generationCount").textContent;$("startYear").value=minYear;$("endYear").value=maxYear;$("undated").checked=$("approx").checked=true;limit=40;update();fit()}for(const id of ["search","branch","eventType","generation","startYear","endYear","undated","approx"])$(id).addEventListener("input",()=>{limit=40;update()});$("reset").onclick=reset;$("fit").onclick=fit;$("more").onclick=()=>{limit+=40;update()};reset();openLinkedPerson()}).catch(e=>{$("resultCount").textContent="Could not load family data. Run build_atlas_data.py and start the server from the project root.";console.error(e)});
const views={world:[[42,-40],3],us:[[39,-97],4],europe:[[53,11],4],midwest:[[41,-94],6]};document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>map.setView(...views[b.dataset.view]));

function openLinkedPerson() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("person");
  if (!people.has(id)) return;
  const locations = (byPerson.get(id) || []).filter(valid);
  if (locations.length) {
    map.fitBounds(L.latLngBounds(locations.map(event => [event.latitude, event.longitude])), { padding: [30, 30], maxZoom: 11 });
  }
  const requestedEvent = locations.find(event => event.event_id === params.get("event"));
  if (requestedEvent) {
    map.setView([requestedEvent.latitude, requestedEvent.longitude], approximate(requestedEvent) ? 5 : 12);
  }
  showPerson(id);
}
