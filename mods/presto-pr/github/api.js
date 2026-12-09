// What GitHub says, through `gh` alone. The upstream mod ran a compiled helper for
// this; here every answer is GraphQL or REST through the CLI, shaped as the views
// expect it. One request per action, as before, so what the panel shows and when is
// unchanged.
import { gh, said } from "./gh.js";

// A GraphQL string literal. Owner, name and branch names never hold quotes, and a
// number is a number, so escaping is all the quoting that a query needs.
const q = (value) => JSON.stringify(String(value));

const repoParts = (repo) => {
  const [owner, name] = String(repo ?? "").split("/");
  if (!owner || !name) throw Error("A request needs a repository as owner/name.");
  return { owner, name };
};

// gh exits non-zero when GitHub reports an error in a query that still answered
// (`NOT_FOUND` for one node, say), so the answer is read before the exit code.
async function graphql(query, tools) {
  const r = await gh(["api", "graphql", "-f", `query=${query}`], { command: tools });
  let body;
  try {
    body = JSON.parse(r.stdout);
  } catch {
    throw Error(said(r));
  }
  if (!body?.data) throw Error(body?.errors?.[0]?.message ?? said(r));
  return body.data;
}

async function checked(args, tools, options = {}) {
  const r = await gh(args, { command: tools, ...options });
  if (r.code !== 0) throw Error(said(r));
  return r.stdout;
}

async function checkedGraphql(query, tools) {
  const r = await gh(["api", "graphql", "-f", `query=${query}`], { command: tools });
  let body;
  try {
    body = JSON.parse(r.stdout);
  } catch {
    throw Error(said(r));
  }
  if (body?.errors?.length) throw Error(body.errors[0].message);
  if (!body?.data) throw Error(said(r));
  return body.data;
}

// A list's card: GitHub's own rollup of the head commit's checks, and nothing more.
const CARD = `id number title state isDraft url updatedAt mergeable reviewDecision
  headRefName author{login} commits(last:1){nodes{commit{statusCheckRollup{state}}}}`;

// The tabs and filters the panel offers, as GitHub search qualifiers.
const STATE = {
  open: "is:open",
  draft: "is:open draft:true",
  merged: "is:merged",
  closed: "is:closed is:unmerged",
  all: "",
};
const TAB = { all: "", mine: "author:@me", involved: "involves:@me" };

async function list(request, tools) {
  const query = [
    `repo:${request.repo}`,
    "is:pr",
    STATE[request.state] ?? "",
    TAB[request.tab] ?? "",
    request.search ?? "",
  ]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const after = request.cursors?.all;
  const first = Math.max(1, Math.min(100, Number(request.pageSize) || 25));
  const data = await graphql(
    `query{viewer{login} search(query:${q(query)},type:ISSUE,first:${first}${
      after ? `,after:${q(after)}` : ""
    }){issueCount pageInfo{hasNextPage endCursor} nodes{... on PullRequest{${CARD}}}}}`,
    tools,
  );
  const search = data.search ?? {};
  return {
    items: (search.nodes ?? []).filter(Boolean),
    cursors: search.pageInfo?.hasNextPage ? { all: search.pageInfo.endCursor } : {},
    total: search.issueCount ?? null,
    viewer: data.viewer?.login ?? null,
  };
}

// The PRs opened from this branch, in this repository or a fork of it. The caller
// drops the ones from other repositories; branch names alone can't tell them apart.
async function branch(request, tools) {
  const { owner, name } = repoParts(request.repo);
  const data = await graphql(
    `query{repository(owner:${q(owner)},name:${q(name)}){
      pullRequests(headRefName:${q(request.branch)},first:50,orderBy:{field:UPDATED_AT,direction:DESC}){
        nodes{${CARD} headRepository{nameWithOwner} repository{nameWithOwner}}}
    }}`,
    tools,
  );
  return {
    items: (data.repository?.pullRequests?.nodes ?? [])
      .filter(Boolean)
      // The panel compares `repository` with a plain owner/name string.
      .map((pr) => ({ ...pr, repository: pr.repository?.nameWithOwner ?? null })),
  };
}

// A check from either kind GitHub reports: an Actions (or app) check run, or the
// older status a service posts. The views read `conclusion`/`status`/`state`.
function check(node) {
  if (node.__typename === "CheckRun")
    return {
      __typename: node.__typename,
      name: node.name,
      status: node.status,
      conclusion: node.conclusion,
      detailsUrl: node.detailsUrl,
      startedAt: node.startedAt,
      completedAt: node.completedAt,
      workflowName: node.checkSuite?.workflowRun?.workflow?.name ?? null,
    };
  return {
    __typename: node.__typename,
    context: node.context,
    state: node.state,
    description: node.description,
    targetUrl: node.targetUrl,
    createdAt: node.createdAt,
  };
}

const DETAIL = (owner, name, number) => `query{repository(owner:${q(owner)},name:${q(name)}){
  mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed
  pullRequest(number:${number}){
    id number title body state isDraft url mergeable mergeStateStatus reviewDecision
    headRefName headRefOid changedFiles baseRefName viewerCanEnableAutoMerge autoMergeRequest{enabledAt}
    author{login}
    comments(first:100){nodes{id author{login} body createdAt url}}
    reviews(first:100){nodes{id author{login} state body submittedAt url}}
    reviewRequests(first:20){nodes{requestedReviewer{
      __typename ... on User{login} ... on Team{name slug}}}}
    reviewThreads(first:100){nodes{id isResolved isOutdated path line
      viewerCanReply viewerCanResolve viewerCanUnresolve
      comments(first:100){nodes{id author{login} body createdAt url diffHunk}}}}
    commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){nodes{
      __typename
      ... on CheckRun{name status conclusion detailsUrl startedAt completedAt
        checkSuite{workflowRun{workflow{name}}}}
      ... on StatusContext{context state description targetUrl createdAt}
    }}}}}
  }
}}}`;

// Who has a say on this PR: everyone who reviewed, with the state of their latest
// review, and everyone still asked, which GitHub keeps apart from the reviews.
function reviewersOf(pr) {
  const people = new Map();
  for (const review of pr.reviews?.nodes ?? []) {
    const login = review.author?.login;
    if (login) people.set(login, { login, state: review.state, team: false });
  }
  for (const { requestedReviewer: asked } of pr.reviewRequests?.nodes ?? []) {
    if (!asked) continue;
    if (asked.__typename === "Team") {
      const name = asked.name ?? asked.slug;
      if (name) people.set(`team:${name}`, { login: name, state: "REQUESTED", team: true });
    } else if (asked.login && !people.has(asked.login)) {
      people.set(asked.login, { login: asked.login, state: "REQUESTED", team: false });
    }
  }
  return [...people.values()];
}

async function detail(request, tools) {
  const { owner, name } = repoParts(request.repo);
  const data = await graphql(DETAIL(owner, name, Number(request.number)), tools);
  const pr = data.repository?.pullRequest;
  if (!pr) throw Error(`#${request.number} is not a pull request in ${request.repo}.`);
  const contexts = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes ?? [];
  return {
    id: pr.id,
    number: pr.number,
    title: pr.title,
    body: pr.body,
    state: pr.state,
    isDraft: pr.isDraft,
    url: pr.url,
    author: pr.author,
    baseRefName: pr.baseRefName,
    headRefName: pr.headRefName,
    headRefOid: pr.headRefOid,
    changedFiles: pr.changedFiles,
    mergeable: pr.mergeable,
    mergeStateStatus: pr.mergeStateStatus,
    reviewDecision: pr.reviewDecision,
    mergeMethods: [
      data.repository.mergeCommitAllowed && "merge",
      data.repository.squashMergeAllowed && "squash",
      data.repository.rebaseMergeAllowed && "rebase",
    ].filter(Boolean),
    // Enabling needs the repository to allow it and this login to be able to.
    autoMergeAllowed: pr.viewerCanEnableAutoMerge ?? false,
    autoMergeRequest: pr.autoMergeRequest,
    reviewers: reviewersOf(pr),
    reviews: pr.reviews?.nodes ?? [],
    comments: pr.comments?.nodes ?? [],
    threads: (pr.reviewThreads?.nodes ?? []).map((thread) => ({
      ...thread,
      comments: thread.comments?.nodes ?? [],
    })),
    checks: contexts.filter(Boolean).map(check),
  };
}

// Every changed file, in pages as GitHub sends them; the Files tab flattens them.
async function files(request, tools) {
  const { owner, name } = repoParts(request.repo);
  const out = await checked(
    [
      "api",
      "--paginate",
      `repos/${owner}/${name}/pulls/${Number(request.number)}/files?per_page=100`,
      "-H",
      "Accept: application/vnd.github+json",
    ],
    tools,
    { timeout: 120000 },
  );
  try {
    return [JSON.parse(out)];
  } catch {
    throw Error("GitHub's file list could not be read.");
  }
}

async function jobs(request, tools) {
  const { owner, name } = repoParts(request.repo);
  const out = await checked(
    ["api", "--paginate", `repos/${owner}/${name}/actions/runs/${Number(request.run)}/jobs?per_page=100`],
    tools,
    { timeout: 120000 },
  );
  try {
    return [JSON.parse(out)];
  } catch {
    throw Error("GitHub's job list could not be read.");
  }
}

// A job's log as text, kept to the last `tail` bytes, as the panel's setting asks.
async function logs(request, tools) {
  const { owner, name } = repoParts(request.repo);
  const text = await checked(
    ["run", "view", "--job", String(request.job), "--repo", `${owner}/${name}`, "--log"],
    tools,
    { timeout: 120000 },
  );
  const tail = Math.max(1, Number(request.tail) || 60000);
  return text.length > tail
    ? { text: text.slice(-tail), truncated: true }
    : { text, truncated: false };
}

// `gh` refuses a merge on a head that moved, and says why for the rest.
async function changeState(request, tools) {
  const number = String(request.number);
  const repo = ["--repo", request.repo];
  const merge = async (args) => {
    const r = await gh(["pr", "merge", number, ...repo, ...args], {
      command: tools,
      timeout: 120000,
    });
    if (r.code !== 0) throw Error(said(r));
  };
  switch (request.event) {
    case "merge":
    case "squash":
    case "rebase": {
      const args = [`--${request.event}`, ...(request.head ? ["--match-head-commit", request.head] : [])];
      if (request.event === "squash" && request.body) {
        const [subject, ...rest] = request.body.split("\n");
        const more = rest.join("\n").trim();
        args.push("--subject", subject.trim());
        if (more) args.push("--body", more);
      }
      return merge(args);
    }
    case "auto":
      return merge(["--auto", `--${request.method ?? "merge"}`]);
    case "cancel-auto":
      return merge(["--disable-auto"]);
    case "ready":
    case "close":
    case "reopen":
      return checked(["pr", request.event, number, ...repo], tools);
    default:
      throw Error(`Cannot ${request.event} a pull request.`);
  }
}

async function reviewer(request, tools) {
  const { owner, name } = repoParts(request.repo);
  return checked(
    [
      "api",
      "--method",
      "POST",
      `repos/${owner}/${name}/pulls/${Number(request.number)}/requested_reviewers`,
      "-f",
      `reviewers[]=${request.reviewer}`,
    ],
    tools,
  );
}

// What a person writes on the PR: a comment, a reply in a thread, or the thread's
// own state. The reply and the thread are GraphQL, GitHub has no REST for them.
async function conversation(request, tools) {
  if (request.action === "comment")
    return checked(
      ["pr", "comment", String(request.number), "--repo", request.repo, "--body", request.body ?? ""],
      tools,
    );
  if (!request.thread) throw Error("That needs a review thread.");
  const thread = q(request.thread);
  const query =
    request.action === "reply"
      ? `mutation{addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:${thread},body:${q(
          request.body ?? "",
        )}}){clientMutationId}}`
      : request.action === "resolve"
        ? `mutation{resolveReviewThread(input:{threadId:${thread}}){clientMutationId}}`
        : `mutation{unresolveReviewThread(input:{threadId:${thread}}){clientMutationId}}`;
  return checkedGraphql(query, tools);
}

// Every action the panel asks for, in one place.
export async function api(request, { tools } = {}) {
  switch (request.action) {
    case "list":
      return list(request, tools);
    case "branch":
      return branch(request, tools);
    case "detail":
      return detail(request, tools);
    case "files":
      return files(request, tools);
    case "jobs":
      return jobs(request, tools);
    case "logs":
      return logs(request, tools);
    case "change-state":
      return changeState(request, tools);
    case "reviewer":
      return reviewer(request, tools);
    case "comment":
    case "reply":
    case "resolve":
    case "reopen":
      return conversation(request, tools);
    default:
      throw Error(`Unknown request: ${request.action}`);
  }
}
