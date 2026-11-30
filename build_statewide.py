import csv, json, zipfile, re
from pathlib import Path
from collections import Counter
import pandas as pd

root=Path("docs/data")
full=pd.read_csv("data/ncdpi_district_year_full.csv",dtype={"lea_code":str})
df=full[full.is_traditional_district.astype(str).str.lower().isin(["true","1"])].copy()
df["lea_code"]=df.lea_code.str.zfill(3)
df=df[df.Year.between(2005,2025)]
assert df.lea_code.nunique()==115 and len(df)==2415
assert not df.duplicated(["lea_code","Year"]).any()
mapping={"ADM":"adm","total_expenditures":"total_expenditures","pp_total":"total_per_pupil","pp_local":"local_per_pupil","pp_state":"state_per_pupil","pp_federal":"federal_per_pupil","total_personnel":"grand_total_personnel","teachers":"total_teachers","administrators":"total_admin","professionals":"total_professionals","other_personnel":"others"}
assert not df[list(mapping)].isna().any().any()
names=df.sort_values("Year").drop_duplicates("lea_code",keep="last").set_index("lea_code").district_name.to_dict()
fields=list(mapping.values())
rows=[[r["lea_code"],int(r["Year"])]+[int(float(r[k])+0.5) for k in mapping] for _,r in df.iterrows()]
districts=[{"lea":k,"name":v,"group":"Statewide"} for k,v in sorted(names.items())]
panel={"fields":fields,"districts":districts,"rows":rows}
old=json.loads((root/"outcomes.json").read_text())
out=[]
with zipfile.ZipFile("Disag_2025-26.zip") as z:
    files=[n for n in z.namelist() if n.endswith("Data.txt") and not n.startswith("__MACOSX")]
    assert len(files)==1,files
    import io
    codes={k+"LEA" for k in names}
    with z.open(files[0]) as f:
        for r in csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig"),delimiter="\t"):
            code=r["school_code"]
            if code not in codes or any(r[k]!="ALL" for k in ["subject","grade","type"]) or r["subgroup"] not in old["subgroups"]: continue
            def num(v):
                try: return float(v)
                except (ValueError,TypeError): return None
            out.append([code[:3],r["subgroup"]]+[num(r[k]) for k in old["fields"]])
assert len({(r[0],r[1]) for r in out})==len(out)
coverage={g:sum(r[1]==g and r[-1] is not None for r in out) for g in ["ALL","EDS","NOT_EDS"]}
assert coverage["ALL"]==115,coverage
print("Subgroup coverage:",coverage)
old["rows"]=out
# Reuse the existing Census boundary layer, preserving the verified original matches.
geo=json.loads((root/"context.geojson").read_text())
existing=json.loads((root/"districts.geojson").read_text())
def norm(s):
    return " ".join(w for w in re.findall("[a-z]+",s.lower()) if w not in {"county","city","public","school","schools","district","of","the","cs","system","board","education","graded"})
aliases={"winston salem forsyth":"forsyth","nash":"nash rocky mount","elizabeth city pasquotank":"pasquotank","mount airy":"mount airy","roanoke rapids graded":"roanoke rapids","weldon":"weldon","chapel hill carrboro":"chapel hill carrboro","edenton chowan":"edenton chowan"}
features=[]
errors=[]
used=set()
for k,name in names.items():
    key=aliases.get(norm(name),norm(name))
    candidates=[f for f in geo["features"] if norm(f["properties"]["name"])==key]
    if len(candidates)!=1:
        errors.append(f"Unresolved boundary {k}: {name} ({key})")
        continue
    f=candidates[0]
    assert f["properties"]["name"] not in used
    used.add(f["properties"]["name"])
    features.append({"type":"Feature","geometry":f["geometry"],"properties":{"lea":k,"name":name,"group":"Statewide"}})
assert not errors, "\n".join(errors)
assert len(features)==115
for filename,obj in [("panel.json",panel),("outcomes.json",old),("districts.geojson",{"type":"FeatureCollection","features":features})]:
    (root/filename).write_text(json.dumps(obj,separators=(",",":"),allow_nan=False))
pd.DataFrame([[k,names[k],y,*v] for k,y,*v in rows],columns=["lea_code","district_name","fiscal_year"]+fields).to_csv(root/"statewide_finance.csv",index=False)
pd.DataFrame(out,columns=["lea_code","subgroup"]+old["fields"]).to_csv(root/"statewide_outcomes.csv",index=False)
print("Validated 115 districts, 2415 finance rows and 115 boundaries")
