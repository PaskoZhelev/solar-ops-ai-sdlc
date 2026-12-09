import { isMainModule, optionalEnv, requireEnv, runMain } from '../lib/actions';
import { createJiraClient } from './client';
import { DEFAULT_PROJECT_KEY, keyPattern } from './config';

/**
 * CLI used by agent-run.yml (Path B) to report back to Jira:
 *   ISSUE_KEY=SOLAR-7 TARGET_STATUS="Needs Refinement" COMMENT="..." tsx scripts/jira/transition.ts
 */
async function main(): Promise<void> {
  const key = requireEnv('ISSUE_KEY');
  if (!keyPattern(optionalEnv('JIRA_PROJECT_KEY') ?? DEFAULT_PROJECT_KEY).test(key)) {
    throw new Error(`Invalid issue key "${key}"`);
  }
  const jira = createJiraClient({
    baseUrl: requireEnv('JIRA_BASE_URL'),
    siteUrl: optionalEnv('JIRA_SITE_URL'),
    email: requireEnv('JIRA_USER_EMAIL'),
    apiToken: requireEnv('JIRA_API_TOKEN'),
  });

  const target = optionalEnv('TARGET_STATUS');
  if (target) console.log(`${key} → "${target}": ${await jira.transitionTo(key, target)}`);

  const comment = optionalEnv('COMMENT');
  if (comment) await jira.addComment(key, comment);
}

if (isMainModule(import.meta.url)) runMain(main);
