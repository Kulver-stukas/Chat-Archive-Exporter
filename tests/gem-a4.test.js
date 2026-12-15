'use strict';
// Input integrity only. Product acceptance requires the two independent runs in the matrix.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const root = join(__dirname, 'fixtures', 'gem-a4');
const zip = join(root, 'CAE-GEM-A4.zip');
const html = join(root, 'Gemini-Deep-Research.html');
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const json = path => JSON.parse(readFileSync(path, 'utf8'));

// Never extract an unpinned bundle or run a verifier provided by an arbitrary input.
assert.equal(sha(zip), 'f7c6483ab8e0c7bdb90213ef5fabfd09262fbbddd0354c88812591ef29e22f9a');
assert.equal(sha(html), '1deaff8828afe3e99aaf14dba012cedf135e525e21b4a1b9f4085657a694d185');
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const dir = mkdtempSync(join(tmpdir(), 'cae-gem-a4-'));
try {
  execFileSync(python, ['-I', '-m', 'zipfile', '-e', zip, dir]);
  const verify = join(dir, 'verify.py');
  assert.equal(sha(verify), '28921c27dee549a8fc6f2867cfcd9926478bcf05f9cc42506115ac85eccbb51a');
  execFileSync(python, ['-I', verify, html], { stdio: 'inherit' });
  const report = json(join(dir, 'report.json'));
  const surfaces = json(join(root, 'surfaces.json'));
  const { evidence, control } = surfaces;
  assert.equal(surfaces.case, report.case);
  assert.equal(report.providerObjectId, null);
  assert.equal(report.providerRevision, null);
  assert.equal(evidence.kind, 'screen-observations');
  assert.equal(evidence.owner.process.displayedSteps, 43);
  assert.equal(evidence.owner.sources.displayedTotal, json(join(dir, 'sources.json')).length);
  assert.equal(evidence.share.sources, 'not-visible-at-captured-end');
  assert.equal(evidence.share.process, 'not-visible-at-captured-end');
  assert.equal(evidence.sameProviderRevision, 'unknown');
  assert.equal(evidence.sameProviderIdentity, 'unknown');

  // Ensure the negative control really collides on local identity and differs on authority.
  assert.equal(control.kind, 'synthetic');
  assert.equal(control.commonBody, 'report.json');
  assert.notEqual(control.owner.scope, control.share.scope);
  assert.deepEqual(control.runs, [['owner', 'share', 'owner'], ['share', 'owner', 'share']]);
  for (const [a, b] of [['owner', 'share'], ['share', 'owner']]) {
    assert.equal(control[a].child.id, control.localChildId);
    const exclusive = control.expected[a + 'Only'];
    assert.deepEqual(exclusive, [control[a].child.marker, control[a].child.label,
      control[a].companion, control[a].revisionEvidence].filter(Boolean));
    for (const tag of exclusive) {
      assert.ok(!JSON.stringify(control[b]).includes(tag));
      assert.ok(!JSON.stringify(report).includes(tag));
    }
  }
  console.log('PASS GEM-A4 fixture and isolation inputs only');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
