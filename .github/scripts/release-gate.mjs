#!/usr/bin/env node
// Release helper for an explicitly dispatched human-approved tag. No secrets are read or printed.
import {createHash} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import {readFileSync,statSync} from 'node:fs'
import {basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

const cwd=process.cwd()
const pkg=JSON.parse(readFileSync('package.json','utf8'))
const isMain=process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href
const sha256=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const sha512integrity=p=>'sha512-'+createHash('sha512').update(readFileSync(p)).digest('base64')
const run=(cmd,args,options={})=>execFileSync(cmd,args,{encoding:'utf8',...options})
export function npmVersionUrl(name,version,registry='https://registry.npmjs.org'){
  return registry.replace(/\/+$/,'')+'/'+encodeURIComponent(name)+'/'+encodeURIComponent(version)
}
async function registryVersion(tgz,{retry=false}={}){
  const version=JSON.parse(readFileSync('package.json','utf8')).version
  const name=JSON.parse(readFileSync('package.json','utf8')).name
  const url=npmVersionUrl(name,version)
  const attempts=retry?12:1
  for(let i=0;i<attempts;i++){
    const res=await fetch(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(15000)})
    if(res.ok){const data=await res.json(); const got=data.dist?.integrity; if(got===sha512integrity(tgz)) return {url,data}}
    else if(res.status===404 && !retry) return null
    if(i<attempts-1) await delay(5000)
  }
  throw Error('npm does not serve the same integrity for '+name+'@'+version+' (or registry is unavailable)')
}
async function npmPublish(tgz){
  const current=await registryVersion(tgz)
  if(current){console.log('npm version already exists with identical integrity; skipping publish.');return}
  // npm detects GitHub OIDC automatically. Do not supply a long-lived token.
  const child=spawnSync('npm',['publish',tgz,'--ignore-scripts','--access','public','--registry=https://registry.npmjs.org/','--provenance'],{stdio:'inherit'})
  if(child.error) throw child.error
  if(child.status!==0) throw Error('npm publish failed; inspect registry before retrying: '+basename(tgz))
  const result=await registryVersion(tgz,{retry:true})
  if(!result) throw Error('npm version is absent after publish')
  console.log('npm verified: '+result.data.dist.tarball+' '+result.data.dist.integrity)
}
function gh(args,{allowFail=false}={}){
  const res=spawnSync('gh',args,{encoding:'utf8'})
  if(res.error) throw res.error
  if(res.status!==0 && !allowFail) throw Error('gh '+args[0]+' failed: '+res.stderr.trim().slice(0,600))
  return {ok:res.status===0,out:res.stdout,err:res.stderr}
}
function viewRelease(tag){
  const res=gh(['release','view',tag,'--json','isDraft,assets,url,isPrerelease,targetCommitish'],{allowFail:true})
  if(!res.ok) return null
  return JSON.parse(res.out)
}
function assetMatches(assets,tgz){
  const name=basename(tgz), expected=sha256(tgz)
  const hits=(assets||[]).filter(x=>x.name===name)
  if(hits.length>1) throw Error('duplicate asset names on existing release')
  if(hits.length===0) return 'missing'
  const a=hits[0]; if(a.state && a.state!=='uploaded') return 'missing'
  if(a.digest){if(a.digest!=='sha256:'+expected) throw Error('existing release asset hash differs from staged tarball')}
  return 'match'
}
function githubRelease(tgz,tag){
  let release=viewRelease(tag)
  if(!release){
    console.log('Creating draft GitHub Release for approved tag '+tag)
    gh(['release','create',tag,tgz,'--draft','--verify-tag','--target',process.env.GITHUB_SHA,'--title',tag,'--generate-notes'])
    release=viewRelease(tag)
    if(!release?.isDraft) throw Error('new GitHub Release was not created as a draft')
  }
  let state=assetMatches(release.assets,tgz)
  if(state==='missing'){
    if(!release.isDraft) throw Error('published release lacks the expected asset; refusing to mutate it')
    gh(['release','upload',tag,tgz])
    release=viewRelease(tag); state=assetMatches(release.assets,tgz)
  }
  if(state!=='match') throw Error('release asset did not match')
  if(release.isDraft){gh(['release','edit',tag,'--draft=false','--prerelease=false']);release=viewRelease(tag)}
  if(release.isDraft || release.isPrerelease) throw Error('release is not a stable published release')
  console.log('GitHub Release verified: '+release.url+' sha256='+sha256(tgz))
}
async function readback(tgz){
  const name=pkg.name,version=pkg.version,tag='v'+version,expected=sha256(tgz)
  const reg=await registryVersion(tgz,{retry:true})
  if(!reg) throw Error('npm version is absent')
  const tar=await fetch(reg.data.dist.tarball,{signal:AbortSignal.timeout(30000)})
  if(!tar.ok || tar.headers.get('content-type')?.includes('text/html')) throw Error('npm tarball download failed: '+tar.status)
  const npmBytes=Buffer.from(await tar.arrayBuffer()), actual=createHash('sha256').update(npmBytes).digest('hex')
  if(actual!==expected) throw Error('npm downloaded bytes do not match local tarball')
  const token=process.env.GH_TOKEN||process.env.GITHUB_TOKEN
  const h={"User-Agent":"dsh-release-readback",accept:"application/vnd.github+json",...(token?{authorization:"Bearer "+token}:{})}
  const r=await fetch('https://api.github.com/repos/'+process.env.GITHUB_REPOSITORY+'/releases/tags/'+tag,{headers:h,signal:AbortSignal.timeout(20000)})
  if(!r.ok) throw Error('GitHub release readback failed: '+r.status)
  const release=await r.json(),assets=release.assets.filter(x=>x.name===basename(tgz))
  if(release.draft||assets.length!==1) throw Error('GitHub release is draft or asset absent')
  const asset=assets[0], ares=await fetch(asset.browser_download_url,{headers:h,redirect:'follow',signal:AbortSignal.timeout(30000)})
  if(!ares.ok) throw Error('GitHub asset download failed: '+ares.status)
  const ghBytes=Buffer.from(await ares.arrayBuffer()),ghHash=createHash('sha256').update(ghBytes).digest('hex')
  if(ghHash!==expected) throw Error('GitHub downloaded bytes do not match local tarball')
  if(asset.digest && asset.digest!=='sha256:'+expected) throw Error('GitHub API digest mismatch')
  console.log(JSON.stringify({name,version,sha256:expected,identical:true,npm:reg.data.dist.tarball,github:asset.browser_download_url,githubRelease:release.html_url,checkedAt:new Date().toISOString()},null,2))
}
async function main(){
  const [cmd,tgz,tag]=process.argv.slice(2)
  if(!tgz) throw Error('usage: release-gate.mjs npm-publish|github-release|readback <tgz> [tag]')
  if(!statSync(tgz).isFile()) throw Error('missing tarball')
  if(cmd==='npm-publish') await npmPublish(tgz)
  else if(cmd==='github-release'){if(!tag||tag!=='v'+pkg.version) throw Error('tag mismatch'); githubRelease(tgz,tag)}
  else if(cmd==='readback') await readback(tgz)
  else throw Error('unknown command')
}
if(isMain) main().catch(e=>{console.error(e.message||e);process.exitCode=1})
