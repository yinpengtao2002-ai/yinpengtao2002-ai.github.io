// One immutable, in-memory SQLite database per complete Circle snapshot.
// Uses BudgetData's cutoff rules and the bundled sql.js 1.13.0 asm.js runtime.
(function (global) {
  'use strict';

  const schema = `
    CREATE TABLE report_year (
      year INTEGER PRIMARY KEY NOT NULL CHECK(year BETWEEN 1 AND 9999)
    );
    CREATE TABLE project (
      id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, display_order INTEGER NOT NULL
    );
    CREATE TABLE item (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL REFERENCES project(id),
      name TEXT NOT NULL, search_key TEXT NOT NULL, display_order INTEGER NOT NULL,
      life_limit INTEGER CHECK(life_limit IS NULL OR (typeof(life_limit) = 'integer' AND life_limit >= 0))
    );
    CREATE TABLE annual_budget (
      id TEXT PRIMARY KEY NOT NULL, item_id TEXT NOT NULL REFERENCES item(id),
      year INTEGER NOT NULL, cents INTEGER NOT NULL CHECK(typeof(cents) = 'integer' AND cents >= 0),
      UNIQUE(item_id, year)
    );
    CREATE TABLE rolling_plan (
      id TEXT PRIMARY KEY NOT NULL, item_id TEXT NOT NULL REFERENCES item(id),
      year INTEGER NOT NULL, month INTEGER NOT NULL CHECK(typeof(month) = 'integer' AND month BETWEEN 1 AND 12),
      budget_cents INTEGER CHECK(budget_cents IS NULL OR (typeof(budget_cents) = 'integer' AND budget_cents >= 0)),
      forecast_cents INTEGER CHECK(forecast_cents IS NULL OR (typeof(forecast_cents) = 'integer' AND forecast_cents >= 0)),
      UNIQUE(item_id, year, month)
    );
    CREATE TABLE br (
      id TEXT PRIMARY KEY NOT NULL, item_id TEXT NOT NULL REFERENCES item(id), known_by TEXT NOT NULL,
      cents INTEGER NOT NULL CHECK(typeof(cents) = 'integer' AND cents >= 0)
    );
    CREATE TABLE br_release (
      br_id TEXT NOT NULL REFERENCES br(id), row_number INTEGER NOT NULL, released_on TEXT NOT NULL,
      cents INTEGER NOT NULL CHECK(typeof(cents) = 'integer' AND cents >= 0), PRIMARY KEY(br_id, row_number)
    );
    CREATE TABLE contract (
      id TEXT PRIMARY KEY NOT NULL, br_id TEXT NOT NULL REFERENCES br(id), signed_on TEXT NOT NULL
    );
    CREATE TABLE acceptance (
      id TEXT PRIMARY KEY NOT NULL, contract_id TEXT NOT NULL REFERENCES contract(id),
      accepted_on TEXT NOT NULL, cents INTEGER NOT NULL CHECK(typeof(cents) = 'integer' AND cents >= 0)
    );
    CREATE INDEX receipt_dates ON acceptance(accepted_on, contract_id);
    CREATE INDEX br_item ON br(item_id);
    CREATE INDEX contract_br ON contract(br_id);
    CREATE INDEX receipt_contract ON acceptance(contract_id);
  `;

  // A single bound JSON array works even when the UI selects thousands of IDs.
  // IN gives set membership, so duplicate IDs in a scope cannot multiply money.
  const selection = `
    SELECT i.id, i.name, i.project_id, i.life_limit, p.name AS project_name,
           p.display_order AS project_order, i.display_order AS item_order
    FROM item AS i JOIN project AS p ON p.id = i.project_id
    WHERE ($scope IS NULL OR i.id IN (SELECT value FROM json_each($scope)))
      AND ($word = '' OR instr(i.search_key, $word) > 0)
  `;

  const postedReceipts = `
    FROM acceptance AS r
    JOIN contract AS c ON c.id = r.contract_id
    JOIN br AS b ON b.id = c.br_id
    JOIN selected AS s ON s.id = b.item_id
    WHERE r.accepted_on BETWEEN $first AND $last AND r.accepted_on <= $asof
      AND c.signed_on <= $asof AND b.known_by <= $asof
  `;

  // Reduce receipts to one row per item BEFORE joining annual funding. This also
  // includes old BRs whose contracts actually received acceptance in this year.
  function measurements(selected, withMonth = false) {
    const monthReceipts = withMonth ? ", SUM(CASE WHEN substr(r.accepted_on, 6, 2) = $monthCode THEN r.cents ELSE 0 END) AS period_actual" : '';
    const monthAmount = withMonth ? ', COALESCE(r.period_actual, 0) AS period_actual' : '';
    return `WITH selected AS (${selected}),
      receipts AS (
        SELECT b.item_id, SUM(r.cents) AS cents, COUNT(*) AS n${monthReceipts}
        ${postedReceipts}
        GROUP BY b.item_id
      ),
      amounts AS (
        SELECT s.*, CASE WHEN NOT $historical THEN COALESCE(a.cents, 0) END AS budget, COALESCE(r.cents, 0) AS actual,
               COALESCE(r.n, 0) AS receipts${monthAmount}
        FROM selected AS s
        LEFT JOIN annual_budget AS a ON NOT $historical AND a.item_id = s.id AND a.year = $year AND a.year <= $asofYear
        LEFT JOIN receipts AS r ON r.item_id = s.id
      ) `;
  }

  const displayOrder = ' ORDER BY project_order, item_order';
  const pageSelection = selection + displayOrder + ' LIMIT $limit OFFSET $offset';
  const baseColumns = 'a.id, a.name, a.project_id, a.project_name, a.budget, a.actual, (a.budget - a.actual)';
  const itemQuery = measurements(pageSelection) + 'SELECT ' + baseColumns + ' FROM amounts AS a' + displayOrder;

  // A release is grouped once per BR before aggregating commitments for this page.
  // Each item's own approved limit stays NULL if only a parent limit was supplied.
  const brCommitments = `,
    approved AS (
      SELECT b.id, b.item_id, b.cents FROM br AS b
      JOIN selected AS s ON s.id = b.item_id WHERE b.known_by <= $asof
    ),
    released AS (
      SELECT r.br_id, SUM(r.cents) AS cents FROM br_release AS r
      JOIN approved AS b ON b.id = r.br_id WHERE r.released_on <= $asof GROUP BY r.br_id
    ),
    commitments AS (
      SELECT b.item_id, SUM(b.cents - COALESCE(r.cents, 0)) AS committed FROM approved AS b
      LEFT JOIN released AS r ON r.br_id = b.id GROUP BY b.item_id
    ) `;
  const lifeColumns = ', a.life_limit, COALESCE(c.committed, 0), (a.life_limit - COALESCE(c.committed, 0))';
  const withLife = ' FROM amounts AS a LEFT JOIN commitments AS c ON c.item_id = a.id ';
  const lifeQuery = measurements(pageSelection) + brCommitments + 'SELECT ' + baseColumns + lifeColumns + withLife + displayOrder;

  // Match the reporting model for completed, open, and future months. Joining a
  // single unique rolling row to pre-aggregated facts keeps each result at item grain.
  const periodQuery = measurements(selection, true) + brCommitments + 'SELECT ' + baseColumns + lifeColumns + `,
      CASE WHEN $period != 'future' THEN a.period_actual END AS month_actual,
      CASE WHEN $period = 'current' AND $forecastKnown THEN p.forecast_cents END AS month_forecast,
      CASE WHEN $forecastKnown THEN CASE $period
        WHEN 'current' THEN a.period_actual + p.forecast_cents
        WHEN 'future' THEN p.forecast_cents END END AS month_expected
    ` + withLife + `LEFT JOIN rolling_plan AS p
      ON p.item_id = a.id AND p.year = $year AND p.month = $month
      ORDER BY CASE WHEN $period = 'past' THEN month_actual ELSE month_expected END DESC NULLS LAST,
               project_order, item_order LIMIT $limit OFFSET $offset`;
  const totalQuery = measurements(selection) + `
    SELECT CASE WHEN NOT $historical THEN COALESCE(SUM(budget), 0) END AS budget, COALESCE(SUM(actual), 0) AS actual,
           COALESCE(SUM(receipts), 0) AS count FROM amounts
  `;
  const countQuery = 'SELECT COUNT(*) FROM (' + selection + ')';
  const yearOptionsQuery = `WITH recent AS (
      SELECT year FROM report_year WHERE year <= $asofYear ORDER BY year DESC LIMIT 4
    )
    SELECT y.year, recent.year IS NOT NULL AS is_recent
    FROM report_year AS y LEFT JOIN recent ON recent.year = y.year ORDER BY y.year
  `;

  // Compute funding and receipts separately at month grain. Coverage is per
  // field: an explicitly supplied zero counts, whereas a missing value does not.
  const rollingQuery = `WITH selected AS (${selection}),
    members AS (SELECT COUNT(*) AS size FROM selected),
    months(month) AS (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12)),
    plans AS (
      SELECT p.month, SUM(p.budget_cents) AS budget, COUNT(p.budget_cents) AS budget_count,
             SUM(p.forecast_cents) AS forecast, COUNT(p.forecast_cents) AS forecast_count
      FROM rolling_plan AS p JOIN selected AS s ON s.id = p.item_id
      WHERE NOT $historical AND p.year = $year GROUP BY p.month
    ),
    receipts AS (
      SELECT CAST(substr(r.accepted_on, 6, 2) AS INTEGER) AS month, SUM(r.cents) AS actual
      ${postedReceipts}
      GROUP BY month
    ),
    totals AS (
      SELECT m.month,
        CASE WHEN NOT $historical AND COALESCE(p.budget_count, 0) = members.size THEN COALESCE(p.budget, 0) END AS budget,
        COALESCE(r.actual, 0) AS actual,
        CASE WHEN $historical THEN NULL WHEN members.size = 0 THEN 0
             WHEN $forecastKnown = 1 AND p.forecast_count = members.size THEN p.forecast END AS forecast
      FROM months AS m CROSS JOIN members
      LEFT JOIN plans AS p ON p.month = m.month
      LEFT JOIN receipts AS r ON r.month = m.month
    )
    SELECT month, budget, actual, forecast, (actual + forecast) FROM totals ORDER BY month
  `;

  function normalized(text) {
    return String(text ?? '').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  }

  function moneyCents(value) {
    const match = typeof value === 'number' && /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
    if (!match) throw new TypeError('金额应为非负人民币元，精确至分');
    const cents = Number(match[1] + (match[2] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(cents)) throw new RangeError('金额超出安全整数分范围');
    return cents;
  }

  function yuan(cents) {
    if (!Number.isSafeInteger(cents)) throw new RangeError('汇总金额超出安全整数分范围');
    const value = cents / 100;
    if (moneyCents(Math.abs(value)) !== Math.abs(cents)) throw new RangeError('汇总金额无法按元精确返回');
    return value;
  }

  function businessDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError('日期需为 YYYY-MM-DD');
    const day = new Date(value + 'T00:00:00Z');
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw new TypeError('无效的业务日期');
    return value;
  }

  function load(db, sql, rows, values) {
    if (!Array.isArray(rows)) throw new TypeError('预算快照缺少数据集合');
    const statement = db.prepare(sql);
    try {
      rows.forEach((row, index) => statement.run(values(row, index)));
    } finally {
      statement.free();
    }
  }

  function ingest(db, snapshot) {
    const projects = new Map(snapshot.projects.map(p => [p.id, p.name]));
    const snapshotYear = Number(snapshot.asOf.slice(0, 4));
    const activePlans = rows => (rows ?? []).filter(row => row.year >= snapshotYear);
    db.run('PRAGMA foreign_keys = ON; BEGIN TRANSACTION;');
    db.run(schema);
    load(db, 'INSERT INTO report_year VALUES (?)', snapshot.years ?? [], year => {
      if (!Number.isInteger(year) || year < 1 || year > 9999) throw new TypeError('年度列表应包含有效年度');
      return [year];
    });
    load(db, 'INSERT INTO project VALUES (?, ?, ?)', snapshot.projects, (p, index) =>
      [p.id, p.name, index]);
    load(db, 'INSERT INTO item VALUES (?, ?, ?, ?, ?, ?)', snapshot.items, (i, index) =>
      [i.id, i.projectId, i.name, normalized([i.id, i.name, i.projectId, projects.get(i.projectId), i.category].join('\n')), index,
        i.brLifetimeLimit == null ? null : moneyCents(i.brLifetimeLimit)]);
    load(db, 'INSERT INTO annual_budget VALUES (?, ?, ?, ?)', activePlans(snapshot.allocations), a =>
      [a.id, a.itemId, a.year, moneyCents(a.amount)]);
    load(db, 'INSERT INTO rolling_plan VALUES (?, ?, ?, ?, ?, ?)', activePlans(snapshot.rollingMonths), row =>
      [row.id, row.itemId, row.year, row.month,
        row.budgetAmount == null ? null : moneyCents(row.budgetAmount),
        row.forecastRemaining == null ? null : moneyCents(row.forecastRemaining)]);
    const brDates = global.BudgetData.brHistoryDates(snapshot);
    load(db, 'INSERT INTO br VALUES (?, ?, ?, ?)', snapshot.brs, b =>
      [b.id, b.itemId, brDates.get(b.id), moneyCents(b.amount)]);
    const releases = snapshot.brs.flatMap(br => (br.releases ?? []).map((row, i) =>
      [br.id, i, businessDay(row.date), moneyCents(row.amount)]));
    load(db, 'INSERT INTO br_release VALUES (?, ?, ?, ?)', releases, row => row);
    load(db, 'INSERT INTO contract VALUES (?, ?, ?)', snapshot.contracts, c =>
      [c.id, c.brId, businessDay(c.signedAt)]);
    load(db, 'INSERT INTO acceptance VALUES (?, ?, ?, ?)', snapshot.acceptances, r =>
      [r.id, r.contractId, businessDay(r.date), moneyCents(r.amount)]);
    db.run('COMMIT; PRAGMA query_only = ON;');
  }

  function scopeIds(ids) {
    if (ids == null) return null;
    if (typeof ids === 'string' || typeof ids[Symbol.iterator] !== 'function') {
      throw new TypeError('itemIds 应为条目编号集合');
    }
    const distinct = [...new Set(ids)];
    if (!distinct.every(id => typeof id === 'string')) throw new TypeError('条目编号应为字符串');
    return JSON.stringify(distinct);
  }

  function nonnegativeInt(value, label) {
    if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(label + '应为非负整数');
    return value;
  }

  function reportParameters(asOf, options, snapshotYear) {
    const asOfYear = Number(asOf.slice(0, 4));
    const year = Number(options.year ?? asOfYear);
    if (!Number.isInteger(year) || year < 1 || year > 9999) throw new TypeError('报表年度无效');
    const prefix = String(year).padStart(4, '0');
    return {
      $year: year, $asofYear: asOfYear, $asof: asOf, $historical: year < snapshotYear ? 1 : 0,
      $first: prefix + '-01-01', $last: prefix + '-12-31',
      $scope: scopeIds(options.itemIds), $word: normalized(options.search)
    };
  }

  let initialized;
  async function open(snapshot) {
    if (!snapshot || snapshot.currency !== 'CNY') throw new TypeError('仅接受人民币预算快照');
    const asOf = businessDay(snapshot.asOf);
    const snapshotYear = Number(asOf.slice(0, 4));
    if (typeof global.initSqlJs !== 'function') throw new Error('本地 SQLite 引擎未加载');
    initialized ||= global.initSqlJs().catch(error => { initialized = undefined; throw error; });
    const SQL = await initialized;
    const db = new SQL.Database();
    let closed = false;
    try {
      ingest(db, snapshot);
      const sqliteVersion = db.exec('SELECT sqlite_version()')[0].values[0][0];
      const count = db.prepare(countQuery), list = db.prepare(itemQuery), total = db.prepare(totalQuery);
      const reportedYears = db.prepare(yearOptionsQuery);
      const rolling = db.prepare(rollingQuery), life = db.prepare(lifeQuery), monthlyItems = db.prepare(periodQuery);

      function execute(statement, params, consume) {
        if (closed) throw new Error('预算查询已关闭');
        try {
          statement.bind(params);
          return consume(statement);
        } finally {
          statement.reset();
        }
      }
      function yearOptions() {
        return execute(reportedYears, { $asofYear: Number(asOf.slice(0, 4)) }, stmt => {
          const years = [], recentYears = [];
          while (stmt.step()) {
            const [year, recent] = stmt.get();
            years.push(year);
            if (recent) recentYears.push(year);
          }
          return { years, recentYears, defaultYear: recentYears.at(-1) ?? null };
        });
      }
      function listItems(options = {}) {
        const requested = options.asOf == null ? asOf : businessDay(options.asOf);
        const cutoff = requested < asOf ? requested : asOf;
        const params = reportParameters(cutoff, options, snapshotYear);
        const mode = options.mode ?? (options.month == null ? 'annual' : 'month');
        if (!['annual', 'life', 'month'].includes(mode)) throw new TypeError('条目查询模式无效');
        let period, month;
        if (mode === 'month') {
          month = Number(options.month);
          if (!Number.isInteger(month) || month < 1 || month > 12) throw new TypeError('报表月份应为 1 至 12');
          const monthCode = String(month).padStart(2, '0');
          const reportMonth = params.$first.slice(0, 4) + '-' + monthCode, asOfMonth = cutoff.slice(0, 7);
          period = reportMonth < asOfMonth ? 'past' : reportMonth > asOfMonth ? 'future' : 'current';
          Object.assign(params, { $month: month, $monthCode: monthCode, $period: period, $forecastKnown: cutoff === asOf && !params.$historical ? 1 : 0 });
        }
        const offset = nonnegativeInt(options.offset ?? 0, '分页起点');
        const limit = nonnegativeInt(options.limit ?? 20, '分页大小');
        const countResult = execute(count, { $scope: params.$scope, $word: params.$word }, stmt => {
          stmt.step();
          return stmt.get()[0];
        });
        if (limit === 0 || offset >= countResult) return { total: countResult, rows: [] };
        const query = mode === 'month' ? monthlyItems : mode === 'life' ? life : list;
        const rows = execute(query, { ...params, $limit: limit, $offset: offset }, stmt => {
          const page = [];
          while (stmt.step()) {
            const [id, name, projectId, projectName, budget, actual, remaining,
              cap, committed, available, monthActual, forecast, expected] = stmt.get();
            const item = { id, name, projectId, projectName,
              annualBudget: budget == null ? null : yuan(budget), annualAccepted: yuan(actual),
              annualRemaining: remaining == null ? null : yuan(remaining) };
            if (mode !== 'annual') Object.assign(item, {
              lifeBrLimit: cap == null ? null : yuan(cap),
              lifeCommitted: yuan(committed), lifeAvailable: available == null ? null : yuan(available)
            });
            if (mode === 'month') Object.assign(item, {
              month, period, actual: monthActual == null ? null : yuan(monthActual),
              forecast: forecast == null ? null : yuan(forecast), expected: expected == null ? null : yuan(expected)
            });
            page.push(item);
          }
          return page;
        });
        return { total: countResult, rows };
      }
      function annualTotals(options = {}) {
        const params = reportParameters(asOf, {year: options.year, itemIds: options.itemIds}, snapshotYear);
        return execute(total, params, stmt => {
          stmt.step();
          const [budget, actual, acceptedCount] = stmt.get();
          return { annualBudget: budget == null ? null : yuan(budget), annualAccepted: yuan(actual),
            annualRemaining: budget == null ? null : yuan(budget - actual), annualRate: budget > 0 ? actual / budget : null, acceptedCount };
        });
      }
      function rollingYear(options = {}) {
        const requested = options.cutoff == null ? asOf : businessDay(options.cutoff);
        const cutoff = requested < asOf ? requested : asOf;
        const params = reportParameters(cutoff, {year: options.year, itemIds: options.itemIds}, snapshotYear);
        delete params.$asofYear;
        params.$forecastKnown = cutoff === asOf ? 1 : 0;
        return execute(rolling, params, stmt => {
          const months = [];
          while (stmt.step()) {
            const [month, budget, actual, forecast, expected] = stmt.get();
            months.push({ month, budget: budget === null ? null : yuan(budget), actual: yuan(actual),
              forecast: forecast === null ? null : yuan(forecast), expected: expected === null ? null : yuan(expected) });
          }
          return months;
        });
      }
      function close() {
        if (closed) return;
        closed = true;
        db.close();
      }
      return Object.freeze({ engine: 'SQLite', sqliteVersion, yearOptions, listItems, annualTotals, rollingYear, close });
    } catch (error) {
      db.close();
      throw error;
    }
  }

  global.BudgetSQL = Object.freeze({ open });
})(window);
