import React,{useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {open} from '@tauri-apps/plugin-dialog';
import {openUrl} from '@tauri-apps/plugin-opener';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { getVersion } from '@tauri-apps/api/app';
import './style.css';

type Source={name:string;type:string;url:string;enabled:boolean;[key:string]:unknown};
type Config={app:Record<string,number>;profile:{preferred_locations:string[];acceptable_locations:string[];roles:string[];strengths:string[];excluded_phrases:string[];qualifications:Record<string,string>};sources:Source[]};
type Job={fingerprint:string;title:string;company:string;location:string;score:number;status:string;deadline_display:string;deadline_sort:string;applied_display:string;expired:boolean;source:string;url:string;description:string;links_json:string;reasons_json:string;warnings_json:string};
type Run={id:number;started_at:string;finished_at:string;found_count:number;new_count:number;errors_json:string};
type Data={config:Config;jobs:Job[];applied:Job[];runs:Run[];categories:string[][];choices:Record<string,string[]>;data_dir:string;reports:string[]};
type Scan={found_count:number;stored_count:number;new_count:number;errors:string[];blocked:string[];report_path:string};
const statusNames:Record<string,string>={new:'Uusi',seen:'Katsottu',republished:'Uudelleen julkaistu',applied:'Haettu',ignored:'Poistettu'};
const request=<T,>(action:string,payload:unknown={})=>invoke<T>('request',{action,payload});
const decode=<T,>(s:string):T[]=>{try{const v=JSON.parse(s||'[]');return Array.isArray(v)?v:[]}catch{return []}};
const icons:Record<string,string>={jobs:'▤',applied:'✓',runs:'◷',profile:'♙',search:'⌕',sources:'◎',qualifications:'▣',maintenance:'⚙',updates:'↻'};
const nav=[['jobs','Työpaikat'],['applied','Haetut'],['runs','Hakuhistoria'],['profile','Profiili'],['search','Hakuasetukset'],['sources','Lähteet'],['qualifications','Pätevyydet'],['maintenance','Ylläpito'],['updates','Päivitykset']];
function ListEditor({label,values,choices,change}:{label:string;values:string[];choices:string[];change:(v:string[])=>void}){
 const [value,setValue]=useState('');
 const add=()=>{const v=value.trim();if(v&&!values.some(x=>x.toLocaleLowerCase()===v.toLocaleLowerCase()))change([...values,v]);setValue('')};
 const id=React.useId();
 return <section className="panel editor"><h3>{label}</h3><div className="chips">{values.map(v=><button key={v} title={'Poista '+v} className="chip" onClick={()=>change(values.filter(x=>x!==v))}>{v} <span>×</span></button>)}</div><div className="inline"><input aria-label={label} list={id} placeholder="Hae tai lisää oma arvo" value={value} onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><datalist id={id}>{choices.map(x=><option key={x} value={x}/>)}</datalist><button onClick={add} disabled={!value.trim()}>Lisää</button></div></section>
}
function App(){
 const [data,setData]=useState<Data|null>(null),[draft,setDraft]=useState<Config|null>(null),[page,setPage]=useState('jobs'),[busy,setBusy]=useState(false),[message,setMessage]=useState('Ladataan tietoja…'),[error,setError]=useState(''),[scan,setScan]=useState<Scan|null>(null),[ignored,setIgnored]=useState(false),[query,setQuery]=useState(''),[selected,setSelected]=useState(''),[sort,setSort]=useState('default'),[category,setCategory]=useState('Kaikki'),[sourceQuery,setSourceQuery]=useState(''),[time,setTime]=useState('09:00'),[theme,setTheme]=useState(localStorage.getItem('theme')||'system');
 const [version,setVersion]=useState('2.0.1');
 const [updaterEnabled,setUpdaterEnabled]=useState<boolean|null>(null);
 const [autoUpdate,setAutoUpdate]=useState(localStorage.getItem('auto-update-check')!=='false');
 const [update,setUpdate]=useState<Update|null>(null);
 const [updateStatus,setUpdateStatus]=useState('Päivityksiä ei ole vielä tarkistettu.');
 const [checking,setChecking]=useState(false);
 const [installing,setInstalling]=useState(false);
 const [downloadPercent,setDownloadPercent]=useState<number|null>(null);
 const updateRef=React.useRef<Update|null>(null);
 const checkingRef=React.useRef(false);
 const installingRef=React.useRef(false);
 async function checkUpdates(){
   if(checkingRef.current||installingRef.current)return;
   checkingRef.current=true;setChecking(true);setUpdateStatus('Tarkistetaan päivityksiä…');
   try{
     if(updateRef.current){await updateRef.current.close().catch(()=>{});updateRef.current=null;setUpdate(null)}
     const next=await check({timeout:20000});
     updateRef.current=next;setUpdate(next);
     setUpdateStatus(next?'Uusi versio '+next.version+' on saatavilla.':'Käytössäsi on uusin versio.');
   }catch(e){setUpdateStatus('Päivitysten tarkistus epäonnistui: '+String(e))}
   finally{checkingRef.current=false;setChecking(false)}
 }
 async function installUpdate(){
   if(!update||busy||dirty||installingRef.current||checkingRef.current)return;
   if(!window.confirm('Asennetaanko versio '+update.version+'? Sovellus sulkeutuu ja käynnistyy asennuksen jälkeen uudelleen.'))return;
   installingRef.current=true;setInstalling(true);setBusy(true);setDownloadPercent(null);
   let reserved=false,received=0,total=0;
   try{
     await invoke('reserve_update');reserved=true;
     setUpdateStatus('Ladataan allekirjoitettua päivitystä…');
     await update.downloadAndInstall(event=>{
       if(event.event==='Started'){total=event.data.contentLength||0;received=0;}
       if(event.event==='Progress'){received+=event.data.chunkLength;if(total>0)setDownloadPercent(Math.min(100,Math.round(received/total*100)));}
       if(event.event==='Finished'){setDownloadPercent(100);setUpdateStatus('Lataus valmis. Tarkistetaan allekirjoitus ja käynnistetään asennus…');}
     },{timeout:300000,restartAfterInstall:true});
     setUpdateStatus('Asennusohjelma käynnistettiin.');
   }catch(e){setUpdateStatus('Päivitys epäonnistui: '+String(e));}
   finally{if(reserved)await invoke('release_update').catch(()=>{});installingRef.current=false;setInstalling(false);setBusy(false);}
 }
 useEffect(()=>{
   void getVersion().then(setVersion).catch(()=>{});
   void invoke<boolean>('updates_enabled').then(enabled=>{
     setUpdaterEnabled(enabled);
     if(enabled&&localStorage.getItem('auto-update-check')!=='false')void checkUpdates();
   }).catch(()=>setUpdaterEnabled(false));
 },[]);
 const settings=['profile' ,'search','sources','qualifications'].includes(page);
 const dirty=!!data&&!!draft&&JSON.stringify(data.config)!==JSON.stringify(draft);
 const sync=(value:Data,reset=false)=>{setData(value);if(reset||!dirty)setDraft(structuredClone(value.config));};
 async function task<T>(fn:()=>Promise<T>,after?:(v:T)=>void,notice?:string){
   setBusy(true);setError('');if(notice)setMessage(notice);
   try{const value=await fn();after?.(value);return value}catch(e){setError(String(e));setMessage('Toiminto epäonnistui')}finally{setBusy(false)}
 }
 async function refresh(next=ignored){await task(()=>request<Data>('state',{include_ignored:next}),v=>{sync(v);setMessage('Valmis')})}
 useEffect(()=>{void task(()=>request<Data>('state'),v=>{sync(v,true);setMessage('Valmis')});let disposed=false;let stop:(()=>void)|undefined;listen<string>('scan-progress',e=>setMessage(e.payload)).then(f=>{if(disposed)f();else stop=f}).catch(()=>{});return()=>{disposed=true;stop?.()}},[]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('theme',theme)},[theme]);
 const rows=useMemo(()=>{let r=(page==='applied'?data?.applied:data?.jobs)||[];let q=query.toLocaleLowerCase().trim();r=r.filter(j=>[j.title,j.company,j.location,j.source].join(' ').toLocaleLowerCase().includes(q));if(sort.startsWith('score'))r=[...r].sort((a,b)=>(a.score-b.score)*(sort==='score-desc'?-1:1));if(sort.startsWith('deadline'))r=[...r].sort((a,b)=>a.deadline_sort===b.deadline_sort?0:!a.deadline_sort?1:!b.deadline_sort?-1:a.deadline_sort.localeCompare(b.deadline_sort)*(sort==='deadline-desc'?-1:1));return r},[data,page,query,sort]);
 const job=rows.find(j=>j.fingerprint===selected);
 function go(p:string){if(dirty&&!settingsPages.includes(p)&&!window.confirm('Hylätäänkö tallentamattomat muutokset?'))return;if(dirty&&!settingsPages.includes(p)&&data)setDraft(structuredClone(data.config));setPage(p);setSelected('');setQuery('');setSort('default')}
 const settingsPages=['profile','search','sources','qualifications'];
 const setStatus=(j:Job,status:string)=>task(()=>request<Data>('status',{fingerprint:j.fingerprint,status,include_ignored:ignored}),v=>{sync(v);setMessage(status==='applied'?'Merkitty haetuksi':'Tila päivitetty')});
 const choose=(j:Job)=>{setSelected(j.fingerprint);if(['new','republished'].includes(j.status)&&!busy)void setStatus(j,'seen')};
 async function launch(){if(dirty){setError('Tallenna asetukset ennen hakua.');return}setScan(null);await task(async()=>{const result=await request<Scan>('scan');const next=await request<Data>('state',{include_ignored:ignored});return {result,next}},({result,next})=>{setScan(result);sync(next);setMessage('Haku valmis')},'Käynnistetään haku…')}
 const save=()=>draft&&task(()=>request<Data>('save',{config:draft,include_ignored:ignored}),v=>{sync(v,true);setMessage('Asetukset tallennettu')},'Tallennetaan…');
 const openLink=(url:string)=>{if(!/^https?:\/\//i.test(url)){setError('Virheellinen verkkolinkki.');return}void openUrl(url).catch(e=>setError(String(e)))};
 const report=(path:string)=>task(()=>request('open_report',{path}),()=>setMessage('Raportti avattu'));
 async function importOld(){if(dirty){setError('Hylkää tallentamattomat muutokset ennen tuontia.');return}try{const folder=await open({directory:true,multiple:false,title:'Valitse Työpaikkatutka 1.6.3 -kansio'});if(typeof folder!=='string')return;if(!window.confirm('Kopioidaanko vanhan version asetukset ja tietokanta? Vanhaa kansiota ei muuteta.'))return;await task(async()=>{const r=await request<{jobs:number;applied:number}>('import',{folder});const d=await request<Data>('state',{include_ignored:ignored});return {r,d}},({r,d})=>{sync(d,true);setMessage('Tuonti valmis: '+r.jobs+' ilmoitusta, '+r.applied+' haettua.')},'Tuodaan tietoja…')}catch(e){setError(String(e))}}
 const srcVisible=draft?.sources.map((s,i)=>({s,i})).filter(({s,i})=>(category==='Kaikki'||data?.categories[i]?.includes(category))&&s.name.toLowerCase().includes(sourceQuery.toLowerCase()))||[];
 const setSources=(ids:number[],enabled:boolean)=>draft&&setDraft({...draft,sources:draft.sources.map((s,i)=>ids.includes(i)?{...s,enabled}:s)});
 const numberFields=[['minimum_score','Pienin sopivaksi laskettava pistemäärä',0,100],['days_to_show','Näytettävien päivien määrä',1,3650],['duplicate_window_days','Kaksoiskappaleiden vertailuaika (pv)',1,3650],['request_timeout_seconds','Verkkopyynnön aikakatkaisu (s)',5,120],['maximum_details_per_source','Ilmoituksia lähdettä kohden',1,500]] as const;
 return <div className="shell">
  <aside className="sidebar"><div className="brand"><img src="/icon.png" alt=""/><div><strong>Työpaikkatutka</strong><small>Versio {version}</small></div></div><div className="navgroup">TYÖNHAKU</div>{nav.map(([key,label],i)=><React.Fragment key={key}>{i===3&&<div className="navgroup">ASETUKSET</div>}<button disabled={busy} className={'nav '+(page===key?'active':'')} onClick={()=>go(key)}><span aria-hidden>{icons[key]}</span>{label}</button></React.Fragment>)}<div className="sidefoot">Miika Väyrynen · 2026</div></aside>
  <main><header><div><div className="eyebrow">TYÖPAIKKATUTKA</div><h1>{nav.find(n=>n[0]===page)?.[1]}</h1></div><div className="headeractions"><button disabled={busy} onClick={()=>refresh()} title="Päivitä tiedot">Päivitä</button><button className="primary" disabled={busy||!data} onClick={launch}>{busy?'Käsitellään…':'Etsi työpaikkoja'}</button></div></header>
   <div role="status" className={'statusbar '+(busy?'working':'')}><span className="dot"/>{message}</div>
   {error&&<div className="alert" role="alert">{error}<button onClick={()=>setError('')}>Sulje</button></div>}
   {scan&&<div className="panel scan"><strong>Haun tulos: {scan.found_count} ilmoitusta · {scan.new_count} uutta sopivaa</strong><span>{scan.stored_count} tallennettiin · {scan.errors.length} virhettä · {scan.blocked.length} estettyä lähdettä</span><button onClick={()=>report(scan.report_path)} disabled={busy}>Avaa kooste</button><button onClick={()=>setScan(null)}>Sulje</button>{scan.errors.length>0&&<details><summary>Virheet</summary>{scan.errors.map((e,i)=><p key={i}>{e}</p>)}</details>}{scan.blocked.length>0&&<p>Ohitettiin: {scan.blocked.join(', ')}</p>}</div>}
   {update&&page!=='updates'&&<div className="panel scan"><strong>Versio {update.version} on saatavilla.</strong><button disabled={busy} onClick={()=>go('updates')}>Katso päivitys</button></div>}
   {page==='updates'&&<section className="panel"><h2>Ohjelmistopäivitykset</h2><p>Nykyinen versio: <strong>{version}</strong></p><p role="status">{updaterEnabled===false?'Tämä kehityskoonti ei sisällä allekirjoitettua päivitysyhteyttä. Asenna GitHub Releasesista virallinen versio.':updateStatus}</p>
   <label className="check"><input type="checkbox" checked={autoUpdate} disabled={installing} onChange={e=>{setAutoUpdate(e.target.checked);localStorage.setItem('auto-update-check',String(e.target.checked))}}/>Tarkista päivitykset käynnistyksen yhteydessä</label>
   <div className="toolbar"><button disabled={checking||installing||!updaterEnabled} onClick={checkUpdates}>Tarkista päivitykset</button>{update&&<button className="primary" disabled={busy||dirty||checking||installing} onClick={installUpdate}>Lataa ja asenna versio {update.version}</button>}<button onClick={()=>openLink('https://github.com/Walleyfire/Tyopaikkatutka/releases')}>GitHub Releases ↗</button></div>
   {update?.body&&<div className="description"><h3>Julkaisutiedot</h3><p>{update.body}</p></div>}{installing&&<progress aria-label="Päivityksen lataus" max={100} value={downloadPercent??undefined}/>}
   <p className="muted">Päivitys tarkistaa digitaalisen allekirjoituksen ennen asennusta. Hakuhistoria ja asetukset ovat erillisessä tietokansiossa.</p></section>}
   {page!=='updates'&&(!data||!draft?<div className="panel"> {busy?'Ladataan paikallisia tietoja…':'Paina Päivitä yrittääksesi uudelleen.'}</div>:<>
   {(page==='jobs'||page==='applied')&&<>
    <div className="metrics"><div className="panel metric"><small>Näytettävät työpaikat</small><strong>{data.jobs.length}</strong></div><div className="panel metric"><small>Haetut työpaikat</small><strong>{data.applied.length}</strong></div><div className="panel metric"><small>Käytössä olevat lähteet</small><strong>{data.config.sources.filter(s=>s.enabled).length}<span> / {data.config.sources.length}</span></strong></div></div>
    <div className="workarea"><section className="panel tablepanel"><div className="toolbar"><input placeholder="Hae tehtävää, yritystä tai sijaintia" aria-label="Hae työpaikkoja" value={query} onChange={e=>setQuery(e.target.value)}/>{page==='jobs'&&<label className="check"><input type="checkbox" checked={ignored} disabled={busy} onChange={e=>{setIgnored(e.target.checked);void refresh(e.target.checked)}}/>Näytä poistetut</label>}<span className="muted">{rows.length} ilmoitusta</span></div>
    <div className="table-scroll"><table><thead><tr>{page==='jobs'&&<th><button className="sort" onClick={()=>setSort(sort==='score-desc'?'score-asc':'score-desc')}>Pisteet {sort==='score-desc'?'↓':sort==='score-asc'?'↑':''}</button></th>}<th>Tehtävä / yritys</th><th>Sijainti</th><th>Tila</th><th>{page==='applied'?'Hakupäivä':<button className="sort" onClick={()=>setSort(sort==='deadline-asc'?'deadline-desc':'deadline-asc')}>Haku päättyy {sort==='deadline-asc'?'↑':sort==='deadline-desc'?'↓':''}</button>}</th></tr></thead><tbody>{rows.map(j=><tr key={j.fingerprint} className={selected===j.fingerprint?'selected':''} tabIndex={0} onClick={()=>choose(j)} onKeyDown={e=>{if(e.key==='Enter')choose(j)}} onDoubleClick={()=>openLink(j.url)}>{page==='jobs'&&<td><span className={'score '+(j.score>=65?'good':'medium')}>{j.score}</span></td>}<td><strong>{j.title}</strong><small>{j.company||'Tuntematon työnantaja'}</small></td><td>{j.location||'Tarkista'}</td><td><span className={'state '+(j.expired?'expired':j.status)}>{statusNames[j.status]||j.status}{j.expired?' · Päättynyt':''}</span></td><td>{(page==='applied'?j.applied_display:j.deadline_display)||'–'}</td></tr>)}</tbody></table>{rows.length===0&&<div className="empty"><strong>{page==='applied'?'Ei haettuja työpaikkoja':'Ei näytettäviä työpaikkoja'}</strong><p>{page==='applied'?'Merkitse ilmoitus haetuksi, niin se näkyy täällä.':'Käynnistä haku tai tarkista hakuasetukset.'}</p></div>}</div></section>
    {job&&<section className="panel detail"><button className="close" onClick={()=>setSelected('')} aria-label="Sulje ilmoitus">×</button><h2>{job.title}</h2><p className="muted">{job.company} · {job.location}</p><div className="detailbuttons"><button className="primary" onClick={()=>openLink(job.url)}>Avaa ilmoitus ↗</button><button disabled={busy} onClick={()=>setStatus(job,'applied')}>Merkitse haetuksi</button><button disabled={busy} onClick={()=>setStatus(job,job.status==='ignored'?'seen':'ignored')}>{job.status==='ignored'?'Palauta listalle':'Poista listasta'}</button></div><h3>Lähdelinkit</h3>{decode<{source:string;url:string}>(job.links_json).map((l,i)=><button key={i} className="link" onClick={()=>openLink(l.url)}>{l.source} ↗</button>)}<h3>Pisteytys</h3>{decode<string>(job.reasons_json).map((r,i)=><p key={i}>✓ {r}</p>)}{decode<string>(job.warnings_json).map((w,i)=><p className="warning" key={i}>{w}</p>)}<details><summary>Ilmoituksen kuvaus</summary><p className="description">{job.description}</p></details></section>}</div></>}
   {page==='runs'&&<><section className="panel"><h2>Viimeisimmät tarkistukset</h2><table><thead><tr><th>Aloitettu</th><th>Löytyi</th><th>Uutta</th><th>Tila</th></tr></thead><tbody>{data.runs.map(r=><tr key={r.id}><td>{r.started_at.replace('T',' ')}</td><td>{r.found_count}</td><td>{r.new_count}</td><td>{r.finished_at?'Valmis':'Keskeneräinen'} {decode<string>(r.errors_json).length>0&&<details><summary>Virheet</summary>{decode<string>(r.errors_json).map((e,i)=><p key={i}>{e}</p>)}</details>}</td></tr>)}</tbody></table>{!data.runs.length&&<p className="muted">Ei vielä tarkistuksia.</p>}</section><section className="panel"><h2>Koosteet</h2>{data.reports.map(p=><button className="link" key={p} onClick={()=>report(p)} disabled={busy}>{p.split(/[\\/]/).pop()}</button>)}</section></>}
   {settings&&<div className="settingsbar"><span className="muted">{dirty?'Tallentamattomia muutoksia':'Asetukset ajan tasalla'}</span><button disabled={!dirty||busy} onClick={()=>setDraft(structuredClone(data.config))}>Hylkää</button><button className="primary" disabled={!dirty||busy} onClick={save}>Tallenna asetukset</button></div>}
   {page==='profile'&&<div className="settingsgrid">{([['preferred_locations','Parhaat sijainnit','locations'],['acceptable_locations','Muut sopivat sijainnit','locations'],['roles','Kiinnostavat työtehtävät','roles'],['strengths','Vahvuudet','strengths'],['excluded_phrases','Poissulkevat ilmaukset','excluded']] as const).map(([k,label,c])=><ListEditor key={k} label={label} values={draft.profile[k]} choices={data.choices[c]||[]} change={v=>setDraft({...draft,profile:{...draft.profile,[k]:v}})}/>)}</div>}
   {page==='search'&&<section className="panel formgrid">{numberFields.map(([key,label,min,max])=><label key={key}>{label}<input type="number" min={min} max={max} value={Number.isFinite(draft.app[key])?draft.app[key]:''} onChange={e=>setDraft({...draft,app:{...draft.app,[key]:e.target.valueAsNumber}})}/></label>)}</section>}
   {page==='sources'&&<section className="panel"><div className="toolbar"><input placeholder="Hae lähdettä" value={sourceQuery} onChange={e=>setSourceQuery(e.target.value)}/><select value={category} onChange={e=>setCategory(e.target.value)}><option>Kaikki</option>{[...new Set(data.categories.flat())].sort().map(c=><option key={c}>{c}</option>)}</select></div><div className="toolbar"><button onClick={()=>setSources(srcVisible.map(x=>x.i),true)}>Valitse näkyvät</button><button onClick={()=>setSources(srcVisible.map(x=>x.i),false)}>Poista näkyvät</button><button onClick={()=>setSources(draft.sources.map((_,i)=>i),false)}>Poista kaikki</button><span className="muted">{draft.sources.filter(s=>s.enabled).length} käytössä</span></div>{srcVisible.map(({s,i})=><label className="source" key={i}><input type="checkbox" checked={s.enabled!==false} onChange={e=>setSources([i],e.target.checked)}/><div><strong>{s.name}</strong><small>{data.categories[i]?.join(' · ')} · {s.type}</small><small>{s.url}</small></div></label>)}</section>}
   {page==='qualifications'&&<section className="panel formgrid">{Object.entries(draft.profile.qualifications).map(([k,v])=><label key={k}>{k}<select value={v} onChange={e=>setDraft({...draft,profile:{...draft.profile,qualifications:{...draft.profile.qualifications,[k]:e.target.value}}})}><option value="yes">Kyllä</option><option value="no">Ei</option><option value="unknown">En tiedä</option></select></label>)}</section>}
   {page==='maintenance'&&<div className="settingsgrid"><section className="panel"><h2>Tietojen siirto</h2><p>Kopioi asetukset ja hakuhistoria versiosta 1.6.3. Tee tuonti ennen asetusten muuttamista tai ensimmäistä hakua.</p><button disabled={busy} onClick={importOld}>Tuo vanhasta kansiosta</button><h3>Uuden version tietokansio</h3><p className="path">{data.data_dir}</p></section><section className="panel"><h2>Ulkoasu</h2><label>Teema<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="system">Windowsin järjestelmäteema</option><option value="dark">Tumma</option><option value="light">Vaalea</option></select></label></section><section className="panel"><h2>Päivittäinen automaattihaku</h2><p>Luo erillinen Windowsin ajastettu tehtävä versiolle 2.0.0.</p><div className="inline"><input aria-label="Ajastuksen aika" type="time" value={time} onChange={e=>setTime(e.target.value)}/><button disabled={busy} onClick={()=>task(()=>invoke('schedule',{enabled:true,time}),()=>setMessage('Päivittäinen ajo asetettu klo '+time))}>Aseta</button><button disabled={busy} onClick={()=>task(()=>invoke('schedule',{enabled:false,time}),()=>setMessage('Ajastus poistettu'))}>Poista</button></div></section><section className="panel"><h2>Tietoja</h2><p>Työpaikkatutka {version} · © 2026 Miika Väyrynen.</p><p>Kunta- ja ammattitiedot: Tilastokeskus, CC BY 4.0.</p><p>Rust / Tauri 2 · React · TypeScript · SQLite · yhteensopiva 1.6.3-hakumoottori.</p></section></div>}
   </>)}
  </main>
 </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
