// Run only when explicitly requested: creates one new fictional passenger journey.
// Uses the existing published n8n schedule; never starts or calls another worker.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
if (process.env.RUN_LIVE_PASSENGER !== '1') throw new Error('Set RUN_LIVE_PASSENGER=1 only for an authorized live smoke.');
const origin='http://127.0.0.1:3000';
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:1440,height:1000}});
const report={startedAt:new Date().toISOString(),syntheticFacts:true,worker:'Existing published n8n only',searchRequests:0};
await mkdir('artifacts/functional-completion',{recursive:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
try {
 let page=await context.newPage();
 page.on('request',r=>{if(r.url().endsWith('/serpapi-search'))report.searchRequests++;});
 await page.goto(`${origin}/dashboard`);
 await page.getByRole('button',{name:'Start private demo'}).click();
 await page.getByLabel('Your travel request or correction').waitFor();
 const date=new Date(Date.now()+14*86400000).toISOString().slice(0,10);
 const response=page.waitForResponse(r=>r.url().endsWith('/message')&&r.request().method()==='POST',{timeout:70000});
 await page.getByLabel('Your travel request or correction').fill(`From Bengaluru to Mumbai on ${date}, one adult, economy, any time.`);
 await page.getByRole('button',{name:'Send travel request'}).click();
 const message=await response;
 if(!message.ok())throw new Error(`INTAKE_HTTP_${message.status()}`);
 const conversation=await message.json();
 report.conversationId=conversation.id;
 report.intake={mode:conversation.state.mode,model:conversation.state.inference?.model,diagnostic:conversation.state.inference?.diagnostic,route:conversation.state.intent.origin+'-'+conversation.state.intent.destination,date:conversation.state.intent.departureDate};
 const confirmed=page.waitForResponse(r=>r.url().endsWith('/confirm'));
 await page.getByRole('button',{name:'Confirm travel requirements'}).click();
 if(!(await confirmed).ok())throw new Error('CONFIRMATION_FAILED');
 await page.reload();
 await page.getByRole('button',{name:'Requirements confirmed'}).waitFor();
 report.refreshPreserved=true;
 const nav=async(name)=>page.getByRole('navigation',{name:'Passenger navigation'}).getByRole('button',{name,exact:true}).click();
 await nav('Explore Flights');
 const research=page.waitForResponse(r=>r.url().endsWith('/serpapi-search'),{timeout:45000});
 await page.getByRole('button',{name:'Search Google Flights'}).click();
 const r=await research;const data=await r.json();
 report.research={httpStatus:r.status(),resultCount:data.result_count??null,searchId:data.id??null};
 if(r.ok()) {
   await page.getByRole('combobox',{name:'Sort results',exact:true}).selectOption('price');
   await page.getByLabel('Nonstop only',{exact:true}).check();
   await page.screenshot({path:'artifacts/functional-completion/live-research.png',fullPage:true});
   await page.reload();
   await page.getByRole('combobox',{name:'Sort results',exact:true}).waitFor();
   report.research.restored=true;
 }
 await nav('My Trips');
 const demoResponse=page.waitForResponse(r=>r.url().endsWith('/demo-start'));
 await page.getByRole('button',{name:'Enter Synthetic Booking Demo'}).click();
 const ds=await demoResponse;
 if(!ds.ok())throw new Error('DEMO_START_FAILED');
 const demo=await ds.json();
 report.sessionId=demo.id;
 report.browserClosedAt=new Date().toISOString();
 await page.close();
 let session;
 const deadline=Date.now()+180000;
 while(Date.now()<deadline){
  await pause(5000);
  const s=await context.request.get(`${origin}/api/passenger/demo-session?conversationId=${conversation.id}`);
  if(!s.ok())throw new Error(`MONITOR_HTTP_${s.status()}`);
  session=(await s.json()).session;
  if(session?.case_id)break;
 }
 if(!session?.case_id)throw new Error('N8N_CANCELLATION_NOT_OBSERVED');
 report.monitoring={status:session.status,caseId:session.case_id,jobs:session.automation?.map(j=>({id:j.id,status:j.status})),observedAt:new Date().toISOString()};
 let plan;
 const investigationDeadline=Date.now()+150000;
 do {
  const p=await context.request.post(`${origin}/api/passenger/demo-plan`,{headers:{origin},data:{sessionId:session.id}});
  if(!p.ok())throw new Error(`PLAN_HTTP_${p.status()}`);
  plan=await p.json();
  if(['FAILED','LLM_COMPLETED','SKIPPED'].includes(plan.investigation?.status))break;
  if(plan.investigation?.error_code)break; // preserve backoff; no forced retries
  await pause(5000);
 }while(Date.now()<investigationDeadline);
 report.recovery={caseId:plan.caseId,status:plan.status,investigationStatus:plan.investigation?.status,errorCode:plan.investigation?.error_code,provenance:plan.investigation?.analysis?.provenance,llmInference:plan.investigation?.analysis?.llmInference??false,evidenceCount:plan.investigation?.analysis?.evidence?.length??0,cancellationEvents:plan.timeline.filter(e=>e.action==='SYNTHETIC_CANCELLATION_DETECTED').length,monitorCompletions:plan.timeline.filter(e=>e.action==='SYNTHETIC_WORKER_COMPLETED').length};
 page=await context.newPage();await page.goto(`${origin}/dashboard#recovery`);
 await page.getByRole('region',{name:'Recovery plan',exact:true}).waitFor();
 await page.getByText('Policy evidence and investigation details',{exact:true}).click();
 await page.screenshot({path:'artifacts/functional-completion/live-recovery.png',fullPage:true});
 report.reopenedRecovery=true;report.finishedAt=new Date().toISOString();
} catch(error) {report.failure=error instanceof Error?error.message.split('\n')[0]:'LIVE_SMOKE_FAILED';}
finally {await writeFile('artifacts/functional-completion/live-passenger.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await browser.close();}
