"""Extract local official snapshots. Requires Poppler and Tesseract; never marks human review."""
import hashlib, json, re, subprocess, tempfile, html
from pathlib import Path
root = Path(__file__).resolve().parent.parent
base = root / 'data/policies'
sources = [
 ('m4','DGCA CAR Section 3 Series M Part IV','https://www.dgca.gov.in/digigov-portal/Upload?attachId=we1PSlOuQhYdHcwKKrm7ew%3D%3D&flag=iframeAttachView','Rev. 4 · 25 Jan 2023','2023-02-15','DOCUMENT'),
 ('m2','DGCA CAR Section 3 Series M Part II','https://www.dgca.gov.in/digigov-portal/Upload?attachId=gt0eDcR4GBzhttbf9z2l4g%3D%3D&baseLocale=en_US&flag=iframeAttachView','Rev. 3 · 24 Feb 2026','2026-03-26','DOCUMENT'),
 ('airsewa','MoCA AirSewa guidance','https://www.civilaviation.gov.in/airsewa','Web snapshot · 18 Nov 2026','2026-11-18','SNAPSHOT_ONLY'),
]
out=[]
for key,title,url,revision,effective,basis in sources:
 path=base/(key+('.html' if key=='airsewa' else '.pdf'))
 sha=hashlib.sha256(path.read_bytes()).hexdigest()
 if key=='airsewa':
  raw=path.read_text(); match=re.search(r'<div><p[^>]*>.*?AirSewa.*?</div>',raw,re.S)
  if not match: raise ValueError('AirSewa content section missing')
  text=re.sub(r'<[^>]+>',' ',match.group()); pages=[html.unescape(text)]; method='HTML_TEXT'
 elif key=='m4':
  pages=subprocess.check_output(['pdftotext','-layout',str(path),'-']).decode().split('\f'); method='PDF_TEXT'
 else:
  with tempfile.TemporaryDirectory() as d:
   subprocess.run(['pdftoppm','-r','130','-png',str(path),d+'/page'],check=True,stderr=subprocess.DEVNULL)
   pages=[subprocess.check_output(['tesseract',str(p),'stdout'],stderr=subprocess.DEVNULL).decode() for p in sorted(Path(d).glob('*.png'))]
  method='OCR_UNREVIEWED'
 chunks=[]; clause='Introduction'
 for page,text in enumerate(pages,1):
  # OCR label corrections visually checked against the pinned PDF by the coding agent.
  # This is not human source review or legal approval.
  if key=='m2':
   text=text.replace('\n) The airline shall provide', '\ne) The airline shall provide').replace('\n!) Airline shall', '\nl) Airline shall').replace('\nJ) The airlines', '\nj) The airlines')
  blocks=[]; lines=[]
  for line in text.splitlines():
   m=re.match(r'^\s*(\d+\.\d+(?:\.\d+)*|[a-m]\))\s+',line)
   if m:
    if lines: blocks.append((clause,'\n'.join(lines)))
    clause=m.group(1) if key!='m2' or not m.group(1).endswith(')') else '3('+m.group(1)
    lines=[]
   lines.append(line)
  if lines: blocks.append((clause,'\n'.join(lines)))
  for label,block in blocks:
   words=block.split()
   for start in range(0,len(words),270):
    body=' '.join(words[start:start+320])
    if len(body)<30: continue
    chunks.append({'id':f'{key}-{sha[:16]}-p{page}-c{len(chunks)+1}','clause':label,'page':page,'body':body,'method':method})
    if start+320>=len(words): break
 out.append({'id':f'{key}-{sha[:16]}','title':title,'url':url,'revision':revision,'effectiveDate':effective,'dateBasis':basis,'snapshotDate':'2026-11-18','sha256':sha,'file':path.name,'humanReviewed':False,'latestAmendmentVerified':False,'chunks':chunks})
(base/'corpus.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps([{'id':x['id'],'chunks':len(x['chunks']),'humanReviewed':False} for x in out]))
