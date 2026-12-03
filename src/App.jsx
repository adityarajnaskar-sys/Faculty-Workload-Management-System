// All page paths. The API checks the role again on every call, so a wrong role only sees "not allowed".
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useSession } from './session.jsx';
import { Shell } from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import { Dashboard, MyWeek } from './pages/Dashboard.jsx';
import Faculty from './pages/Faculty.jsx';
import Subjects from './pages/Subjects.jsx';
import Allocation from './pages/Allocation.jsx';
import { Approval, MyWorkload } from './pages/Workload.jsx';
import { MyTimetable, Timetable } from './pages/Timetable.jsx';
import { LeaveDetail, LeavePage } from './pages/Leave.jsx';
import Alerts from './pages/Alerts.jsx';

function Home() {
  const { me } = useSession();
  return me.role === 'faculty' ? <MyWeek /> : <Dashboard />;
}
function LeaveP() {
  const { id } = useParams();
  return <LeaveDetail key={id} id={id} />;
}

const pages = [
  ['/', <Home />], ['/alerts', <Alerts />], ['/faculty', <Faculty />], ['/subjects', <Subjects />],
  ['/allocation', <Allocation />], ['/workload', <Approval />], ['/timetable', <Timetable />],
  ['/my-timetable', <MyTimetable />], ['/my-workload', <MyWorkload />], ['/leave', <LeavePage />], ['/leave/:id', <LeaveP />],
];

export default function App() {
  const { me } = useSession();
  if (me === undefined) return null; // still asking the server who is signed in
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {pages.map(([path, el]) => <Route key={path} path={path} element={<Shell>{el}</Shell>} />)}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
