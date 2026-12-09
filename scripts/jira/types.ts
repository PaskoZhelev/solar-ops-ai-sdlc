/** Subset of Jira Cloud REST v3 shapes used by the automation. */

export interface AdfNode {
  /** Only on the root `doc` node (always 1). */
  version?: number;
  type: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface JiraStatus {
  name: string;
  statusCategory?: { key: string };
}

export interface JiraLinkedIssue {
  key: string;
  fields?: { status?: JiraStatus; summary?: string };
}

export interface JiraIssueLink {
  type: { name: string; inward: string; outward: string };
  inwardIssue?: JiraLinkedIssue;
  outwardIssue?: JiraLinkedIssue;
}

export interface JiraIssueFields {
  summary: string;
  description?: AdfNode | null;
  issuetype: { name: string };
  labels?: string[];
  priority?: { name: string } | null;
  status: JiraStatus;
  issuelinks?: JiraIssueLink[];
  [customField: string]: unknown;
}

export interface JiraIssue {
  key: string;
  fields: JiraIssueFields;
}

export interface JiraTransition {
  id: string;
  name: string;
  to: { name: string };
}

/** Issue reduced to what the DoR check, agent mapping and GitHub mirror need. */
export interface NormalizedIssue {
  key: string;
  url: string;
  summary: string;
  issueType: string;
  status: string;
  labels: string[];
  priority: string | undefined;
  descriptionMarkdown: string;
  storyPoints: number | undefined;
  blockers: { key: string; resolved: boolean }[];
}
