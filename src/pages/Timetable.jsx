// FR7 timetable with clash checks, FR8 the member's own week
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DAYS, PERIODS, api, day, short, useApi, useNarrow } from '../api.js';
import { useSession } from '../session.jsx';
import { Card, Drawer, Empty, Load, Page, colours, useConfirm } from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';

const ORDER = [1, 2, 3, 4, 'L', 5, 6, 7];

function Cell({ c, show, col, onRemove }) {
  return (
    <div className="cell" style={col[c.subject_code]} title={`${c.subject_code} ${c.subject}, ${c.section}${c.batch ? ` ${c.batch}` : ''}, ${c.faculty}, room ${c.room}`}>
      <b>{c.subject_code}{c.batch ? ` ${c.batch}` : ''}</b>
      <span>{show === 'section' ? `${c.section}` : short(c.faculty)}</span>
      <span>{c.room}</span>
      {onRemove && <button type="button" className="icon-btn x" onClick={() => onRemove(c)} aria-label={`Take ${c.subject_code} out of ${DAYS[c.day]} period ${c.period}`}><Icon name="close" /></button>}
    </div>
  );
}

// subject colours with their names, under the grid
function Legend({ cells, col }) {
  const seen = new Map(cells.map((c) => [c.subject_code, c.subject]));
  return (
    <div className="legend">{[...seen].sort().map(([code, name]) => <span key={code}><i style={col[code]} />{code} {name}</span>)}</div>
  );
}

// one day at a time on a phone
function DayList({ cells, show, col }) {
  const today = new Date().getDay();
  const [d, setD] = useState(today >= 1 && today <= 5 ? today : 1);
  return (
    <>
      <div className="seg" role="group" aria-label="Day" style={{ marginBottom: 12 }}>
        {[1, 2, 3, 4, 5].map((x) => <button type="button" key={x} aria-pressed={d === x} onClick={() => setD(x)}>{DAYS[x].slice(0, 3)}</button>)}
      </div>
      <div className="daylist">
        {[1, 2, 3, 4, 5, 6, 7].map((p) => {
          const here = cells.filter((c) => c.day === d && c.period === p);
          return (
            <div className="per" key={p}>
              <span><b>{PERIODS[p]}</b>P{p}</span>
              <div>{here.length ? here.map((c) => <Cell key={c.id} c={c} show={show} col={col} />) : <div className="gap">Free</div>}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// 5 x 7 week. `show` says what goes under the subject code: the section or the teacher.
// While a class is being placed, `options` marks every empty period as free (green) or blocked (grey).
export function Grid({ cells, show = 'faculty', onRemove, options, onPick }) {
  const narrow = useNarrow();
  const col = colours(cells.map((c) => c.subject_code));
  if (narrow && !options) return <><DayList cells={cells} show={show} col={col} /><Legend cells={cells} col={col} /></>;
  const today = new Date().getDay();
  const opt = (d, p) => options?.find((o) => o.day === d && o.period === p);
  return (
    <>
      <div className="tt-wrap">
        <table className="tt">
          <thead>
            <tr>
              <th className="day"><span className="sr">Day</span></th>
              {ORDER.map((p) => (p === 'L' ? <th key="L" className="lunch" aria-label="Lunch" /> : <th key={p}>P{p}<small>{PERIODS[p]}</small></th>))}
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5].map((d) => (
              <tr key={d} className={d === today ? 'today' : ''}>
                <th className="day" scope="row">{DAYS[d]}{d === today && <small>today</small>}</th>
                {ORDER.map((p) => {
                  if (p === 'L') return <td key="L" className="lunch">{d === 3 ? 'LUNCH' : ''}</td>;
                  const here = cells.filter((c) => c.day === d && c.period === p);
                  const o = opt(d, p);
                  return (
                    <td key={p}>
                      {here.length === 1 && <Cell c={here[0]} show={show} col={col} onRemove={onRemove} />}
                      {here.length > 1 && <div className="multi">{here.map((c) => <Cell key={c.id} c={c} show={show} col={col} onRemove={onRemove} />)}</div>}
                      {here.length === 0 && o && (o.why
                        ? <span className="slot no" title={o.why}><span className="sr">{o.why}</span></span>
                        : <button type="button" className="slot free" onClick={() => onPick(d, p, o)} aria-label={`Place on ${DAYS[d]}, period ${p}`}>+ Place</button>)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cells.length > 0 && <Legend cells={cells} col={col} />}
    </>
  );
}

function PlaceForm({ chip, slot, rooms, onDone }) {
  const fit = rooms.filter((r) => slot.o.rooms.includes(r.id));
  const [room, setRoom] = useState(fit[0]?.id || '');
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault();
    try {
      await api('/timetable/slots', { method: 'POST', body: { allocation_id: chip.id, day: slot.d, period: slot.p, room_id: room } });
      onDone(`${chip.subject_code} placed on ${DAYS[slot.d]}, period ${slot.p}, in ${fit.find((r) => r.id === +room)?.code}.`);
    } catch (ex) {
      setErr(ex.message);
    }
  };
  return (
    <form onSubmit={save}>
      <div className="summary">
        <b>{chip.subject_code} {chip.subject}</b>
        <span>{chip.section}{chip.batch ? ` ${chip.batch}` : ''} with {chip.faculty}, {DAYS[slot.d]} period {slot.p} ({PERIODS[slot.p]})</span>
      </div>
      <label htmlFor="room">Room</label>
      <select id="room" value={room} onChange={(e) => setRoom(e.target.value)}>{fit.map((r) => <option key={r.id} value={r.id}>{r.code} ({r.capacity} seats)</option>)}</select>
      <p className="hint">Only rooms that are free then and big enough are listed.</p>
      {err && <div className="flash error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="form-actions"><button className="btn" type="submit">Place class</button></div>
    </form>
  );
}

export function Timetable() {
  const { me, flash } = useSession();
  const [params, setParams] = useSearchParams();
  const by = params.get('by') === 'faculty' ? 'faculty' : 'section';
  const id = params.get('id') || '';
  const q = useApi(`/timetable?by=${by}${id ? `&id=${id}` : ''}`);
  const [chip, setChip] = useState(null);
  const [opts, setOpts] = useState(null);
  const [slot, setSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ask, confirmBox] = useConfirm();
  const hod = me.role === 'hod';
  const set = (b, i) => { setChip(null); setParams(i ? { by: b, id: i } : { by: b }); };
  // when a class is picked, ask the server which periods are free for it
  useEffect(() => {
    setOpts(null);
    if (!chip) return;
    api(`/timetable/options/${chip.id}`).then((o) => setOpts(o.options)).catch((ex) => flash(ex.message, 'error'));
  }, [chip, flash]);
  const auto = async () => {
    setBusy(true);
    try {
      const out = await api('/timetable/auto', { method: 'POST' });
      setChip(null);
      flash(out.left.length ? `${out.placed} hours placed. ${out.left.length} classes did not fit and need a period by hand.` : `${out.placed} hours placed. Every allocated hour is in the timetable.`, out.left.length ? 'warn' : 'ok');
      q.reload();
    } catch (ex) {
      flash(ex.message, 'error');
    }
    setBusy(false);
  };
  const remove = async (c) => {
    const ok = await ask({ title: 'Take this class out?', text: `${c.subject_code} ${c.section}${c.batch ? ` ${c.batch}` : ''} on ${DAYS[c.day]}, period ${c.period}. Any cover arranged for it is cancelled too.`, yes: 'Take it out' });
    if (!ok) return;
    try {
      await api(`/timetable/slots/${c.id}`, { method: 'DELETE' });
      flash(`${c.subject_code} taken out of ${DAYS[c.day]}, period ${c.period}.`);
      q.reload();
    } catch (ex) {
      flash(ex.message, 'error');
    }
  };
  return (
    <Load q={q}>
      {(d) => {
        const current = d.options[d.by].find((o) => o.id === d.id)?.label || '';
        const left = d.allocated - d.scheduled;
        return (
          <Page eyebrow="Timetable" title={current}
            sub={left ? `${d.scheduled} of ${d.allocated} hours are placed. ${left} still need a period.` : `All ${d.allocated} of ${d.allocated} hours are placed, with no clashes.`}
            actions={hod && left > 0 && <button type="button" className="btn" onClick={auto} disabled={busy}><Icon name="wand" />{busy ? 'Arranging...' : 'Arrange the rest'}</button>}>
            <Card>
              <div className="toolbar">
                <div className="seg" role="group" aria-label="Show the timetable of a">
                  <button type="button" aria-pressed={d.by === 'section'} onClick={() => set('section')}>Sections</button>
                  <button type="button" aria-pressed={d.by === 'faculty'} onClick={() => set('faculty')}>Teachers</button>
                </div>
                <select id="pick" aria-label={d.by === 'section' ? 'Section' : 'Teacher'} value={d.id || ''} onChange={(e) => set(d.by, e.target.value)}>
                  {d.options[d.by].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              {hod && d.unscheduled.length > 0 && (
                <div className="to-place">
                  <b>Still to place here</b>
                  <div className="chips" style={{ marginTop: 10 }}>
                    {d.unscheduled.map((u) => (
                      <button type="button" key={u.id} aria-pressed={chip?.id === u.id} onClick={() => setChip(chip?.id === u.id ? null : u)}>
                        {u.subject_code} {u.section}{u.batch ? ` ${u.batch}` : ''} <small>{u.left_hours} h</small>
                      </button>
                    ))}
                  </div>
                  <p>{chip ? (opts ? `Green periods are free for ${chip.subject_code}. Grey ones clash with the teacher, the class or every room.` : 'Checking the week...') : 'Pick one and the free periods turn green.'}</p>
                </div>
              )}
              {d.cells.length || chip
                ? <Grid cells={d.cells} show={d.by === 'section' ? 'faculty' : 'section'} onRemove={hod ? remove : undefined} options={chip ? opts : null} onPick={(dd, p, o) => setSlot({ d: dd, p, o })} />
                : <Empty icon="calendar" title="Nothing here yet">No classes are placed for this {d.by === 'section' ? 'section' : 'teacher'}.</Empty>}
            </Card>
            {chip && slot && (
              <Drawer title="Place a class" onClose={() => setSlot(null)}>
                <PlaceForm chip={chip} slot={slot} rooms={d.rooms} onDone={(m) => { setSlot(null); setChip(null); flash(m); q.reload(); }} />
              </Drawer>
            )}
            {confirmBox}
          </Page>
        );
      }}
    </Load>
  );
}

export function MyTimetable() {
  const q = useApi('/my-timetable');
  return (
    <Load q={q}>
      {(d) => (
        <Page eyebrow="My week" title="My timetable" sub={`${d.cells.length} periods a week. Each subject has its own colour.`}>
          <Card>{d.cells.length ? <Grid cells={d.cells} show="section" /> : <Empty icon="calendar" title="No classes yet">Your classes show here once the HOD places them.</Empty>}</Card>
          <Card title="Cover classes" note="classes you take for a colleague on leave" flush>
            {d.substitutions.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Period</th><th>Subject</th><th>Class</th><th>In place of</th></tr></thead>
                  <tbody>{d.substitutions.map((s) => (
                    <tr key={s.id}><td>{day(s.date)}</td><td>P{s.period} <small className="muted">{PERIODS[s.period]}</small></td><td>{s.subject_code}</td>
                      <td>{s.section}{s.batch ? ` ${s.batch}` : ''}, {s.room}</td><td>{s.absent}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <Empty icon="calendar">No cover classes.</Empty>}
          </Card>
        </Page>
      )}
    </Load>
  );
}
