/* Shared funding Sankey for the district explorer and statewide story.
   A7 current expenditures are not program allocations. Keep years/scopes separate. */
(() => {
  "use strict";
  const load = path => fetch(path).then(r => {
    if (!r.ok) throw Error(r.status);
    return r.json();
  });
  const data = Promise.allSettled([
    load("data/a7-expense-types-fy2026.json"),
    load("data/state-programs-2025.json")
  ]);
  const money = n => n.toLocaleString("en-US", {style:"currency",currency:"USD",maximumFractionDigits:0});
  const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const sourceSpecs = [["state","State","#377da3"],["federal","Federal","#b39a72"],["local","Local","#40845d"]];
  const categories = ["Salaries","Employee benefits","Purchased services","Supplies and materials","Instructional equipment","Other objects"];

  function diagram(sources, names, description, selected = null, interactive = true) {
    const total = sources.reduce((sum,s)=>sum+s.total,0);
    if (!(total>0)) return '<p class="chart-note">No positive expenditures reported.</p>';
    const active=sources.find(s=>s.id===selected);
    const scale=215/total,x1=119,x2=303,w=540;
    const layout=(items,value)=>{
      let y=16;
      return items.filter(item=>value(item)>0).map(item=>{
        const h=value(item)*scale,slot=Math.max(h,32),top=y+(slot-h)/2;
        y+=slot+9;
        return {item,h,top,mid:top+h/2,offset:top,end:y};
      });
    };
    const left=layout(sources,s=>s.total);
    const right=layout(names.map(name=>({name,total:sources.reduce((sum,s)=>sum+(s.parts[name]||0),0)})),d=>d.total);
    const end=Math.max(left.at(-1)?.end||0,right.at(-1)?.end||0);
    const node=(x,y,h,c)=>'<rect x="'+x+'" y="'+y+'" width="7" height="'+h+'" fill="'+c+'"/>';
    const label=(x,y,name,value,anchor)=>'<text x="'+x+'" y="'+(y-3)+'" text-anchor="'+anchor+'">'+esc(name)+'<tspan x="'+x+'" dy="14" font-weight="600">'+money(value)+'</tspan></text>';
    const group=(s,html)=>'<g'+(active&&s.id!==selected?' opacity=".15" style="filter:blur(1px)"':'')+'>'+html+'</g>';
    const click=s=>interactive?' data-funding-source="'+s.id+'" style="cursor:pointer"':'';
    let ribbons="",nodes="",labels="",hits="";
    left.forEach(l=>{
      const s=l.item;
      nodes+=group(s,node(x1,l.top,l.h,s.color));
      labels+=group(s,active&&s.id!==selected?'<text x="'+(x1-6)+'" y="'+(l.mid+4)+'" text-anchor="end">'+esc(s.name)+'</text>':label(x1-6,l.mid,s.name+" "+(100*s.total/total).toFixed(1)+"%",s.total,"end"));
      if(interactive)hits+='<g'+click(s)+' role="button" tabindex="0" aria-pressed="'+(s.id===selected)+'" aria-label="Focus '+esc(s.name)+' funding"><rect x="0" y="'+(l.mid-Math.max(l.h,32)/2)+'" width="'+(x1+7)+'" height="'+Math.max(l.h,32)+'" fill="transparent"/></g>';
      right.forEach(r=>{
        const v=s.parts[r.item.name]||0;
        if(v<=0)return;
        const h=v*scale,a=x1+7,b=x2,m=(a+b)/2,y=l.offset,z=r.offset;
        const tip=active&&s.id!==selected?'': '<title>'+esc(s.name+' → '+r.item.name+': '+money(v))+'</title>';
        ribbons+=group(s,'<path'+click(s)+' d="M'+a+' '+y+' C'+m+' '+y+','+m+' '+z+','+b+' '+z+' L'+b+' '+(z+h)+' C'+m+' '+(z+h)+','+m+' '+(y+h)+','+a+' '+(y+h)+'Z" fill="'+s.color+'" opacity="'+(active&&s.id===selected?".85":".55")+'">'+tip+'</path>');
        nodes+=group(s,node(x2,z,h,s.color));
        l.offset+=h;r.offset+=h;
      });
    });
    right.forEach(r=>{labels+=label(x2+13,r.mid,r.item.name,active?(active.parts[r.item.name]||0):r.item.total,"start")});
    return '<p class="chart-note" aria-live="polite">'+(active?esc(active.name)+' total':'Total shown')+': <strong>'+money(active?active.total:total)+'</strong></p><div class="sankey-scroll" style="overflow-x:auto"><svg viewBox="0 0 '+w+' '+end+'" style="display:block;width:100%;min-width:500px;height:auto" role="'+(interactive?'group':'img')+'" aria-label="'+esc(description)+'" font-size="12" fill="currentColor">'+ribbons+nodes+labels+hits+'</svg></div>';
  }

  function render(target, lea) {
    if (!target) return;
    const key=String(lea).padStart(3,"0");
    target.dataset.fundingLea=key;
    target.onclick=null; target.onkeydown=null;
    target.innerHTML='<p class="chart-note">Loading expenditure detail…</p>';
    data.then(([a7,programs])=>{
      if(target.dataset.fundingLea!==key)return;
      const district=a7.status==="fulfilled"?a7.value.districts[key]:null;
      if(!district){target.innerHTML='<p class="chart-note">FY2026 expenditure detail unavailable.</p>';return;}
      const sources=sourceSpecs.map(([id,name,color])=>({id,name,color,total:district.sources[id].total,parts:district.sources[id].expenseTypes}));
      const total=sources.reduce((sum,v)=>sum+v.total,0);
      const p=programs.status==="fulfilled"?programs.value:null,row=p?.rows[key];
      let selected=null,view="expenses";
      const control=(attr,id,label,color,active,disabled=false)=>'<button type="button" '+attr+'="'+id+'" aria-pressed="'+active+'" '+(disabled?'disabled ':'')+'style="cursor:pointer;padding:6px 9px;border:1px solid '+color+';border-radius:5px;background:'+(active?color:"transparent")+';color:'+(active?"white":color)+';font:inherit">'+esc(label)+'</button>';
      function draw(focusKey){
        let html='<div role="group" aria-label="Funding source" style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">'+
          [{id:"all",name:"All sources",color:"#52616d"},...sources].map(s=>control("data-funding-source",s.id,s.name,s.color,(selected||"all")===s.id)).join("")+'</div>';
        if(selected==="state"){
          html+='<div role="group" aria-label="State spending detail" style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">'+
            control("data-funding-view","expenses","FY2026 expense types","#377da3",view==="expenses")+
            control("data-funding-view","programs","FY2025 state programs","#377da3",view==="programs",!row)+'</div>';
        }
        if(selected==="state"&&view==="programs"&&row){
          const parts=Object.fromEntries(p.categories.map((n,i)=>[n,row[i]*1000]));
          html+='<h4 style="margin:8px 0">State spending by program · FY2025</h4>';
          html+=diagram([{id:"state",name:"State",color:"#377da3",total:row.reduce((sum,v)=>sum+v,0)*1000,parts}],p.categories,"FY2025 state spending by program","state",false);
          html+='<p class="chart-note">FY2025 SPSF by LEA by PRC workbook, grouped program categories, rounded to thousands of dollars. Different fiscal year and reporting scope from FY2026 current expenditures. Excludes PRCs 121–129, 132–138 and 140–142.</p>';
        }else{
          html+='<h4 style="margin:8px 0">Current expenditures by source and expense type · FY2026</h4>';
          html+=diagram(sources,categories,"FY2026 current expenditures by funding source and expense type",selected);
          html+='<p class="chart-note">Click a funding source or flow to isolate it. Select All sources to reset. NC DPI Table A7, FY2026: actual current expenditures, not grant awards or revenues. '+(!selected&&total!==district.publishedTotal?'Published all-source total: '+money(district.publishedTotal)+'; the small difference reflects published rounding. ':'')+'<a href="data/a7-expense-types-fy2026.json">Source data</a>.</p>';
        }
        target.innerHTML=html;
        if(focusKey)target.querySelector(focusKey)?.focus({preventScroll:true});
      }
      function select(id){
        selected=id==="all"||selected===id?null:id;
        view="expenses";
        draw('button[data-funding-source="'+(selected||"all")+'"]');
      }
      target.onclick=e=>{
        const src=e.target.closest("[data-funding-source]"),mode=e.target.closest("[data-funding-view]");
        if(src)select(src.dataset.fundingSource);
        else if(mode&&!mode.disabled){
          view=mode.dataset.fundingView;
          draw('button[data-funding-view="'+view+'"]');
        }
      };
      target.onkeydown=e=>{
        const source=e.target.closest('g[data-funding-source]');
        if(source&&(e.key==="Enter"||e.key===" ")){e.preventDefault();select(source.dataset.fundingSource);}
      };
      draw();
    });
  }
  window.EduFundingFlow={render,diagram};
})();
