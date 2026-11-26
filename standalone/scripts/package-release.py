"""Build source-only release artifacts and verify the direct patch against pinned upstream.

Requires an untouched local pinned checkout under .integration/pinned. No network,
source mutation outside xp-evolution, dependency directories, credentials or model weights.
"""
from pathlib import Path
import hashlib, json, shutil, subprocess, zipfile, uuid

ROOT=Path(__file__).resolve().parents[2]
BASE='697ed282745b34f02ff02f82dd585f08b35a59a9'
EXCLUDED={'.git','.integration','.runtime','.agents','.codex','.aws','.azure','.ssh','node_modules','dist','data','release','__pycache__','.venv'}
def run(*args):
 return subprocess.run(args,cwd=ROOT,check=True,capture_output=True).stdout
def eligible(p):
 parts=p.relative_to(ROOT).parts
 return not any(s in EXCLUDED for s in parts) and not p.name.startswith('.env') and p.suffix.lower() not in {'.gguf','.sqlite','.db','.model-key','.exe','.dll'}

files=[p for p in sorted(ROOT.rglob('*')) if p.is_file() and eligible(p)]
output=ROOT/'release';output.mkdir(exist_ok=True)
suffix=uuid.uuid4().hex[:8]
staging=ROOT/'.integration'/('release-source-'+suffix)
run('git','clone','--no-hardlinks','--no-checkout',str(ROOT/'.integration/pinned'),str(staging))
run('git','-C',str(staging),'config','core.autocrlf','false')
run('git','-C',str(staging),'checkout','--detach',BASE)
tracked=run('git','-C',str(staging),'ls-files','-z').decode().split('\0')
final={p.relative_to(ROOT).as_posix():p for p in files}
for name in tracked:
 if name and name not in final:(staging/name).unlink()
manifest=[]
for name,p in final.items():
 target=staging/name;target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,target)
 data=p.read_bytes();manifest.append({'path':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
run('git','-C',str(staging),'add','-N','-f','.')
patch=run('git','-C',str(staging),'diff','--binary','--no-ext-diff','HEAD')
(output/'xp-libs-langvision-main-direct.patch').write_bytes(patch)
archive=output/'xp-libs-langvision-main-modified.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=8) as z:
 for name,p in final.items():z.write(p,'xp-evolution/'+name)
with zipfile.ZipFile(archive) as z:
 assert len(z.namelist())==len(files)
 assert z.testzip() is None
# Validate applicability against an exact base snapshot, without resetting any checkout.
check=ROOT/'.integration'/('release-patch-check-'+suffix)
run('git','clone','--no-hardlinks','--no-checkout',str(ROOT/'.integration/pinned'),str(check))
run('git','-C',str(check),'config','core.autocrlf','false')
run('git','-C',str(check),'checkout','--detach',BASE)
run('git','-C',str(check),'apply','--check',str(output/'xp-libs-langvision-main-direct.patch'))
run('git','-C',str(check),'apply','--binary',str(output/'xp-libs-langvision-main-direct.patch'))
for record in manifest:
 assert hashlib.sha256((check/record['path']).read_bytes()).hexdigest()==record['sha256'],record['path']
report={'baseCommit':BASE,'sourceFiles':len(files),'patchAppliesToPinnedBase':True,'appliedFilesMatchArchive':True,
 'patchSha256':hashlib.sha256(patch).hexdigest(),'archiveSha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'files':manifest}
(output/'release-manifest.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
print(json.dumps({k:v for k,v in report.items() if k!='files'},indent=2))
