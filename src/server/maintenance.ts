import type { Database } from './db';
export async function maintain(db: Database) {
  return db.owner(async (tx) => {
    const overdue = await tx.query(
      "update followups set status='OVERDUE' where status='PENDING' and due_at<now() returning id",
    );
    await tx.query(
      "update leads set followup_status='OVERDUE' where followup_status='PENDING' and followup_due_at<now()",
    );
    const trips = await tx.query(
      "delete from trips where created_at<now()-interval '30 days' returning id",
    );
    await tx.query("delete from audit_logs where created_at<now()-interval '30 days'");
    await tx.query("delete from agent_runs where created_at<now()-interval '30 days'");
    await tx.query("delete from leads where created_at<now()-interval '30 days'");
    await tx.query("delete from workflow_alerts where created_at<now()-interval '30 days'");
    await tx.query('delete from provider_cache where expires_at<now()');
    await tx.query('delete from rate_limits where expires_at<now()');
    await tx.query("delete from landing_interests where consented_at<now()-interval '30 days'");
    await tx.query("delete from landing_events where created_at<now()-interval '30 days'");
    return {
      overdue: overdue.rows.length,
      expiredTripsDeleted: trips.rows.length,
      retentionDays: 30,
    };
  });
}
export async function operationalReport(db: Database) {
  return db.owner(async (tx) => ({
    generatedAt: new Date().toISOString(),
    disclosure: 'Educational operational counts; no message sent.',
    workspaces: (
      await tx.query(
        "select workspace_id,count(*)::integer as cases,count(*) filter(where status<>'RESOLVED')::integer as active from recovery_cases group by workspace_id",
      )
    ).rows,
    failedJobs: (
      await tx.query(
        "select workspace_id,count(*)::integer as count from jobs where status='FAILED' group by workspace_id",
      )
    ).rows,
    overdueFollowups: (
      await tx.query(
        "select workspace_id,count(*)::integer as count from followups where status='OVERDUE' group by workspace_id",
      )
    ).rows,
  }));
}
