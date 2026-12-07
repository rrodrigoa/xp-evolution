"""Build source-only release artifacts and verify the direct patch against pinned upstream.

Uses the local repository and a detached copy of the agreed base. No network,
source mutation outside xp-evolution, dependency directories, credentials or model weights.
"""
from pathlib import Path
import hashlib, json, shutil, subprocess, zipfile, uuid, os, argparse, re

ROOT=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser()
parser.add_argument('--base',default='9a995d3111e60bfd55a328b6c911412938d98212')
BASE=parser.parse_args().base
if not re.fullmatch('[a-f0-9]{40}',BASE):raise ValueError('Use an exact agreed base SHA.')
EXCLUDED={'.git','.integration','.runtime','.agents','.codex','.aws','.azure','.ssh','node_modules','dist','data','release','__pycache__','.venv'}
def run(*args):
 return subprocess.run(args,cwd=ROOT,check=True,capture_output=True).stdout
def eligible(p):
 parts=p.relative_to(ROOT).parts
 return not any(s in EXCLUDED for s in parts) and not p.name.startswith('.env') and p.suffix.lower() not in {'.gguf','.sqlite','.db','.model-key','.exe','.dll'}

files=[]
for current,directories,names in os.walk(ROOT,followlinks=False):
 directories[:]=sorted(name for name in directories if name not in EXCLUDED and not (Path(current)/name).is_symlink())
 for name in sorted(names):
  candidate=Path(current)/name
  if eligible(candidate):
   if candidate.is_symlink():raise ValueError('Review source symlink before packaging: '+str(candidate))
   files.append(candidate)
files.sort()
output=ROOT/'release';output.mkdir(exist_ok=True)
suffix=uuid.uuid4().hex[:8]
hooks=ROOT/'.integration'/('release-empty-hooks-'+suffix);hooks.mkdir()
staging=ROOT/'.integration'/('release-source-'+suffix)
run('git','-c','core.hooksPath='+str(hooks),'clone','--no-hardlinks','--no-checkout',str(ROOT),str(staging))
run('git','-C',str(staging),'config','core.autocrlf','false')
run('git','-C',str(staging),'config','core.hooksPath',str(hooks))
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
run('git','-c','core.hooksPath='+str(hooks),'clone','--no-hardlinks','--no-checkout',str(ROOT),str(check))
run('git','-C',str(check),'config','core.autocrlf','false')
run('git','-C',str(check),'config','core.hooksPath',str(hooks))
run('git','-C',str(check),'checkout','--detach',BASE)
run('git','-C',str(check),'apply','--check',str(output/'xp-libs-langvision-main-direct.patch'))
run('git','-C',str(check),'apply','--binary',str(output/'xp-libs-langvision-main-direct.patch'))
for record in manifest:
 assert hashlib.sha256((check/record['path']).read_bytes()).hexdigest()==record['sha256'],record['path']
actual=set()
for current,directories,names in os.walk(check,followlinks=False):
 directories[:]=[name for name in directories if name!='.git']
 actual.update((Path(current)/name).relative_to(check).as_posix() for name in names)
assert actual==set(final),'Applied checkout inventory differs from the archive.'
report={'baseCommit':BASE,'verificationScope':'source packaging and patch applicability only; see RELEASE_VERIFICATION.md for acceptance','sourceFiles':len(files),'patchAppliesToPinnedBase':True,'appliedFilesMatchArchive':True,
 'patchSha256':hashlib.sha256(patch).hexdigest(),'archiveSha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'files':manifest}
(output/'release-manifest.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
print(json.dumps({k:v for k,v in report.items() if k!='files'},indent=2))
