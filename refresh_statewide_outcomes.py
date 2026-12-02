#!/usr/bin/env python3
"""Build statewide 2025-26 district outcome bundle from NC DPI's official ZIP."""
import io, json, pathlib, urllib.request, zipfile
import pandas as pd

ROOT=pathlib.Path(__file__).resolve().parent
URL="https://accrpt.tops.ncsu.edu/docs/disag_datasets/Disag_2025-26.zip"
panel=json.loads((ROOT/"docs/data/panel.json").read_text())
leas={d["lea"] for d in panel["districts"]}
old=json.loads((ROOT/"docs/data/outcomes.json").read_text())
fields=old["fields"]; subgroups=old["subgroups"]
with urllib.request.urlopen(URL,timeout=180) as response:
    blob=response.read()
with zipfile.ZipFile(io.BytesIO(blob)) as z:
    names=[n for n in z.namelist() if n.endswith("Disag_2025-26_Data.txt")]
    if len(names)!=1: raise RuntimeError("Expected exactly one NC DPI data file: "+str(names))
    with z.open(names[0]) as f:
        chunks=[]
        for chunk in pd.read_csv(f,sep="\t",dtype=str,keep_default_na=False,chunksize=100000):
            code=chunk["school_code"]
            subset=chunk.loc[code.str.endswith("LEA") & code.str[:3].isin(leas) & chunk["subject"].eq("ALL") & chunk["grade"].eq("ALL") & chunk["type"].eq("ALL") & chunk["subgroup"].isin(subgroups)]
            if len(subset): chunks.append(subset)
if not chunks: raise RuntimeError("No matching PSU records")
data=pd.concat(chunks,ignore_index=True)
if data.duplicated(["school_code","subgroup"]).any(): raise RuntimeError("Duplicate district/subgroup records")
rows=[]
for r in data.to_dict("records"):
    vals=[]
    for k in fields:
        raw=r.get(k,"")
        try: value=float(raw) if raw not in ("","-") and not raw.startswith(("<",">")) else None
        except ValueError: value=None
        vals.append(value)
    rows.append([r["school_code"][:3],r["subgroup"],*vals])
rows.sort(key=lambda r:(r[0],subgroups.index(r[1])))
all_leas={r[0] for r in rows if r[1]=="ALL" and r[-1] is not None}
missing=sorted(leas-all_leas)
if missing: raise RuntimeError("Missing all-student proficiency for districts: "+",".join(missing))
output={"school_year":"2025-26","fields":fields,"subgroups":subgroups,"rows":rows}
(ROOT/"docs/data/outcomes.json").write_text(json.dumps(output,separators=(",",":")))
print(f"Validated {len(all_leas)} districts and {len(rows)} subgroup rows")
