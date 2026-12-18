import React, { useMemo, useState } from 'react';
import { analyzeFields } from '../utils/fieldCheck';
import './FieldsView.css';

const FieldsView = ({ data }) => {
  const [onlyIssues, setOnlyIssues] = useState(true);

  const result = useMemo(() => {
    try {
      return { lists: analyzeFields(JSON.parse(data)) };
    } catch (e) {
      return { error: e.message };
    }
  }, [data]);

  if (result.error) {
    return <div className="fields-view fields-empty">Invalid JSON: {result.error}</div>;
  }

  const { lists } = result;
  if (lists.length === 0) {
    return (
      <div className="fields-view fields-empty">
        <p>No lists of records found.</p>
        <p className="fields-hint">
          Field Check looks at arrays of objects, like the results of an API call, and points out fields
          that are missing, null, or a different type in some records.
        </p>
      </div>
    );
  }

  const totalIssues = lists.reduce((n, l) => n + l.issueCount, 0);
  const shown = onlyIssues ? lists.filter((l) => l.issueCount > 0) : lists;

  return (
    <div className="fields-view">
      <div className="fields-toolbar">
        <span className="fields-summary">
          {lists.length} {lists.length === 1 ? 'list' : 'lists'} of records ·{' '}
          {totalIssues === 0 ? (
            <span className="fields-ok">all fields consistent</span>
          ) : (
            <span className="fields-warn">
              {totalIssues} {totalIssues === 1 ? 'issue' : 'issues'}
            </span>
          )}
        </span>
        <label className="fields-toggle">
          <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
          Only fields with issues
        </label>
      </div>

      <div className="fields-body">
        {shown.length === 0 && <div className="fields-hint">Every field is consistent across its records.</div>}
        {shown.map((list) => {
          const fields = onlyIssues ? list.fields.filter((f) => f.issues.length > 0) : list.fields;
          return (
            <section key={list.path} className="fields-card">
              <header className="fields-card-header">
                <span className="fields-path">{list.path}</span>
                <span className="fields-count">{list.count.toLocaleString()} records</span>
              </header>
              <table className="fields-table">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Present</th>
                    <th>Type</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((f) => (
                    <tr key={f.name} className={f.issues.length ? 'has-issue' : ''}>
                      <td className="fields-name">{f.name}</td>
                      <td className="fields-num">{Math.round((f.present / list.count) * 1000) / 10}%</td>
                      <td>{f.types.join(' | ')}</td>
                      <td>
                        {f.issues.map((issue) => (
                          <div key={issue.kind} className={`fields-issue fields-issue-${issue.kind}`}>
                            {issue.text}
                          </div>
                        ))}
                        {f.values && (
                          <div className="fields-values">
                            Only {f.values.length} values: {f.values.map((v) => JSON.stringify(v)).join(', ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default FieldsView;
