"""Upload prepared assets to a draft GitHub prerelease; publish only with --publish."""
import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
REPO='Si1ence-Qiweian/English-coach'
VERSION=json.loads((ROOT/'package.json').read_text())['version']
TAG='v'+VERSION
STAGE=ROOT/'dist'/VERSION

def credential():
    token=os.environ.get('GITHUB_TOKEN')
    if token:return token
    result=subprocess.run(['git','credential','fill'],input='protocol=https\nhost=github.com\n\n',
                          text=True,capture_output=True,check=True,cwd=ROOT,
                          env={**os.environ,'GIT_TERMINAL_PROMPT':'0','GCM_INTERACTIVE':'never'},timeout=30)
    fields=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if not fields.get('password'):raise RuntimeError('GitHub authentication unavailable.')
    return fields['password']

def main(publish):
    token=credential()
    headers={'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json',
             'User-Agent':'English-coach-release','X-GitHub-Api-Version':'2022-11-28'}
    def api(method,path,value=None):
        body=None if value is None else json.dumps(value).encode()
        request=urllib.request.Request('https://api.github.com/repos/'+REPO+path,body,
                                       {**headers,'Content-Type':'application/json'},method=method)
        with urllib.request.urlopen(request,timeout=60) as response:
            return json.load(response) if response.status!=204 else None
    commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    tag=api('GET','/git/ref/tags/'+TAG)['object']
    if tag['type']=='tag':tag=api('GET','/git/tags/'+tag['sha'])['object']
    if tag['sha']!=commit:raise RuntimeError('Remote tag does not point to this commit.')
    releases=api('GET','/releases?per_page=100')
    release=next((r for r in releases if r['tag_name']==TAG),None)
    if release and not release['draft']:raise RuntimeError('This prerelease is already published; refusing to overwrite it.')
    files=[STAGE/f'English-Coach-{VERSION}-Windows-x64-Setup.exe',
           STAGE/f'English-Coach-{VERSION}-ThirdParty-Sources.zip',STAGE/'SOURCE-MANIFEST.json',STAGE/'SHA256SUMS.txt']
    for file in files:
        if not file.is_file():raise RuntimeError('Missing asset: '+file.name)
    body=(ROOT/'docs/releases'/f'{TAG}.md').read_text(encoding='utf-8')
    if release is None:
        release=api('POST','/releases',dict(tag_name=TAG,target_commitish=commit,
                    name='English-coach 第一版 '+TAG,body=body,draft=True,prerelease=True,make_latest='false'))
    (STAGE/'github-release-state.json').write_text(json.dumps({'id':release['id'],'tag':TAG,'commit':commit,'url':release['html_url']},indent=2),encoding='utf-8')
    for file in files:
        with file.open('rb') as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
        for attempt in range(3):
            existing=next((a for a in api('GET',f"/releases/{release['id']}/assets") if a['name']==file.name),None)
            if existing:
                if existing.get('state')=='uploaded' and existing.get('digest')=='sha256:'+sha:
                    print('Already verified:',file.name,flush=True);break
                api('DELETE',f"/releases/assets/{existing['id']}")
            connection=http.client.HTTPSConnection('uploads.github.com',timeout=180)
            try:
                path=f"/repos/{REPO}/releases/{release['id']}/assets?name="+urllib.parse.quote(file.name)
                connection.putrequest('POST',path)
                for key,value in headers.items():connection.putheader(key,value)
                connection.putheader('Content-Type','application/octet-stream')
                connection.putheader('Content-Length',str(file.stat().st_size));connection.endheaders()
                sent=0;next_report=32*1024*1024
                with file.open('rb') as stream:
                    while chunk:=stream.read(1024*1024):
                        connection.send(chunk);sent+=len(chunk)
                        if sent>=next_report:
                            print(file.name,round(sent/1024/1024),'MiB uploaded',flush=True);next_report+=32*1024*1024
                response=connection.getresponse();raw=response.read()
                if response.status!=201:raise RuntimeError('Asset upload HTTP '+str(response.status))
                asset=json.loads(raw)
                if asset['size']!=file.stat().st_size:raise RuntimeError('Asset size mismatch.')
                if asset.get('digest') and asset['digest']!='sha256:'+sha:raise RuntimeError('Asset digest mismatch.')
                print('Verified upload:',file.name,flush=True);break
            except Exception as error:
                print('Upload retry',attempt+1,type(error).__name__,flush=True)
                if attempt==2:raise
                time.sleep(2)
            finally:connection.close()
    if publish:
        release=api('PATCH',f"/releases/{release['id']}",dict(draft=False,prerelease=True,make_latest='false',body=body))
    check=api('GET',f"/releases/{release['id']}")
    print(json.dumps({'url':check['html_url'],'draft':check['draft'],'prerelease':check['prerelease'],
                      'assets':[{'name':a['name'],'size':a['size'],'digest':a.get('digest')} for a in check['assets']]},ensure_ascii=False),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--publish',action='store_true');main(parser.parse_args().publish)
