const visual = {
  scenarios: [
    'wand-sparkles',
    'Generate listings scenarios with Codex or OpenAI, then review assertions.',
  ],
  contract: [
    'file-json',
    'Import an API contract and compare operations, parameters and responses.',
  ],
  coverage: [
    'scan-search',
    'Find missing business rules and generate additional cases for review.',
  ],
  failures: [
    'search-check',
    'Inspect expected and actual values, failure evidence and suggested checks.',
  ],
  explore: [
    'monitor-check',
    'Discover accessible controls with Chromium and review generated tests.',
  ],
  heal: ['wrench', 'Review proposed replacements for failed UI locators before applying changes.'],
  flakes: ['activity', 'Identify retry recoveries, intermittent tests and persistent failures.'],
  trace: ['git-pull-request', 'Connect requirements to test outcomes and prepare defect drafts.'],
};
export function agentView({ root, config, state, disabled, launch, esc, icon, modal, notice }) {
  const reports = state.reports || [];
  const report = (s) => reports.find((r) => r.name === s.title);
  const results = (s) =>
    report(s)
      ? '<button data-inspect="' + s.id + '">Results ' + icon('arrow-up-right') + '</button>'
      : '';
  const action = (id, label) =>
    '<button class="primary" data-skill="' + id + '">' + icon('play') + label + '</button>';
  const pipeline = config.skills.find((s) => s.id === 'pipeline');
  root.innerHTML =
    '<article class="card mission"><div><span class="eyebrow">LOCAL WORKFLOW</span><h2>Run the quality pipeline</h2><p>Plan API checks, explore the UI, run a suite and investigate its results. Generated tests wait for your review.</p></div><div class="buttons">' +
    results(pipeline) +
    action('pipeline', 'Run pipeline') +
    '</div></article>' +
    config.skills
      .filter((s) => s.id !== 'pipeline')
      .map(
        (s) =>
          '<article class="card skill"><span class="skillIcon">' +
          icon(visual[s.id][0]) +
          '</span><h2>' +
          esc(s.title) +
          '</h2><p>' +
          esc(visual[s.id][1]) +
          '</p><div class="buttons">' +
          action(s.id, 'Configure') +
          results(s) +
          '<button class="icon" aria-label="View ' +
          esc(s.title) +
          ' instructions" data-instructions="' +
          s.id +
          '">' +
          icon('book-open') +
          '</button></div></article>',
      )
      .join('') +
    '<article class="card skill"><span class="skillIcon">' +
    icon('library') +
    '</span><h2>Knowledge sources</h2><p>Browse the prompts, API specification, requirements and history used by the agents.</p><div class="buttons"><button id="knowledge">View sources</button><button data-skill="review">Review cases</button></div></article>';
  root.querySelector('#knowledge').onclick = () =>
    modal(
      'Knowledge sources',
      Object.entries(config.knowledge)
        .map(
          ([key, value]) =>
            '<h3>' + esc(key) + '</h3><pre>' + esc([value].flat().join('\n')) + '</pre>',
        )
        .join(''),
    );
  for (const button of root.querySelectorAll('[data-skill]')) {
    button.disabled = disabled;
    const id = button.dataset.skill;
    button.onclick = () =>
      launch((['review', 'scenarios'].includes(id) ? 'agent:' : 'workflow:') + id);
  }
  for (const button of root.querySelectorAll('[data-instructions]')) {
    const s = config.skills.find((s) => s.id === button.dataset.instructions);
    button.onclick = () =>
      modal(s.title, '<p>' + esc(s.instructions) + '</p><pre>' + esc(s.path) + '</pre>');
  }
  for (const button of root.querySelectorAll('[data-inspect]')) {
    const s = config.skills.find((s) => s.id === button.dataset.inspect);
    button.onclick = async () => {
      try {
        const data = await fetch('/api/insights/' + s.id).then((r) => r.json());
        if (!data) throw Error('Run this workflow again to refresh the report.');
        const rows = (list, title, detail) =>
          list
            .map(
              (item) =>
                '<div class="finding"><strong>' +
                esc(title(item)) +
                '</strong><p>' +
                esc(detail(item)) +
                '</p></div>',
            )
            .join('');
        const views = {
          pipeline: () =>
            rows(
              data.stages,
              (i) => i.title + ' · ' + i.status,
              (i) => i.detail,
            ),
          coverage: () =>
            '<h3>Static requirements · ' +
            data.before.matched.length +
            ' → ' +
            data.after.matched.length +
            '</h3><p>' +
            data.added +
            ' additional cases · ' +
            data.after.unused.length +
            ' unused parameters</p>' +
            rows(
              data.after.missing,
              (i) => i.requirement,
              (i) => i.expected,
            ) +
            '<pre>' +
            esc(data.file) +
            '</pre>',
          explore: () =>
            '<p>' +
            data.tests.length +
            ' checks · review before execution</p><pre>' +
            esc(data.code) +
            '</pre>',
          contract: () =>
            '<h3>' +
            esc(data.title) +
            ' · ' +
            esc(data.version) +
            '</h3><p>' +
            data.removed.length +
            ' removed operations</p>' +
            rows(
              data.plan,
              (i) => i.operation + ' · ' + i.change,
              (i) => i.checks.join(' · '),
            ),
          failures: () =>
            '<p>' +
            esc(data.analysis || data.failures.length + ' unexpected failures') +
            '</p>' +
            rows(
              data.failures,
              (i) => i.title,
              (i) => [i.category, i.next, i.evidence, ...(i.attachments || [])].join('\n'),
            ),
          flakes: () =>
            '<p>' +
            data.tracked +
            ' tests · ' +
            data.runs +
            ' history files</p>' +
            rows(
              data.findings,
              (i) => i.title,
              (i) =>
                i.signal +
                ' · ' +
                i.executions +
                ' executions · ' +
                i.recoveries +
                ' retries recovered',
            ),
          heal: () =>
            '<p>' +
            esc(
              data.message ||
                data.changes.length + ' proposals · ' + data.unresolved + ' unresolved',
            ) +
            '</p>' +
            rows(
              data.applied || data.changes,
              (i) => i.before.route + ' · ' + i.before.role,
              (i) => i.before.name + ' → ' + i.after.name,
            ),
          trace: () =>
            rows(
              data.matrix,
              (i) => i.id + ' · ' + i.status,
              (i) => i.title + ' · ' + i.owner + ' · ' + i.tests.length + ' tests',
            ) +
            '<h3>' +
            data.defects.length +
            ' defects · ' +
            data.unmapped +
            ' unmapped tests</h3>' +
            data.defects
              .map(
                (d) =>
                  '<details><summary>' +
                  esc(d.title) +
                  '</summary><pre>' +
                  esc(d.description) +
                  '</pre>' +
                  (/^https:\/\/github\.com\//.test(d.github)
                    ? '<a class="btn" target="_blank" rel="noopener" href="' +
                      esc(d.github) +
                      '">Open GitHub draft</a>'
                    : '') +
                  '</details>',
              )
              .join(''),
        };
        const file = reports.find(
          (r) =>
            r.name ===
            {
              trace: 'Jira defect import',
              failures: 'Last unexpected failures',
              coverage: 'Scenario review',
              explore: 'Reviewed UI results',
            }[s.id],
        );
        const link = (url, title) =>
          '<a class="btn" target="_blank" rel="noopener" href="' +
          esc(url) +
          '">' +
          esc(title) +
          '</a>';
        modal(
          s.title,
          '<div class="buttons">' +
            link(report(s).url, 'Full JSON') +
            (file ? link(file.url, file.name) : '') +
            '</div><p>Latest report · ' +
            new Date(report(s).updated).toLocaleString() +
            '</p>' +
            views[s.id](),
        );
      } catch (e) {
        notice(e.message);
      }
    };
  }
}
