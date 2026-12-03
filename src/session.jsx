// Who is signed in, the unread alert count, the term and its workload state, and the short message (toast) after an action.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);

export function SessionProvider({ children }) {
  const [me, setMe] = useState(undefined); // undefined = still asking the server
  const [unread, setUnread] = useState(0);
  const [msg, setMsg] = useState(null);
  const [term, setTerm] = useState(null);

  const refresh = useCallback(() => api('/me')
    .then((d) => { setMe(d.user); setUnread(d.unread); setTerm(d.term); })
    .catch(() => setMe(null)), []);
  useEffect(() => { refresh(); }, [refresh]);

  // a message belongs to one page path and disappears when the user moves on
  const flash = useCallback((text, type = 'ok', more = null) => setMsg({ text, type, more, path: window.location.pathname, id: Date.now() }), []);
  const clearMsg = useCallback(() => setMsg(null), []);

  const logout = useCallback(async () => {
    await api('/logout', { method: 'POST' });
    setMe(null);
  }, []);

  return <Ctx.Provider value={{ me, setMe, unread, setUnread, term, refresh, msg, flash, clearMsg, logout }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
