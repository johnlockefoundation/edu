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
  const sourceSpecs = [["state","State","#377da3"],["federal","Federal","#b39a72"],["local","Local","#749db7"]];
  const categories = ["Salaries","Employee benefits","Purchased services","Supplies and materials","Instructional equipment","Other objects"];

  function diagram(sources, names, description) {
    const total = sources.reduce((sum,s)=>sum+s.total,0);
    if (!(total>0)) return '<p class="chart-note">No positive expenditures reported.</p>';
    const scale = 215/total, x1=119, x2=303, w=540;
    // Reserve space for each two-line label independently of ribbon thickness.
    const layout = (items,value) => {
      let y=16;
      return items.filter(item=>value(item)>0).map(item=>{
        const h=value(item)*scale, slot=Math.max(h,32), top=y+(slot-h)/2;
        y+=slot+9;
        return {item,h,top,mid:top+h/2,offset:top,end:y};
      });
    };
    const left=layout(sources,s=>s.total);
    const right=layout(names.map(name=>({name,total:sources.reduce((sum,s)=>sum+(s.parts[name]||0),0)})),d=>d.total);
    const end=Math.max(left.at(-1)?.end||0,right.at(-1)?.end||0);
    function node(x,y,h,c){return '<rect x="'+x+'" y="'+y+'" width="7" height="'+h+'" fill="'+c+'"/>'}
    function label(x,y,name,value,anchor){
      return '<text x="'+x+'" y="'+(y-3)+'" text-anchor="'+anchor+'">'+esc(name)+'<tspan x="'+x+'" dy="14" font-weight="600">'+money(value)+'</tspan></text>';
    }
    let ribbons="",nodes="",labels="";
    left.forEach(l=>{
      const s=l.item;
      nodes+=node(x1,l.top,l.h,s.color);
      labels+=label(x1-6,l.mid,s.name+" "+(100*s.total/total).toFixed(1)+"%",s.total,"end");
      right.forEach(r=>{
        const v=s.parts[r.item.name]||0;
        if(v<=0)return;
        const h=v*scale,a=x1+7,b=x2,m=(a+b)/2,y=l.offset,z=r.offset;
        ribbons+='<path d="M'+a+' '+y+' C'+m+' '+y+','+m+' '+z+','+b+' '+z+' L'+b+' '+(z+h)+' C'+m+' '+(z+h)+','+m+' '+(y+h)+','+a+' '+(y+h)+'Z" fill="'+s.color+'" opacity=".55"><title>'+esc(s.name+' → '+r.item.name+': '+money(v))+'</title></path>';
        nodes+=node(x2,z,h,s.color);
        l.offset+=h;r.offset+=h;
      });
    });
    right.forEach(r=>{labels+=label(x2+13,r.mid,r.item.name,r.item.total,"start")});
    return '<p class="chart-note">Total shown: <strong>'+money(total)+'</strong></p><div class="sankey-scroll" style="overflow-x:auto"><svg viewBox="0 0 '+w+' '+end+'" style="display:block;width:100%;min-width:500px;height:auto" role="img" aria-label="'+esc(description)+'" font-size="12" fill="currentColor">'+ribbons+nodes+labels+'</svg></div>';
  }

  function render(target, lea) {
    if (!target) return;
    const key=String(lea).padStart(3,"0");
    target.dataset.fundingLea=key;
    target.innerHTML='<p class="chart-note">Loading expenditure detail…</p>';
    data.then(([a7,programs])=>{
      if(target.dataset.fundingLea!==key)return;
      const district=a7.status==="fulfilled"?a7.value.districts[key]:null;
      let html='<h4 style="margin:8px 0">Current expenditures by source and expense type · FY2026</h4>';
      if(district){
        const sources=sourceSpecs.map(([id,name,color])=>({name,color,total:district.sources[id].total,parts:district.sources[id].expenseTypes}));
        html+=diagram(sources,categories,"FY2026 current expenditures by funding source and expense type");
        const total=sources.reduce((s,v)=>s+v.total,0);
        html+='<p class="chart-note">NC DPI Table A7, FY2026. Actual current expenditures, not grant awards or revenues. '+(total!==district.publishedTotal?'Published all-source total: '+money(district.publishedTotal)+'; the small difference reflects published rounding. ':'')+'<a href="data/a7-expense-types-fy2026.json">Source data</a>.</p>';
      }else{
        html+='<p class="chart-note">FY2026 expenditure detail unavailable.</p>';
      }
      const p=programs.status==="fulfilled"?programs.value:null, row=p?.rows[key];
      html+='<h4 style="margin:16px 0 6px">State spending by program · FY2025</h4>';
      if(row){
        const parts=Object.fromEntries(p.categories.map((n,i)=>[n,row[i]*1000]));
        html+=diagram([{name:"State",color:"#377da3",total:row.reduce((sum,v)=>sum+v,0)*1000,parts}],p.categories,"FY2025 state spending by program");
        html+='<p class="chart-note">FY2025 SPSF by LEA by PRC workbook, grouped program categories, rounded to thousands of dollars. Different fiscal year and reporting scope; not part of the FY2026 flows above. Excludes PRCs 121–129, 132–138 and 140–142.</p>';
      }else{
        html+='<p class="chart-note">FY2025 state program detail unavailable.</p>';
      }
      target.innerHTML=html;
    });
  }
  window.EduFundingFlow={render,diagram};
})();
