// Audit only a stopped-process COPY of the database; never open the live .triprescue directory.
import {PGlite} from '@electric-sql/pglite';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const directory=process.argv[2];
if(!directory?.includes('triprescue-functional-audit-')||resolve(directory).includes('/.triprescue/'))throw new Error('Supply the private temporary audit copy.');
const smoke=JSON.parse(await readFile('artifacts/functional-completion/live-passenger.json','utf8'));
const db=new PGlite(resolve(directory,'db'));
try {
 const session=(await db.query('select id,trip_id,case_id,user_id,workspace_id,status,current_step,created_at from synthetic_demo_sessions where id=$1',[smoke.sessionId])).rows[0];
 if(!session)throw new Error('Smoke session not found');
 const cases=(await db.query('select id,status,created_at from recovery_cases where trip_id=$1 and workspace_id=$2',[session.trip_id,session.workspace_id])).rows;
 const jobs=(await db.query('select id,kind,status,attempts,max_attempts,error_code,available_at,lease_until,lease_token from jobs where trip_id=$1 and workspace_id=$2 order by kind,created_at',[session.trip_id,session.workspace_id])).rows;
 const investigations=(await db.query("select id,job_id,status,created_at,analysis->'provenance' as provenance,analysis->'reviewStatus' as review_status,analysis->'llmInference' as llm_inference,analysis->'selection' as selection,jsonb_array_length(analysis->'evidence') as evidence_count from recovery_investigations where session_id=$1",[session.id])).rows;
 const audit=(await db.query(`select id,action,created_at,case_id,jsonb_build_object('runId',detail->'runId','jobId',detail->'jobId','caller',detail->'caller','attempt',detail->'attempt','leaseUntil',detail->'leaseUntil','code',detail->'code','httpStatus',detail->'httpStatus','stage',detail->'stage','retryable',detail->'retryable','status',detail->'status','validatedInference',detail->'validatedInference','responseShape',detail->'responseShape','llmInference',detail->'llmInference','inference',detail->'inference','cached',detail->'cached') as detail from audit_logs where workspace_id=$1 order by created_at`,[session.workspace_id])).rows;
 const evidenceValidation=(await db.query(`select count(*)::int as selected_count,count(*) filter(where exists(select 1 from policy_sections p where p.id=s.id))::int as existing_passage_count from recovery_investigations r cross join lateral jsonb_array_elements_text(coalesce(r.analysis->'selection'->'applicableClauseIds','[]'::jsonb)||coalesce(r.analysis->'selection'->'exceptionClauseIds','[]'::jsonb)) s(id) where r.session_id=$1`,[session.id])).rows[0];
 const search=(await db.query('select id,result_count,conversation_version from passenger_serpapi_searches where id=$1',[smoke.research.searchId])).rows[0];
 const sessionValid=(await db.query('select count(*)::int as active_sessions from passenger_sessions where user_id=$1 and expires_at>now()',[session.user_id])).rows[0];
 delete session.user_id;delete session.workspace_id;
 const report={at:new Date().toISOString(),source:'Stopped-process copy of existing local database; scoped to new fictional smoke journey',session,sessionValid,cases,caseCount:cases.length,jobs,investigations,evidenceValidation,search,audit};
 await writeFile('artifacts/functional-completion/database-audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({caseCount:cases.length,jobs,investigations,evidenceValidation,auditCount:audit.length},null,2));
}finally{await db.close();}
