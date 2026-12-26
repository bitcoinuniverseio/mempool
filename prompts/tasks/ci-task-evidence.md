# Explorer | Review the protected task-only CI path

STATUS: pending
OWNER: none
UPDATED: 2026-12-21T09:40:00Z
DONE: Compared head, merge and base revisions, verified document bytes and tested the offline eligibility screen against GitHub evidence. This is a review proposal only. No executable workflow or protection change.
NEXT: Qualify a trusted event and real per-context validation in isolation before implementation. Retain the full existing workflow for all application changes.
BLOCKER: No existing scoped trigger or successful matching application run. Never merge using admin privilege.
REF: https://github.com/bitcoinuniverseio/mempool/pull/206

## Decision for this revision

Leave [206](https://github.com/bitcoinuniverseio/mempool/pull/206) open. The mandatory [skip ci] suffix suppresses push and pull_request. Neither the head nor test merge had any check runs or commit statuses at inspection. The merge tree contains one added regular task, blob a1c4f5308bef31d79073a7e6e4991bd3bd52f6ed. Head and merge document SHA256 fbdcad3ca145920600550b7e7add406e6b3cb6504183cad4e53747bf137b1054. Both passed their own text and branding checks, the merge passed diff whitespace and the isolated sealed-artifact contract test. These local checks confer no GitHub status.

The [workflow at the proposal head](https://github.com/bitcoinuniverseio/mempool/blob/361944ed73ccc8f0cbe6ba363690a699b435d56e/.github/workflows/universe-ci.yml) differs from [develop](https://github.com/bitcoinuniverseio/mempool/blob/4b50264e3d5f451d1df43c979aaba4ca9bb47c24/.github/workflows/universe-ci.yml). Both define all five names and manual execution launches the whole workflow. Both use GitHub artifact storage. The alternative store in 207 and quota reporting in 196 are separate proposals. No other current workflow supplies these contexts. The 24 matching OVH runners were all busy at 09:33 UTC. Recheck group, labels, identity and headroom before admission. Never preempt in-flight runs or use fallback hosts.

[GitHub evaluation rules](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) exclude manual workflow jobs from PR check evaluation. A branch dispatch also lacks a pinned merge guarantee. [Skip instructions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs) apply to push and pull_request. [Events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) include pull_request_review on the merge ref and pull_request_target in trusted base context. Event eligibility alone does not prove check attribution. Classic protection here requires Actions app 15368 and five exact names, conversation resolution and no numerical approval minimum. No strict update requirement. Preserve all protections and owner review.

## Proposed mechanism and acceptance gates

1. Have the CI owner prove attribution on an authorized isolated fixture before rollout. Evaluate a genuine submitted review on a same-repository task PR, with the trusted validator already present in the protected base. Do not create a review to trigger a run. Require the actual PR head and current test merge parents, event delivery, check suite SHA, app ID, all five name matches and PR merge evaluation. Reject if a check binds to the base alone. A target event must never execute any PR files. No issue comment, workflow dispatch, status API, rebranding skipped jobs or dummy commit.
2. Preserve the current application workflow unchanged. Before any required job can exist, use a distinct non-required classification job. Do not create skipped jobs carrying required names on ineligible events. Reject forks, drafts, mixed or empty changes, ambiguous ancestry, missing suffix, moved refs, truncated results, renames, deletes, links, modes, workflow changes and changes outside explicitly reviewed flat task documents. Compare full Git trees of the merge against its actual base, not just a PR file list. Do not infer eligibility from a label or the suffix. Prove no task input contributes to any executable, build, application content or test selection. Preserve old proposals and prior owner state.
3. Only verified Universe OVH dedicated ephemeral isolation. No shared caches, privileged tokens, secrets, checkout of PR code, PR script execution, persistent credentials, untrusted shell interpolation or production access. Limit token to contents, pull requests, actions and checks read as needed. Fetch only verified base tools by digest. Treat task bytes as data with hard size limits. Pin workflow dependencies. Recheck all identities before reporting and before normal merge. No duplicate job names for ordinary PRs, no cancelled competitors. Test wrong-origin, race, old SHA, fork, tamper, failed and missing evidence cases.
4. Require successful prior trusted evidence for the exact same relevant inputs, toolchain, runner, lockfiles, workflow and immutable output, including run attempt and digests. No cross-branch cache trust. Require a complete successful approved workflow and fresh evidence for every named context. A missing proof is a hard failure. Reuse alone never substitutes for focused checks. If safe reuse is impossible, keep the PR blocked for the next qualified application baseline. Do not launch unrelated builds.
5. Execute the following real per-context checks on verified inputs. Fail closed on absent tools, stale artifacts, network errors, incomplete results or invalidation. Require a separately reviewed implementation and successful negative controls before enabling any producer.

|Protected job|Minimum real evidence in addition to verified baseline|
|---|---|
|Documentation gates|Changed content checks, headers, links, encoding, branding, text, original requirements and exact bytes.|
|Backend build and test|Recompute complete backend build inputs, validate matching compiled output and run focused API contract and startup tests in isolation.|
|Frontend build|Recompute frontend inputs and embedded revision provenance, verify the sealed four-locale artifact and execute targeted asset and route checks. Reject an unexplained revision mismatch.|
|Mobile and adaptive layout|Independent clean restore with digest verification and actual phone rendering of affected navigation, overflow and accessibility fixtures.|
|WebKit and Firefox|Independent clean restore, actual WebKit and Firefox checks of transaction, address and receipt fixtures, retained browser results for each engine.|

Keep existing visual matrix coverage. No green result for absent browser execution or any missing context. Integrating a CI change itself requires normal protected review and testing. Do not apply task-only classification to workflow changes.

## Recovery evidence

The application parent [run 50756563410](https://github.com/bitcoinuniverseio/mempool/actions/runs/50756563410) at 4040ad206 differs from develop only by a task. Its documentation job passed, backend and frontend were cancelled, and both browser contexts were skipped. The successful Universe CI run query returned zero at review. No qualifying artifact or completed baseline was identified. Preserve the failed and cancelled evidence. Wait for a normal successful same-input baseline or separately approved genuine targeted rebuild and a proven check producer. Re-evaluate the PR after any base movement. If the mechanism cannot be proven, retain the proposal and continue independent Explorer recovery. Do not alter 205, 206 or any other owner's branch.

## Reproducible offline rejection test

The following diagnostic has no reporting authority. It screens the pinned example, not future PRs. Use a trusted operator copy in an isolated environment with the named Git objects available. Pass the saved JSON from the read-only commits/4040ad206/check-runs API as the sole argument. Expected exit 1 with four missing successes. No execution of Markdown from a PR in CI. A successful screen is only permission to continue verification. The negative cases test mixed paths including newlines, unsafe modes, missing data, altered bytes, changed parents, missing suffix, changed baseline, cancelled, skipped, failed, pending, wrong SHA, wrong app, missing and duplicate contexts.

### scope.py

~~~python
"""Offline eligibility screen only. No dispatch, writes, check creation or approval."""
import json, subprocess, sys
from pathlib import Path
BASE = '4b50264e3d5f451d1df43c979aaba4ca9bb47c24'
HEAD = '361944ed73ccc8f0cbe6ba363690a699b435d56e'
MERGE = 'ddb0c0ff73b240e9993c49c6c25cd5e6f014a8b1'
SOURCE = '4040ad206f0f1a3cbc1bd6b53e9e2346ec0bb5aa'
TASK = b'prompts/tasks/explorer-protocol-repair-and-transfer-evidence.md'
PREVIOUS = b'prompts/tasks/explorer-bitcoinuniverse-io-product-evolution.md'
CHECKS = ('Documentation gates', 'Backend build and test', 'Frontend build',
          'Mobile and adaptive layout', 'WebKit and Firefox')
def git(*args):
    return subprocess.check_output(['git', *args])
def tree(rev):
    return {path: meta for entry in git('ls-tree','-rz',rev).split(b'\0') if entry
            for meta,path in [entry.split(b'\t',1)]}
def changed(left,right):
    return {key for key in left.keys() | right.keys() if left.get(key)!=right.get(key)}
def scope(base,head,merged,prior,parents,subject):
    return (parents == [BASE, HEAD] and subject.endswith(b'[skip ci]')
            and changed(base,merged)=={TASK} and TASK not in base
            and merged[TASK].startswith(b'100644 blob ') and merged[TASK]==head.get(TASK)
            and changed(prior,base)=={PREVIOUS}
            and all(t.get(PREVIOUS,b'').startswith(b'100644 blob ') for t in (base,prior)))
def missing(runs):
    return [name for name in CHECKS if
            [r['conclusion'] for r in runs if r['name']==name and r['app']['id']==15368
             and r['head_sha']==SOURCE] != ['success']]
if __name__=='__main__':
    data = [tree(rev) for rev in [BASE,HEAD,MERGE,SOURCE]]
    eligible = scope(*data,git('show','-s','--format=%P',MERGE).decode().split(),
                     git('show','-s','--format=%s',HEAD).rstrip())
    gaps = missing(json.loads(Path(sys.argv[1]).read_text())['check_runs'])
    print('Pinned task delta:',eligible,'Prior contexts without success:',gaps)
    if not eligible or gaps:
        sys.exit(1)
    print('Candidate only. Separate workflow, input, artifact and trust verification required.')
~~~

### scope_test.py

~~~python
from scope import *
b,h,m,p=[tree(x) for x in (BASE,HEAD,MERGE,SOURCE)]
parents=[BASE,HEAD]
s=b'docs: task [skip ci]'
def match(x=m,y=p,par=parents,msg=s):return scope(b,h,x,y,par,msg)
assert match()
for name in [b'.github/workflows/universe-ci.yml',b'frontend/package.json',b'prompts/tasks/extra.md',b'prompts/tasks/new\nfile.md',b'backend/package.json']:
    assert not match({**m,name:b'100644 blob other'})
for mode in (b'120000 blob ',b'100755 blob ',b'160000 commit ',b'100644 blob '):
    assert not match({**m,TASK:mode+b'changed'})
assert not match(b)
assert not match(par=parents[::-1])
assert not match(msg=b'docs: task')
assert not match(y={**p,b'build.yml':b'100644 blob other'})
valid=[dict(name=x,conclusion='success',head_sha=SOURCE,app={'id':15368}) for x in CHECKS]
assert not missing(valid)
for change in [dict(conclusion=x) for x in ('skipped','cancelled','failure',None)]+[dict(app={'id':0}),dict(head_sha=HEAD)]:
    assert missing([dict(valid[0],**change)]+valid[1:])==[CHECKS[0]]
assert missing(valid[1:])==[CHECKS[0]] and missing(valid+valid)==list(CHECKS)
print('13 scope negatives, 8 evidence negatives and 2 positive controls passed')
~~~
