// FR11 alerts: leave decisions, cover classes, workload steps and overloads, newest first
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi, when } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Empty, Load, Page, Tag } from '../components/Layout.jsx';

export default function Alerts() {
  const { setUnread, unread } = useSession();
  const q = useApi('/alerts');
  // opening the page marks everything read (the list still shows what was new)
  useEffect(() => {
    if (q.data && unread) api('/alerts/read', { method: 'POST' }).then(() => setUnread(0)).catch(() => {});
  }, [q.data, unread, setUnread]);
  return (
    <Load q={q}>
      {(d) => (
        <Page title="Alerts" sub="Leave decisions, cover classes, workload steps and overloads.">
          <Card>
            {d.alerts.length ? (
              <ul className="list">
                {d.alerts.map((a) => (
                  <li key={a.id} className={a.is_read ? '' : 'unread'}>
                    <Tag kind={a.kind === 'Overload' ? 'bad' : a.kind === 'Leave' ? 'wait' : 'info'}>{a.kind}</Tag>{' '}
                    {a.link ? <Link to={a.link}>{a.text}</Link> : a.text}
                    <span className="cell-sub">{when(a.created_at)}{!a.is_read && ', new'}</span>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="bell" title="All quiet">Alerts about your subjects, leave and cover classes will show here.</Empty>}
          </Card>
        </Page>
      )}
    </Load>
  );
}
