// The source environment remains isolated. KEL needs an explicit separately provisioned allowlist.
// Never rewrite VERCEL_ENV or branch identity to impersonate the old Preview.
export const KEL_PREVIEW_ORIGIN='https://k-esports-lab-git-arena-pulse-migration-zk98.vercel.app';
export const KEL_PRODUCTION_ORIGIN='https://k-esports-lab.vercel.app';
export function analystDeploymentAllowed(env){
 if(env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='analyst-center-development'&&env.VERCEL_GIT_REPO_SLUG!=='k-esports-lab')return true;
 if(env.AP_KEL_MIGRATION_ENABLED!=='true'||env.VERCEL_GIT_REPO_OWNER!=='sas7891322'||env.VERCEL_GIT_REPO_SLUG!=='k-esports-lab')return false;
 if(env.VERCEL_ENV==='preview')return env.VERCEL_GIT_COMMIT_REF==='arena-pulse-migration'&&env.AP_MEMBER_ORIGIN===KEL_PREVIEW_ORIGIN;
 return env.VERCEL_ENV==='production'&&env.VERCEL_GIT_COMMIT_REF==='main'&&env.AP_MEMBER_ORIGIN===KEL_PRODUCTION_ORIGIN&&env.AP_KEL_PRODUCTION_APPROVED==='true';
}
