function escapeHTML(value){ return String(value ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
// Les données antérieures restent conservées ; aucune reconduction automatique en 2027.
function renderSeason2027(a){
  if(String(a.department)!=="44") return "";
  const season=a.season2027;
  const sourced=season?.year===2027 && /^https:\/\//.test(String(season.source||""));
  if(!sourced) return '<p><strong>Préparation 2027 :</strong> tarifs à confirmer. Les informations antérieures ci-dessous ne valent pas confirmation pour 2027.</p>';
  return `<p><strong>Préparation 2027 :</strong> ${escapeHTML(season.label)}</p>
    <p>${escapeHTML(season.note)} <a href="${escapeHTML(season.source)}" target="_blank" rel="noopener noreferrer">${season.sourceType==="secondary"?"Source secondaire 2027":"Source officielle 2027"} ↗</a> <small>(vérifiée le ${escapeHTML(season.checkedAt)})</small></p>`;
}

document.getElementById("year").textContent=new Date().getFullYear();

function normalizeAireSearch(value){
  return value.toLocaleLowerCase("fr").normalize("NFD")
    .replace(/\p{M}/gu,"").replace(/œ/g,"oe").replace(/æ/g,"ae")
    .replace(/['’ʼ\p{Pd}]+/gu," ").replace(/\s+/g," ").trim();
}

function initRegionExplorer(allDepartments, resetAndShowDepartment){
  const mapElement=document.getElementById("region-map");
  const departmentMap=document.getElementById("department-map");
  const regionList=document.getElementById("region-list");
  const departmentList=document.getElementById("department-list");
  const step=document.getElementById("region-step");
  const back=document.getElementById("region-back");
  if(!mapElement||!departmentMap||!regionList||!departmentList)return;
  const normalizeRegion=value=>String(value||"").replace(/[’‘]/g,"'").trim().toLocaleLowerCase("fr");
  const regionNames=[...new Set(allDepartments.map(d=>d.region).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fr"));
  const regionCounts=new Map();
  let countsReady=false;
  let departmentMapRequest=0;
  function countLabel(code){
    const count=regionCounts.get(code)||0;
    return countsReady ? count+' fiche'+(count===1?'':'s') : 'Fiches en cours de chargement';
  }
  function updateCounts(aires){
    for(const a of aires)regionCounts.set(String(a.department),(regionCounts.get(String(a.department))||0)+1);
    countsReady=true;
    departmentList.querySelectorAll('button[data-code]').forEach(button=>{
      button.querySelector('small').textContent=countLabel(button.dataset.code);
    });
    departmentMap.querySelectorAll('path.department-map-path').forEach(path=>{
      const label=path.dataset.departmentLabel+', '+countLabel(path.dataset.code);
      path.setAttribute('aria-label',label);
      path.setAttribute('title',label);
    });
  }
  let map=null, regionLayer=null, departmentSvgPromise=null;
  const overseas=new Set(["Guadeloupe","Martinique","Guyane","La Réunion","Mayotte"]);
  function mainlandLayers(){
    return regionLayer?regionLayer.getLayers().filter(layer=>!overseas.has(layer.feature.properties.nom)):[];
  }
  function showRegions(){
    departmentMapRequest++;
    departmentMap.hidden=true;
    mapElement.hidden=false;
    departmentMap.innerHTML="";
    regionList.hidden=false;
    departmentList.hidden=true;
    departmentList.innerHTML="";
    back.hidden=true;
    step.textContent="Sélectionnez une région sur la carte ou dans la liste.";
    regionLayer?.eachLayer(layer=>layer.setStyle({color:"#ffffff",weight:2,fillColor:"#77a58a",fillOpacity:.72}));
    if(map)setTimeout(()=>{
      map.invalidateSize({pan:false});
      const layers=mainlandLayers();
      if(layers.length)map.fitBounds(L.featureGroup(layers).getBounds(),{padding:[12,12]});
    },0);
  }
  async function showDepartmentMap(name, matches){
    const request=++departmentMapRequest;
    departmentMap.hidden=false;
    mapElement.hidden=true;
    departmentMap.innerHTML="";
    try{
      const markup=await departmentSvgPromise;
      if(request!==departmentMapRequest)return;
      if(!markup)throw new Error('Contours des départements indisponibles');
      departmentMap.innerHTML=markup;
      const svg=departmentMap.querySelector("svg");
      if(!svg)throw new Error("Carte départementale invalide");
      svg.setAttribute("role","group");
      svg.setAttribute("aria-label","Départements de "+name+" ; cliquez sur un département");
      svg.setAttribute("preserveAspectRatio","xMidYMid meet");
      svg.querySelectorAll(".inset").forEach(el=>el.style.display="none");
      const paths=[...svg.querySelectorAll("path[data-code]")];
      const active=[];
      paths.forEach(path=>{
        const code=String(path.dataset.code||"");
        const d=matches.find(dep=>String(dep.code)===code);
        if(!d){path.style.display="none";return;}
        path.classList.add("department-map-path");
        path.style.fill="#8fb59a";
        path.style.stroke="#ffffff";
        path.style.strokeWidth="1.5";
        path.style.cursor="pointer";
        path.style.transition="fill .15s";
        path.setAttribute("role","button");
        path.setAttribute("tabindex","0");
        path.dataset.departmentLabel=d.name+" ("+d.code+")";
        const label=path.dataset.departmentLabel+", "+countLabel(code);
        path.setAttribute("aria-label",label);
        path.setAttribute("title",label);
        path.addEventListener("mouseenter",()=>{path.style.fill="#d8a64c";});
        path.addEventListener("mouseleave",()=>{if(!path.classList.contains("selected"))path.style.fill="#8fb59a";});
        const select=()=>{paths.forEach(p=>p.classList.remove("selected"));path.classList.add("selected");path.style.fill="#d8a64c";resetAndShowDepartment(code);};
        path.addEventListener("click",select);
        path.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();select();}});
        active.push(path);
      });
      if(active.length){
        const boxes=active.map(path=>path.getBBox());
        const minX=Math.min(...boxes.map(box=>box.x)),minY=Math.min(...boxes.map(box=>box.y));
        const maxX=Math.max(...boxes.map(box=>box.x+box.width)),maxY=Math.max(...boxes.map(box=>box.y+box.height));
        const pad=Math.max(8,Math.max(maxX-minX,maxY-minY)*.055);
        svg.setAttribute("viewBox",[minX-pad,minY-pad,maxX-minX+pad*2,maxY-minY+pad*2].join(" "));
      }
    }catch(error){
      if(request!==departmentMapRequest)return;
      console.warn("Carte des départements indisponible",error);
      departmentMap.textContent="La carte n’est pas disponible. Choisissez un département dans la liste à droite.";
    }
  }
  async function chooseRegion(name, zoom=true){
    const matches=allDepartments.filter(d=>normalizeRegion(d.region)===normalizeRegion(name)).sort((a,b)=>String(a.code).localeCompare(String(b.code),"fr",{numeric:true}));
    if(!matches.length)return;
    regionList.hidden=true;
    departmentList.hidden=false;
    back.hidden=false;
    step.textContent=name+" · cliquez sur un département";
    departmentList.innerHTML=matches.map(d=>{
      const code=String(d.code);
      return '<button type="button" class="department-choice" data-code="'+escapeHTML(code)+'"><span><b>'+escapeHTML(code)+'</b> · '+escapeHTML(d.name)+'</span><small>'+countLabel(code)+'</small></button>';
    }).join("");
    departmentList.querySelectorAll("[data-code]").forEach(button=>button.addEventListener("click",()=>resetAndShowDepartment(button.dataset.code)));
    regionLayer?.eachLayer(layer=>layer.setStyle({
      color:"#ffffff",weight:normalizeRegion(layer.feature.properties.nom)===normalizeRegion(name)?3:1.5,
      fillColor:normalizeRegion(layer.feature.properties.nom)===normalizeRegion(name)?"#d8a64c":"#77a58a",
      fillOpacity:normalizeRegion(layer.feature.properties.nom)===normalizeRegion(name) ? .92 : .5
    }));
    if(regionLayer&&zoom){
      const chosen=regionLayer.getLayers().find(layer=>normalizeRegion(layer.feature.properties.nom)===normalizeRegion(name));
      if(chosen)map.fitBounds(chosen.getBounds(),{padding:[18,18],maxZoom:8});
    }
    await showDepartmentMap(name,matches);
  }
  regionList.innerHTML=regionNames.map(name=>'<button type="button" class="region-choice" data-region="'+escapeHTML(name)+'">'+escapeHTML(name)+'</button>').join("");
  regionList.querySelectorAll("[data-region]").forEach(button=>button.addEventListener("click",()=>chooseRegion(button.dataset.region)));
  back.addEventListener("click",showRegions);
  departmentSvgPromise=fetch("departements-2026.svg?v=20261117",{cache:"force-cache"}).then(response=>{
    if(!response.ok)throw new Error("Contours des départements indisponibles");
    return response.text();
  }).catch(()=>null);
  if(typeof L==="undefined"){
    mapElement.textContent="La carte des régions n’est pas disponible. Vous pouvez choisir une région dans la liste.";
    return updateCounts;
  }
  map=L.map("region-map",{scrollWheelZoom:false}).setView([46.6,2.4],5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{
    maxZoom:10,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributeurs'
  }).addTo(map);
  fetch("regions-2026.geojson?v=20261117",{cache:"force-cache"}).then(response=>{
    if(!response.ok)throw new Error("Contours régionaux indisponibles");
    return response.json();
  }).then(data=>{
    regionLayer=L.geoJSON(data,{
      style:()=>({color:"#ffffff",weight:2,fillColor:"#77a58a",fillOpacity:.72}),
      onEachFeature:(feature,layer)=>{
        layer.bindTooltip(feature.properties.nom,{sticky:true});
        layer.on("click",()=>chooseRegion(feature.properties.nom,false));
      }
    }).addTo(map);
    const layers=mainlandLayers();
    if(layers.length)map.fitBounds(L.featureGroup(layers).getBounds(),{padding:[12,12]});
    setTimeout(()=>map.invalidateSize(),0);
  }).catch(error=>console.warn("Carte régionale indisponible",error));
  showRegions();
  return updateCounts;
}

async function initAires(){
  const target=document.getElementById("aire-grid");
  if(!target)return;
  const results=document.getElementById("resultats");
  const resultsTitle=document.getElementById("results-title");
  const showResults=document.getElementById("aire-show-results");
  try{
    const depResponse=await fetch("departements.json");
    if(!depResponse.ok)throw new Error("Liste des départements indisponible");
    const allDepartments=await depResponse.json();
    let pendingDepartment=null;
    let showDepartment=code=>{pendingDepartment=code;};
    const updateRegionCounts=initRegionExplorer(allDepartments,code=>showDepartment(code));

    async function loadAires(url,options){
      try{
        const response=await fetch(url,options);
        if(response.ok)return await response.json();
      }catch(error){
        console.warn("Fichier du répertoire indisponible",url,error);
      }
      return [];
    }
    const [
      existingAires,
      importedAires,
      vendeeAires,
      charenteMaritimeAires,
      hautesPyreneesAires,
      ariegeAires,
      hauteGaronneAires,
      tarnAires,
      aveyronAires,
      lotAires,
      tarnGaronneAires,
      gersAires,
      moselleAires,
      meurtheMoselleAires,
      vosgesAires,
      belfortAires,
      hauteSaoneAires,
      juraAires,
      doubsAires,
      yonneAires,
      nievreAires,
      coteDOrAires,
      saoneEtLoireAires,
      sartheAires,
      ardecheAires,
      dromeAires,
      hauteSavoieAires,
      savoieAires,
      isereAires,
      ainAires,
      rhoneAires,
      loireAires,
      hauteLoireAires,
      cantalAires,
      puyDeDomeAires,
      allierAires,
      eureEtLoirAires,
      loiretAires,
      loirEtCherAires,
      indreEtLoireAires,
      indreAires,
      vienneAires,
      deuxSevresAires,
      charenteAires,
      creuseAires,
      hauteVienneAires,
      correzeAires,
      dordogneAires,
      lotGaronneAires,
      pyreneesAires,
      landesAires,
      girondeAires,
      basRhinAires,
      hautRhinAires,
      hauteMarneAires,
      aubeAires,
      marneAires,
      ardennesAires,
      meuseAires,
      aisneAires,
      oiseAires,
      sommeAires,
      nordAires,
      pasDeCalaisAires,
      seineMaritimeAires,
      eureAires,
      calvadosAires,
      mancheAires,
      orneAires,
      cotesDArmorAires,
      finistereAires,
      illeEtVilaineAires,
      morbihanAires,
      loireAtlantiqueAires,
      seineEtMarneAires,
      essonneAires,
      alpesDeHauteProvenceAires,
      hautesAlpesAires,
      alpesMaritimesAires,
      bouchesDuRhoneAires,
      varAires,
      vaucluseAires,
      pyreneesOrientalesAires,
      heraultAires,
      gardAires,
      lozereAires,
      audeAires,
      cherAires,
      corseDuSudAires,
      hautsDeSeineAires,
      valDeMarneAires,
      hauteCorseAires,
      valDOiseAires,
    ]=await Promise.all([
      fetch("aires.json").then(response=>{
        if(!response.ok)throw new Error("Données indisponibles");
        return response.json();
      }),
      loadAires("aires-pdl.json?v=20261113-336-saison2027", {cache:"no-store"}),
      loadAires("aires-vendee.json"),
      loadAires("aires-charente-maritime.json"),
      loadAires("aires-hautes-pyrenees.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-ariege.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-haute-garonne.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-tarn.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-aveyron.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-lot.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-tarn-et-garonne.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-gers.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-moselle.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-meurthe-et-moselle.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-vosges.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-territoire-de-belfort.json?v=20261018-1", {cache:"no-store"}),
      loadAires("aires-haute-saone.json?v=20261018-1", {cache:"no-store"}),
      loadAires("aires-jura.json?v=20261019-2", {cache:"no-store"}),
      loadAires("aires-doubs.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-yonne.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-nievre.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-cote-d-or.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-saone-et-loire.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-sarthe.json?v=20261116-1", {cache:"no-store"}),
      loadAires("aires-ardeche.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-drome.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-haute-savoie.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-savoie.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-isere.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-ain.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-rhone.json?v=20261014-1", {cache:"no-store"}),
      loadAires("aires-loire.json?v=20261019-20", {cache:"no-store"}),
      loadAires("aires-haute-loire.json?v=20261019-3", {cache:"no-store"}),
      loadAires("aires-cantal.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-puy-de-dome.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-allier.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-eure-et-loir.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-loiret.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-loir-et-cher.json?v=20261019-15", {cache:"no-store"}),
      loadAires("aires-indre-et-loire.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-indre.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-vienne.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-deux-sevres.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-charente.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-creuse.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-haute-vienne.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-correze.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-dordogne.json?v=20261013-1", {cache:"no-store"}),
      loadAires("aires-lot-et-garonne.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-pyrenees-atlantiques.json?v=20261012-1", {cache:"no-store"}),
      loadAires("aires-landes.json?v=20261019-3", {cache:"no-store"}),
      loadAires("aires-gironde.json"),
      loadAires("aires-bas-rhin.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-haut-rhin.json?v=20261018-final", {cache:"no-store"}),
      loadAires("aires-haute-marne.json?v=20261018-1", {cache:"no-store"}),
      loadAires("aires-aube.json?v=20261018-2", {cache:"no-store"}),
      loadAires("aires-marne.json?v=20261018-1", {cache:"no-store"}),
      loadAires("aires-ardennes.json?v=20261018-4", {cache:"no-store"}),
      loadAires("aires-meuse.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-aisne.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-oise.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-somme.json?v=20261018-2", {cache:"no-store"}),
      loadAires("aires-nord.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-pas-de-calais.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-seine-maritime.json?v=20261018-2", {cache:"no-store"}),
      loadAires("aires-eure.json?v=20261018-2", {cache:"no-store"}),
      loadAires("aires-calvados.json?v=20261018-5", {cache:"no-store"}),
      loadAires("aires-manche.json?v=20261018-2", {cache:"no-store"}),
      loadAires("aires-orne.json?v=20261018-final", {cache:"no-store"}),
      loadAires("aires-cotes-d-armor.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-finistere.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-ille-et-vilaine.json?v=20261018-44", {cache:"no-store"}),
      loadAires("aires-morbihan.json?v=20261015-1", {cache:"no-store"}),
      loadAires("aires-loire-atlantique.json?v=20261101-78", {cache:"no-store"}),
      loadAires("aires-seine-et-marne.json?v=20261116-1", {cache:"no-store"}),
      loadAires("aires-essonne.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-alpes-de-haute-provence.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-hautes-alpes.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-alpes-maritimes.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-bouches-du-rhone.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-var.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-vaucluse.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-pyrenees-orientales.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-herault.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-gard.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-lozere.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-aude.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-cher.json?v=20261016-1", {cache:"no-store"}),
      loadAires("aires-corse-du-sud.json"),
      loadAires("aires-hauts-de-seine.json"),
      loadAires("aires-val-de-marne.json"),
      loadAires("aires-haute-corse.json"),
      loadAires("aires-val-doise.json"),
    ]);
    const aires=existingAires.concat(Array.isArray(importedAires)?importedAires.filter(x=>!(x.duplicateOfSourceId&&importedAires.some(y=>String(y.department)===String(x.department)&&String(y.sourceId||"")===String(x.duplicateOfSourceId)))):[],Array.isArray(vendeeAires)?vendeeAires:[],Array.isArray(charenteMaritimeAires)?charenteMaritimeAires:[],Array.isArray(girondeAires)?girondeAires:[],Array.isArray(landesAires)?landesAires:[],Array.isArray(pyreneesAires)?pyreneesAires:[],Array.isArray(lotGaronneAires)?lotGaronneAires:[],Array.isArray(dordogneAires)?dordogneAires:[],Array.isArray(correzeAires)?correzeAires:[],Array.isArray(hauteVienneAires)?hauteVienneAires:[],Array.isArray(creuseAires)?creuseAires:[],Array.isArray(charenteAires)?charenteAires:[],Array.isArray(deuxSevresAires)?deuxSevresAires:[],Array.isArray(vienneAires)?vienneAires:[],Array.isArray(indreAires)?indreAires:[],Array.isArray(indreEtLoireAires)?indreEtLoireAires:[],Array.isArray(loirEtCherAires)?loirEtCherAires:[],Array.isArray(loiretAires)?loiretAires:[],Array.isArray(eureEtLoirAires)?eureEtLoirAires:[],Array.isArray(allierAires)?allierAires:[],Array.isArray(puyDeDomeAires)?puyDeDomeAires:[],Array.isArray(cantalAires)?cantalAires:[],Array.isArray(hauteLoireAires)?hauteLoireAires:[],Array.isArray(loireAires)?loireAires:[],Array.isArray(rhoneAires)?rhoneAires:[],Array.isArray(ainAires)?ainAires:[],Array.isArray(isereAires)?isereAires:[],Array.isArray(savoieAires)?savoieAires:[],Array.isArray(hauteSavoieAires)?hauteSavoieAires:[],Array.isArray(dromeAires)?dromeAires:[],Array.isArray(ardecheAires)?ardecheAires:[],Array.isArray(saoneEtLoireAires)?saoneEtLoireAires:[],Array.isArray(sartheAires)?sartheAires:[],Array.isArray(coteDOrAires)?coteDOrAires:[],Array.isArray(nievreAires)?nievreAires:[],Array.isArray(yonneAires)?yonneAires:[],Array.isArray(doubsAires)?doubsAires:[],Array.isArray(juraAires)?juraAires:[],Array.isArray(hauteSaoneAires)?hauteSaoneAires:[],Array.isArray(belfortAires)?belfortAires:[],Array.isArray(vosgesAires)?vosgesAires:[],Array.isArray(meurtheMoselleAires)?meurtheMoselleAires:[],Array.isArray(moselleAires)?moselleAires:[],Array.isArray(gersAires)?gersAires:[],Array.isArray(tarnGaronneAires)?tarnGaronneAires:[],Array.isArray(lotAires)?lotAires:[],Array.isArray(aveyronAires)?aveyronAires:[],Array.isArray(tarnAires)?tarnAires:[],Array.isArray(hauteGaronneAires)?hauteGaronneAires:[],Array.isArray(ariegeAires)?ariegeAires:[],Array.isArray(hautesPyreneesAires)?hautesPyreneesAires:[],Array.isArray(basRhinAires)?basRhinAires:[],Array.isArray(hautRhinAires)?hautRhinAires:[],Array.isArray(hauteMarneAires)?hauteMarneAires:[],Array.isArray(aubeAires)?aubeAires:[],Array.isArray(marneAires)?marneAires:[],Array.isArray(ardennesAires)?ardennesAires:[],Array.isArray(meuseAires)?meuseAires:[],Array.isArray(aisneAires)?aisneAires:[],Array.isArray(oiseAires)?oiseAires:[],Array.isArray(sommeAires)?sommeAires:[],Array.isArray(nordAires)?nordAires:[],Array.isArray(pasDeCalaisAires)?pasDeCalaisAires:[],Array.isArray(seineMaritimeAires)?seineMaritimeAires:[],Array.isArray(eureAires)?eureAires:[],Array.isArray(calvadosAires)?calvadosAires:[],Array.isArray(mancheAires)?mancheAires:[],Array.isArray(orneAires)?orneAires:[],Array.isArray(cotesDArmorAires)?cotesDArmorAires:[],Array.isArray(finistereAires)?finistereAires:[],Array.isArray(illeEtVilaineAires)?illeEtVilaineAires:[],Array.isArray(morbihanAires)?morbihanAires:[],Array.isArray(loireAtlantiqueAires)?loireAtlantiqueAires.filter(a=>!importedAires.some(b=>a.duplicateOfSourceId&&String(a.duplicateOfSourceId)===String(b.sourceId||"")&&String(b.department)==="44")&&!([["way/824236451","ACCAMEDREFFEAC"],["way/909580170","ACCAMPDL044V50028L"],["way/909637849","ACCAMEAIREDECAMPINGCARPONTCHATEAU"],["way/411102226","ACCAMPDL044V50420T"],["way/1232804505","ACCAMEAIRECAMPINGCARWELCOMFROSSAY"]].some(pair=>String(a.sourceId||"")===pair[0]&&importedAires.some(b=>String(b.sourceId||"")===pair[1]&&String(b.department)==="44")))&&!importedAires.some(b=>b.department==="44"&&Number.isFinite(Number(a.latitude))&&Number.isFinite(Number(a.longitude))&&Number.isFinite(Number(b.latitude))&&Number.isFinite(Number(b.longitude))&&Math.abs(Number(a.latitude)-Number(b.latitude))<0.0003&&Math.abs(Number(a.longitude)-Number(b.longitude))<0.0003||b.department==="44"&&Math.abs(Number(a.latitude)-Number(b.latitude))<0.001&&Math.abs(Number(a.longitude)-Number(b.longitude))<0.001&&String(a.name||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"")===String(b.name||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,""))):[],Array.isArray(seineEtMarneAires)?seineEtMarneAires:[],Array.isArray(essonneAires)?essonneAires:[],Array.isArray(alpesDeHauteProvenceAires)?alpesDeHauteProvenceAires:[],Array.isArray(hautesAlpesAires)?hautesAlpesAires:[],Array.isArray(alpesMaritimesAires)?alpesMaritimesAires:[],Array.isArray(bouchesDuRhoneAires)?bouchesDuRhoneAires:[],Array.isArray(varAires)?varAires:[],Array.isArray(vaucluseAires)?vaucluseAires:[],Array.isArray(pyreneesOrientalesAires)?pyreneesOrientalesAires:[],Array.isArray(heraultAires)?heraultAires:[],Array.isArray(gardAires)?gardAires:[],Array.isArray(lozereAires)?lozereAires:[],Array.isArray(audeAires)?audeAires:[],Array.isArray(cherAires)?cherAires:[], Array.isArray(corseDuSudAires)?corseDuSudAires:[], Array.isArray(hautsDeSeineAires)?hautsDeSeineAires:[], Array.isArray(valDeMarneAires)?valDeMarneAires:[], Array.isArray(hauteCorseAires)?hauteCorseAires:[], Array.isArray(valDOiseAires)?valDOiseAires.filter(a=>!(a.city==="Auvers-sur-Oise"&&a.name.startsWith("Camping GCU")&&existingAires.some(b=>b.department==="95"&&b.city===a.city&&b.name==="Camping GCU"))):[]);
    // Compteur indicatif du réseau CAMPING-CAR PARK parmi les fiches réellement chargées.
    // Une même aire importée deux fois ne doit pas être comptée deux fois.
    const ccpKeys=new Set();
    for(const aire of aires){
      const label=String(aire.name||"");
      const operator=String(aire.operator||aire.brand||"");
      if(!/camping[\s-]*car[\s-]*park/i.test(label+" "+operator))continue;
      const lat=Number(aire.latitude),lon=Number(aire.longitude);
      const key=Number.isFinite(lat)&&Number.isFinite(lon)&&lat!==0&&lon!==0
        ? String(aire.department||"")+"|"+lat.toFixed(3)+"|"+lon.toFixed(3)
        : String(aire.department||"")+"|"+label.toLowerCase().trim();
      ccpKeys.add(key);
    }
    const ccpCounter=document.getElementById("ccp-count");
    if(ccpCounter)ccpCounter.textContent=ccpKeys.size.toLocaleString("fr-FR");
    const selector=document.getElementById("aire-department");
    const departmentNames=new Map(allDepartments.map(d=>[String(d.code),d.name]));
    allDepartments.slice().sort((a,b)=>String(a.code).localeCompare(String(b.code),"fr",{numeric:true})).forEach(d=>{
      const option=document.createElement("option");
      option.value=d.code;
      option.textContent=d.code+" — "+d.name;
      selector.append(option);
    });
    const query=document.getElementById("aire-search");
    const service=document.getElementById("aire-service");
    const kind=document.getElementById("aire-kind");
    const progress=document.getElementById("aire-progress");
    const gpsOnly=document.getElementById("aire-gps-only");
    const hideUnverifiedNight=document.getElementById("aire-hide-unverified-night");
    const tariff=document.getElementById("aire-tariff");
    const reset=document.getElementById("aire-reset");
    const shareButton=document.getElementById("aire-share");
    const shareStatus=document.getElementById("aire-share-status");

    function restoreAireStateFromUrl(){
      const params=new URLSearchParams(window.location.search);
      const department=params.get("dep");
      if(allDepartments.some(d=>String(d.code)===department))selector.value=department;
      query.value=(params.get("q")||"").slice(0,120);
      const restoreOption=(element,value)=>{if([...element.options].some(option=>option.value===value))element.value=value;};
      restoreOption(kind,params.get("type"));
      restoreOption(tariff,params.get("tarif"));
      restoreOption(service,params.get("service"));
      gpsOnly.checked=params.get("gps")==="1";
      hideUnverifiedNight.checked=params.get("nuit")==="1";
    }
    function syncAireStateToUrl(){
      const url=new URL(window.location.href);
      ["dep","q","type","tarif","service","gps","nuit"].forEach(key=>url.searchParams.delete(key));
      const state={
        dep:selector.value,
        q:query.value.trim().slice(0,120),
        type:kind.value,
        tarif:tariff.value,
        service:service.value,
        gps:gpsOnly.checked?"1":"",
        nuit:hideUnverifiedNight.checked?"1":""
      };
      Object.entries(state).forEach(([key,value])=>{if(value)url.searchParams.set(key,value);});
      window.history.replaceState(window.history.state,"",url);
    }
    function shortAireText(value,max=125){
      const text=String(value||"Information non renseignée").replace(/\s+/g," ").trim();
      return text.length>max?text.slice(0,max-1).trimEnd()+"…":text;
    }
    function servicesSummary(a){
      const services=Array.isArray(a.services)?a.services.filter(Boolean):[];
      if(!services.length)return "Non précisés dans la fiche";
      const shown=services.slice(0,3).join(", ");
      return services.length>3?shown+" + "+(services.length-3):shown;
    }
    function formatTariffCheckDate(value){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
      const date=new Date(value+"T00:00:00Z");
      if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)return value;
      return date.toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
    }
    function tariffSummaryLabel(a){
      const year=String(a.priceYear??"");
      return /^20\d{2}$/.test(year) ? "Tarif indiqué pour "+year : "Tarif";
    }
    function renderTariffSummary(a){
      const label=tariffSummaryLabel(a);
      const raw=String(a.price||"");
      const lines=raw.split(/;\s*|\n+/).map(part=>part.trim()).filter(Boolean);
      const stayStart=/^(?:(?:tarif\s+)?(?:19|20)\d{2}\s*:\s*)?(?:stationnement|nuitée|emplacement|parking)(?!\p{L})/iu;
      const serviceStart=/^(?:(?:forfait|tarif)\s+(?:des?\s+)?)?(?:services?|eau|vidanges?|électricité|borne)(?!\p{L})/iu;
      const priced=/(?:\d\s*€|\bgratuit(?:e|s|es)?\b)/iu;
      const stay=lines.filter(part=>stayStart.test(part)&&priced.test(part));
      const services=lines.filter(part=>serviceStart.test(part)&&priced.test(part));
      if(stay.length===1&&services.length===1&&lines.length===2){
        return '<p class="aire-summary-price"><strong>'+label+' · Stationnement / nuitée :</strong> '+escapeHTML(stay[0])+'</p>'
          +'<p class="aire-summary-price"><strong>Frais de services :</strong> '+escapeHTML(services[0])+'</p>';
      }
      return '<p class="aire-summary-price"><strong>'+label+' :</strong> '+escapeHTML(shortAireText(raw))+'</p>';
    }
    function renderTariffDetails(a){
      const raw=String(a.price||"Tarif non renseigné");
      const stay=[],service=[],other=[];
      raw.split(/(?:[;\\n]+|(?<=[.!?])\\s+(?=[A-ZÀ-ÖØ-Þ0-9]))/u).map(part=>part.trim()).filter(Boolean).forEach(part=>{
        const hasStay=/stationnement|parking|nuitée|nuit\\b|emplacement|24\\s*h/i.test(part);
        const hasService=/borne|services?|eau\\b|vidange|électricité|electricite/i.test(part);
        if(hasStay&&!hasService)stay.push(part);
        else if(hasService&&!hasStay)service.push(part);
        else other.push(part);
      });
      const heading=String(a.department)==="44"
        ? (a.priceYear===2026?"Référence tarifaire 2026":"Référence tarifaire antérieure à 2027")
        : (a.priceStatus==="not_applicable_for_night_stay"?"Tarif indiqué sur la fiche":"Tarif indiqué");
      const checked=a.priceCheckedAt||a.priceVerifiedOn||"";
      return '<div class="tariff-breakdown">'
        +'<p><strong>'+escapeHTML(heading)+' :</strong> '+escapeHTML(raw)+'</p>'
        +(stay.length?'<p><strong>Stationnement / nuitée :</strong> '+escapeHTML(stay.join(" · "))+'</p>':"")
        +(service.length?'<p><strong>Services et bornes :</strong> '+escapeHTML(service.join(" · "))+'</p>':"")
        +(other.length?'<p><strong>Autres précisions tarifaires :</strong> '+escapeHTML(other.join(" · "))+'</p>':"")
        +'<p class="tariff-check-date"><strong>Vérification du tarif :</strong> '+escapeHTML(formatTariffCheckDate(checked)||"Date non précisée dans la fiche.")+'</p>'
        +'</div>';
    }
    function classifyAireKind(a){
      const type=String(a.type||"").toLocaleLowerCase("fr").trim();
      if(/^camping\b/.test(type)||/\b(?:dans|au|en) camping(?: municipal| privé| à la ferme)?\b/.test(type)||/^emplacements? camping-car dans un camping\b/.test(type))return "camping";
      if(/pique[- ]nique/.test(type))return "picnic";
      if(/^(?:parking|stationnement|point de stationnement)\b/.test(type))return "parking";
      if(/^(?:borne|point de services|point de vidange)\b/.test(type))return "borne";
      if(/^accueil\b/.test(type))return "accueil";
      if(/^aire\b/.test(type))return "aire";
      return "other";
    }
    function classifyAireTariff(a){
      const text=[a.price,a.priceDetail,a.priceNote,a.priceVerification,a.priceType,a.type].filter(Boolean).join(" ").toLocaleLowerCase("fr");
      const isFree=/\bgratuit(?:e|s|es)?\b|\bsans\s+frais\b|gratuitement/.test(text);
      const hasPaidWord=/\bpayant(?:e|s|es)?\b/.test(text);
      const positiveAmount=[...text.matchAll(/(\d+(?:[,.]\d+)?)\s*€/g)].some(match=>Number(match[1].replace(",", "."))>0);
      const uncertain=/non confirmé|non renseigné|à confirmer|a confirmer|à vérifier|a verifier|inconnu|non communiqué|non communique/.test(text);
      if(isFree&&(hasPaidWord||positiveAmount))return "mixed";
      if(isFree&&uncertain)return "unknown";
      if(isFree)return "free";
      if(hasPaidWord||positiveAmount)return "paid";
      return "unknown";
    }
    function tariffLabel(a){
      return ({paid:"Payant indiqué",free:"Gratuit indiqué",mixed:"Tarif mixte ou sous conditions",unknown:"Tarif à confirmer"})[classifyAireTariff(a)];
    }

    const servicePatterns={
      water:/eau potable/i,
      drain:/vidange/i,
      electric:/électricit/i,
      parking:/stationnement/i
    };
    const pageSize=24;
    let visibleCount=pageSize;
    const more=document.getElementById("aire-more");
    let showAllRequested=false;
    function display(resetPage=true){
      if(resetPage)visibleCount=pageSize;
      const q=normalizeAireSearch(query.value);
      const hasFilters=Boolean(q||selector.value||kind.value||tariff.value||service.value||gpsOnly.checked||hideUnverifiedNight.checked);
      results.hidden=!hasFilters&&!showAllRequested;
      if(results.hidden){
        target.replaceChildren();
        syncAireStateToUrl();
        return;
      }
      const departmentName=departmentNames.get(selector.value);
      resultsTitle.textContent=departmentName?`${departmentName} (${selector.value})`:"Lieux recensés";
      const subset=selector.value?aires.filter(a=>a.department===selector.value):aires;
      const gpsCount=subset.filter(a=>Number.isFinite(a.latitude)&&Number.isFinite(a.longitude)).length;
      const nightUnverifiedCount=subset.filter(a=>a.overnightStatus==="not_established").length;
      const nightProhibitedCount=subset.filter(a=>a.overnightStatus==="prohibited").length;
      progress.textContent=subset.length+" lieu"+(subset.length>1?"x":"")+" recensé"+(subset.length>1?"s":"")+" "+(selector.value?"dans ce département":"dans "+new Set(aires.map(a=>a.department)).size+" départements sur 101")  +", dont "+gpsCount+" avec coordonnées GPS, "+nightUnverifiedCount+" dont la nuitée n’est pas établie et "+nightProhibitedCount+" sans nuitée autorisée. Base non exhaustive.";
      const filtered=aires.filter(a=>
        (!selector.value||a.department===selector.value)
        &&(!q||normalizeAireSearch([a.name,a.city,a.type,a.department,a.address,a.postalCode].join(" ")).includes(q))
        &&(!kind.value||classifyAireKind(a)===kind.value)
        &&(!tariff.value||classifyAireTariff(a)===tariff.value)
        &&(!service.value||(a.services||[]).some(v=>servicePatterns[service.value].test(v)))
        &&(!gpsOnly.checked||(Number.isFinite(a.latitude)&&Number.isFinite(a.longitude)))
        &&(!hideUnverifiedNight.checked||!(a.overnightStatus==="not_established"||a.overnightStatus==="prohibited"))
      );
      filtered.sort((a,b)=>
        String(a.department||"").localeCompare(String(b.department||""),"fr",{numeric:true})
        ||String(a.name||"").localeCompare(String(b.name||""),"fr",{sensitivity:"base",numeric:true})
        ||String(a.city||"").localeCompare(String(b.city||""),"fr",{sensitivity:"base"})
      );
      const visible=filtered.slice(0,visibleCount);
      let previousDepartment="";
      target.innerHTML=visible.map(a=>{
        const code=String(a.department||"");
        const heading=!selector.value&&code!==previousDepartment
          ? '<h3 class="aire-group-heading">'+escapeHTML(code)+' — '+escapeHTML(departmentNames.get(code)||"Département")+'</h3>'
          : "";
        previousDepartment=code;
        const tariffCheckedAt=a.priceCheckedAt||a.priceVerifiedOn;
        const canNavigate=Number.isFinite(a.latitude)&&Number.isFinite(a.longitude)
          &&Math.abs(a.latitude)<=90&&Math.abs(a.longitude)<=180&&(a.latitude!==0||a.longitude!==0);
        const overnightNotice={
          prohibited:"Nuitée non autorisée",
          not_established:"Nuitée à confirmer"
        }[a.overnightStatus];
        return heading+`<article class="department-card aire-card" style="cursor:default;text-align:left">
        <span class="card-top"><span class="department-code">${escapeHTML(a.department)}</span><span class="card-score aire-type" style="font-size:.85rem">${escapeHTML(a.type)}</span><span class="tariff-tag tariff-${classifyAireTariff(a)}">${escapeHTML(tariffLabel(a))}</span></span>
        <span class="card-name">${escapeHTML(a.name)}</span>
        <span class="card-foot">${escapeHTML(a.city)}</span>
        ${a.address?`<p><strong>Adresse :</strong> ${escapeHTML(a.address)}</p>`:""}
        ${renderTariffSummary(a)}
        ${tariffCheckedAt?`<p class="aire-summary-price"><small>Vérification du tarif · ${escapeHTML(formatTariffCheckDate(tariffCheckedAt))}</small></p>`:""}
        <p class="aire-summary-services"><strong>Services :</strong> ${escapeHTML(servicesSummary(a))}</p>
        ${overnightNotice?`<p><strong>${overnightNotice}</strong></p>`:""}
        ${canNavigate?`<a class="button button-dark" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(a.latitude+","+a.longitude)}" target="_blank" rel="noopener noreferrer" aria-label="Itinéraire vers ${escapeHTML(a.name)}">Itinéraire ↗</a>`:""}
        <details class="aire-details"><summary>Voir la fiche complète</summary><div class="aire-detail-body">
        ${a.overnightStatus==="prohibited" ? `<p><strong>Attention : nuitée non autorisée sur ce lieu.</strong> ${escapeHTML(a.overnightReason||"Point de services ou stationnement réservé à la journée.")} Consultez la source officielle avant tout déplacement.</p>` : ""}
        ${a.overnightStatus==="not_established" ? (/pique-nique/i.test(String(a.type||"")) ? `<p><strong>Attention : aire de pique-nique seulement.</strong> Nuitée camping-car non confirmée. Vérifier auprès de la mairie avant de s'y installer pour la nuit.</p>` : `<p><strong>Attention : nuitée camping-car non confirmée.</strong> Le lieu est signalé pour l'arrêt ou le stationnement, mais l'autorisation de nuitée n'a pas été établie. Vérifier la réglementation locale auprès de la mairie.</p>`) : ""}
        ${a.department==="44"&&a.sharedSiteWithSourceId ? `<p><strong>Site partagé :</strong> ce point se rapporte à un ensemble également décrit sur une autre fiche. Ne pas additionner automatiquement les capacités de stationnement.</p>` : ""}
        ${a.department==="44"&&a.potentialDuplicateOfSourceId ? `<p><strong>Doublon possible :</strong> ce point peut correspondre à un autre lieu déjà recensé.</p>` : ""}
        <p><strong>Services :</strong> ${escapeHTML((Array.isArray(a.services)?a.services:[]).join(", "))}</p>
        ${a.gpsEvidenceNote?`<p><strong>Précision GPS :</strong> ${escapeHTML(a.gpsEvidenceNote)}</p>`:""}
        ${a.receptionHoursNote?`<p><strong>Accueil :</strong> ${escapeHTML(a.receptionHoursNote)}</p>`:""}
        ${renderSeason2027(a)}
        ${renderTariffDetails(a)}
        ${a.publishedTariff2026Note&&a.publishedTariff2026Source&&/^https:\/\//.test(String(a.publishedTariff2026Source))?`<p><strong>Barème officiel d'emplacement 2026 — application au camping-car à confirmer :</strong> ${escapeHTML(a.publishedTariff2026Note)} <a href="${escapeHTML(a.publishedTariff2026Source)}" target="_blank" rel="noopener noreferrer">Voir la grille officielle ↗</a></p>`:""}
        ${a.minimumStay2026Clarification? `<p><strong>Réservation et promotion :</strong> ${escapeHTML(a.minimumStay2026Clarification)} ${a.minimumStay2026Source&&/^https:\/\//.test(String(a.minimumStay2026Source))?`<a href="${escapeHTML(a.minimumStay2026Source)}" target="_blank" rel="noopener noreferrer">Source officielle ↗</a>`:""}</p>`:""}
        ${a.feesEvidenceNote? `<p><strong>Frais documentés — application au camping-car à confirmer :</strong> ${escapeHTML(a.feesEvidenceNote)} ${a.feesEvidenceDocument&&/^https:\/\//.test(String(a.feesEvidenceDocument))?`<a href="${escapeHTML(a.feesEvidenceDocument)}" target="_blank" rel="noopener noreferrer">Source des frais ↗</a>`:""}</p>`:""}
        ${a.bookingTypeOfficial? `<p><strong>Offre à vérifier :</strong> ${escapeHTML(a.bookingTypeOfficial)} ${a.bookingTypeSource&&/^https:\/\//.test(String(a.bookingTypeSource))?`<a href="${escapeHTML(a.bookingTypeSource)}" target="_blank" rel="noopener noreferrer">Site du camping ↗</a>`:""}</p>`:""}
        ${a.fees2026?`<p><strong>Frais annexes 2026 :</strong> ${escapeHTML(a.fees2026)} ${a.fees2026Source&&/^https:\/\//.test(String(a.fees2026Source))?`<a href="${escapeHTML(a.fees2026Source)}" target="_blank" rel="noopener noreferrer">Source des frais 2026 ↗</a>`:""}</p>`:""}
        ${a.indicative2026RateLabel&&a.indicative2026RateYear===2026&&/^https:\/\//.test(String(a.indicative2026RateSource||""))?`<p><strong>Repère indicatif 2026 (non confirmé par le camping) :</strong> ${escapeHTML(a.indicative2026RateLabel)} <a href="${escapeHTML(a.indicative2026RateSource)}" target="_blank" rel="noopener noreferrer">Source CampingFrance ↗</a></p>`:""}
        ${a.operationalWarning?`<p><strong>Horaires ou conditions à vérifier :</strong> ${escapeHTML(a.operationalWarning)}</p>`:""}
        ${a.priceYear===2026&&a.priceEvidenceDocument&&/^https:\/\//.test(String(a.priceEvidenceDocument))?`<p><a href="${escapeHTML(a.priceEvidenceDocument)}" target="_blank" rel="noopener noreferrer">Consulter la grille tarifaire 2026 ↗</a> <small>(les conditions d’accès et le tarif appliqué peuvent dépendre du statut du voyageur)</small></p>`:""}
        ${a.accessNote?`<p><strong>Conditions d’accès :</strong> ${escapeHTML(a.accessNote)}</p>`:""}
        ${a.nearbyStayNote&&a.nearbyStaySource&&/^https:\/\//.test(String(a.nearbyStaySource))?`<p><strong>Site accueillant des nuitées à proximité :</strong> ${escapeHTML(a.nearbyStayNote)} <a href="${escapeHTML(a.nearbyStaySource)}" target="_blank" rel="noopener noreferrer">Source municipale ↗</a></p>`:""}
        ${a.contactPhone&&/^[+0-9 ().-]{10,25}$/.test(String(a.contactPhone))?`<p><strong>${a.contactRole==="mairie"?"Mairie — accès et tarifs :":a.contactRole==="ferme"?"Contacter la ferme :":a.contactRole==="site_proche"?"Renseignements sur le site proche :":a.contactRole==="camping"?"Contacter le camping :":a.contactRole==="centre"?"Contacter le gestionnaire :":"Contact tarif :"}</strong> <a href="tel:${String(a.contactPhone).replace(/[^+0-9]/g,"")}">${escapeHTML(a.contactPhone)}</a> <small>(contact public sourcé ; prix et conditions de nuitée non certifiés par un appel)</small></p>`:""}
        ${a.contactEmail&&/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(String(a.contactEmail))&&/^https:\/\//.test(String(a.contactEmailSource||""))?`<p><strong>Courriel du contact :</strong> <a href="mailto:${escapeHTML(a.contactEmail)}">${escapeHTML(a.contactEmail)}</a> <small>(contact public sourcé ; tarif à confirmer)</small></p>`:""}
        <p><strong>À vérifier :</strong> ${escapeHTML(a.status)}</p>
        ${a.dataAttribution?`<p><small>Données : ${escapeHTML(a.dataAttribution)} — ${escapeHTML(a.dataLicense||"Licence non indiquée")}</small></p>`:""}
        ${a.sourceOfficial&&a.sourceOfficial!==a.source&&/^https?:\/\//i.test(String(a.sourceOfficial))?`<a href="${escapeHTML(a.sourceOfficial)}" target="_blank" rel="noopener noreferrer">Source du lieu ↗</a> · `:""}<a href="${escapeHTML(a.source)}" target="_blank" rel="noopener noreferrer">Données d’origine ↗</a>
        </div></details>
      </article>`;
      }).join("");
      more.hidden=filtered.length<=visibleCount;
      more.textContent="Voir plus de fiches ("+Math.min(pageSize,Math.max(0,filtered.length-visibleCount))+" suivantes)";
      document.getElementById("aire-count").textContent=filtered.length+" lieu"+(filtered.length>1?"x":"");
      const typeLabels={
        aire:["aire / aire d’étape","aires / aires d’étape"],
        camping:["camping","campings"],
        parking:["parking","parkings"],
        borne:["borne ou point de services","bornes ou points de services"],
        accueil:["accueil à la ferme/chez un hôte","accueils à la ferme/chez des hôtes"],
        picnic:["aire de pique-nique","aires de pique-nique"],
        other:["autre lieu","autres lieux"]
      };
      const typeCounts=new Map();
      filtered.forEach(a=>{
        const category=classifyAireKind(a);
        typeCounts.set(category,(typeCounts.get(category)||0)+1);
      });
      const breakdown=Object.entries(typeLabels)
        .filter(([category])=>(typeCounts.get(category)||0)>0)
        .map(([category,labels])=>{
          const count=typeCounts.get(category);
          return count+" "+labels[count===1?0:1];
        });
      document.getElementById("aire-breakdown").textContent=filtered.length
        ? "Répartition des résultats : "+breakdown.join(" · ")
        : "Aucune fiche ne correspond aux filtres.";

      const empty=document.getElementById("aire-empty");
      empty.hidden=filtered.length>0;
      empty.textContent=selector.value && !q
        ? "Aucune aire encore recensée pour ce département. Notre base est en cours de construction."
        : "Aucun lieu ne correspond à votre recherche.";
      syncAireStateToUrl();
    }
    function selectDepartmentFromExplorer(code){
      selector.value=code;
      query.value="";
      kind.value="";
      tariff.value="";
      service.value="";
      gpsOnly.checked=false;
      hideUnverifiedNight.checked=false;
      display();
      results.scrollIntoView({behavior:"smooth",block:"start"});
    }
    restoreAireStateFromUrl();
    if(shareButton)shareButton.addEventListener("click",async()=>{
      const shareData={title:"Camping-Car France — lieux recensés",text:"Ma recherche de lieux pour camping-car",url:window.location.href};
      try{
        if(navigator.share){
          await navigator.share(shareData);
          if(shareStatus)shareStatus.textContent="Recherche partagée.";
        }else if(navigator.clipboard&&navigator.clipboard.writeText){
          await navigator.clipboard.writeText(window.location.href);
          if(shareStatus)shareStatus.textContent="Lien copié : vous pouvez l’envoyer.";
        }else if(shareStatus){
          shareStatus.textContent="Copiez l’adresse de cette page depuis la barre du navigateur.";
        }
      }catch(error){
        if(error&&error.name!=="AbortError"&&shareStatus)shareStatus.textContent="Le partage n’a pas abouti. Vous pouvez copier l’adresse de la page.";
      }
    });
    updateRegionCounts?.(aires);
    showDepartment=selectDepartmentFromExplorer;
    showResults.disabled=false;
    showResults.addEventListener("click",()=>{
      showAllRequested=true;
      display();
      results.scrollIntoView({behavior:"smooth",block:"start"});
    });
    more.addEventListener("click",()=>{visibleCount+=pageSize;display(false);});
    selector.addEventListener("change",()=>display());
    query.addEventListener("input",()=>display());
    query.addEventListener("keydown",event=>{
      if(event.key!=="Enter"||event.isComposing)return;
      event.preventDefault();
      showResults.click();
    });
    kind.addEventListener("change",()=>display());
    tariff.addEventListener("change",()=>display());
    service.addEventListener("change",()=>display());
    gpsOnly.addEventListener("change",()=>display());
    hideUnverifiedNight.addEventListener("change",()=>display());
    reset.addEventListener("click",()=>{
      showAllRequested=false;
      selector.value="";query.value="";kind.value="";tariff.value="";service.value="";gpsOnly.checked=false;hideUnverifiedNight.checked=false;display();
    });
    if(pendingDepartment)showDepartment(pendingDepartment);
    else display();
  }catch(e){console.error("Erreur du répertoire des aires :",e);results.hidden=false;document.getElementById("aire-progress").textContent="";target.textContent="Le répertoire des aires est temporairement indisponible. Détail : "+(e&&e.message?e.message:"erreur inconnue");}
}
initAires();

