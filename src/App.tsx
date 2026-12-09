import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './components/Icon';
import { RoomDialog } from './components/RoomDialog';
import { CinematicJourney } from './components/CinematicJourney';
import { CreateRoomPage } from './pages/CreateRoomPage';
import { PreRoomLobbyPage } from './pages/PreRoomLobbyPage';
import { WaitingRoomPage } from './pages/WaitingRoomPage';
import { SessionEndedPage } from './pages/SessionEndedPage';
import { SettingsPage } from './pages/SettingsPage';

const RoomPage = lazy(() => import('./pages/RoomPage').then(module => ({ default: module.RoomPage })));

function Brand({ home }: { home: boolean }) {
  return <a href={home ? '#top' : '/'} className="brand" aria-label="Flick2gether home"><span className="brand__seal">F<span>2</span></span><span className="brand__name">flick<span>2</span>gether</span></a>;
}

function App() {
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const navigationRef = useRef<((index: number) => void) | null>(null);
  const navigate = useCallback((path: string) => {
    window.history.pushState({}, '', path);
    setPathname(window.location.pathname);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const home = pathname === '/';
  const lobbyMatch = pathname.match(/^\/room\/([a-zA-Z0-9-]+)\/lobby$/);
  const waitingMatch = pathname.match(/^\/room\/([a-zA-Z0-9-]+)\/waiting$/);
  const endedMatch = pathname.match(/^\/room\/([a-zA-Z0-9-]+)\/ended$/);
  const roomMatch = pathname.match(/^\/room\/([a-zA-Z0-9-]+)$/);
  const isRoomPage = Boolean(roomMatch || waitingMatch || endedMatch);

  return (
    <>
      <a className="skip-link" href="#main">Skip to the experience</a>
      {!isRoomPage && <header className="site-header">
        <Brand home={home} />
        <nav className="site-nav" aria-label="Main navigation">
          {home ? <>
            <button type="button" onClick={() => navigationRef.current?.(4)}>The film</button>
            <button type="button" onClick={() => navigationRef.current?.(1)}>Inside the room</button>
            <button type="button" onClick={() => navigate('/settings')}>Settings</button>
          </> : <>
            <a href="/#the-journey">The film</a>
            <a href="/#inside-the-room">Inside the room</a>
            <button type="button" onClick={() => navigate('/settings')}>Settings</button>
          </>}
        </nav>
        <div className="site-header__ticket">
          <button className="site-header__create" type="button" onClick={() => navigate('/create')}>
            <span>YOUR NEXT SCREENING</span><strong>Create a room <Icon name="arrow" /></strong>
          </button>
          <button className="site-header__join" type="button" aria-label="Join with a room code" onClick={() => setJoinDialogOpen(true)}><Icon name="ticket" /></button>
        </div>
      </header>}
      <main id="main">
        {home ? <CinematicJourney
          onCreateRoom={() => navigate('/create')}
          onJoinRoom={() => setJoinDialogOpen(true)}
          navigationRef={navigationRef}
        /> : pathname === '/create' ? <CreateRoomPage onHome={() => navigate('/')} onEnterRoom={navigate} /> : pathname === '/settings' ? <SettingsPage onHome={() => navigate('/')} /> : lobbyMatch ? <PreRoomLobbyPage roomId={lobbyMatch[1]} onHome={() => navigate('/')} onEnterRoom={navigate} /> : waitingMatch ? <WaitingRoomPage roomId={waitingMatch[1]} onHome={() => navigate('/')} onNavigate={navigate} /> : endedMatch ? <SessionEndedPage roomId={endedMatch[1]} onHome={() => navigate('/')} onNavigate={navigate} /> : roomMatch ? <Suspense fallback={<section className="theater-entry" aria-label="Opening screening room" aria-live="polite"><span className="create-spinner" /></section>}><RoomPage roomId={roomMatch[1]} onHome={() => navigate('/')} onLobby={navigate} /></Suspense> : <section className="route-not-found"><p className="eyebrow">Flick2gether</p><h1>This scene isn’t here.</h1><button className="ticket-button ticket-button--light" type="button" onClick={() => navigate('/')}>Back to the homepage <Icon name="arrow" /></button></section>}
      </main>
      <RoomDialog
        open={joinDialogOpen}
        onClose={() => setJoinDialogOpen(false)}
        onCreateRoom={() => { setJoinDialogOpen(false); navigate('/create'); }}
        onJoinRoom={(path) => { setJoinDialogOpen(false); navigate(path); }}
      />
    </>
  );
}

export default App;
