import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { Icon } from './Icon';
import PixelTransition from './react-bits/PixelTransition';
import GridMotion from './react-bits/GridMotion';
import DriftWall from './DriftWall';
import { useTicketTearSound } from '../hooks/useTicketTearSound';

const TearTicket = lazy(() => import('./react-bits/TearTicket'));

const manifestoGridItems = [
  { video: '/assets/previews/preview-01.mp4' },
  { video: '/assets/previews/preview-02.mp4' },
  { video: '/assets/previews/preview-03.mp4' },
  { video: '/assets/previews/preview-04.mp4' },
  { video: '/assets/previews/preview-05.mp4' },
  { video: '/assets/previews/library/43ii.mp4' },
  { video: '/assets/previews/library/5dpw.mp4' },
  { video: '/assets/previews/library/ahanafliman99.mp4' },
  { video: '/assets/previews/library/alexandrakytukova.mp4' },
  { video: '/assets/previews/library/bchoi3541.mp4' },
  { video: '/assets/previews/library/dalidaa00.mp4' },
  { video: '/assets/previews/library/degujohnny5.mp4' },
  { video: '/assets/previews/library/dreamlapsedimensions.mp4' },
  { video: '/assets/previews/library/genery-io.mp4' },
  { video: '/assets/previews/library/lastlighttracy83.mp4' },
  { video: '/assets/previews/library/mikeleworks.mp4' },
  { video: '/assets/previews/library/neollesilver2b.mp4' },
  { video: '/assets/previews/library/niruelangbam.mp4' },
  { video: '/assets/previews/library/ofuifffi.mp4' },
  { video: '/assets/previews/library/oneistimkai.mp4' },
  { video: '/assets/previews/library/ongoyoo.mp4' },
  { video: '/assets/previews/library/rodrigezz2008.mp4' },
  { video: '/assets/previews/library/safelsef.mp4' },
  { video: '/assets/previews/library/scrolldamage.mp4' },
  { video: '/assets/previews/library/topovyjkanal052.mp4' },
  { video: '/assets/previews/library/vagabondiary.mp4' },
  { video: '/assets/previews/library/valuable826.mp4' },
  { video: '/assets/previews/library/yogesh-v02.mp4' },
  { video: '/assets/previews/library/yy-f.mp4' },
];

gsap.registerPlugin(ScrollTrigger, useGSAP);

const clips = [
  { label: 'The marquee', detail: 'A light before the story', src: '/assets/previews/preview-01.mp4' },
  { label: 'First light', detail: 'The room settles in', src: '/assets/previews/preview-02.mp4' },
  { label: 'Between scenes', detail: 'A pause, shared', src: '/assets/previews/preview-03.mp4' },
  { label: 'Last seat', detail: 'The frame opens up', src: '/assets/previews/preview-04.mp4' },
  { label: 'After hours', detail: 'One more scene', src: '/assets/previews/preview-05.mp4' },
];

const stories = [
  { title: 'The last showing', genre: 'A midnight kind of story', year: '01', art: 'marquee', clipIndex: 0, line: 'The city stays awake for one more scene.' },
  { title: 'First light', genre: 'The room settles in', year: '02', art: 'blue', clipIndex: 1, line: 'Somewhere between the credits and the quiet.' },
  { title: 'Between scenes', genre: 'A pause, shared', year: '03', art: 'ember', clipIndex: 2, line: 'One more film. One more hour together.' },
  { title: 'Last seat', genre: 'Made for a shared screen', year: '04', art: 'silver', clipIndex: 3, line: 'A little light, in a room miles away.' },
  { title: 'After hours', genre: 'One more scene together', year: '05', art: 'blue', clipIndex: 4, line: 'Stay for the scene after the ending.' },
];

const destinations = [
  { title: 'The opening', id: 'top' },
  { title: 'Inside the room', id: 'inside-the-room' },
  { title: 'Film stories', id: 'the-journey' },
  { title: 'The ritual', id: 'how-it-works' },
  { title: 'Save a seat', id: 'begin' },
];

type NavigationRef = { current: ((index: number) => void) | null };
type JourneyProps = { onCreateRoom: () => void; onJoinRoom: () => void; navigationRef: NavigationRef };

function OpeningPanel({ onCreateRoom, onJoinRoom }: Pick<JourneyProps, 'onCreateRoom' | 'onJoinRoom'>) {
  const screenRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    void videoRef.current?.play().catch(() => undefined);
  }, []);

  return (
    <section className="journey-panel journey-panel--opening" id="top" data-section="0" aria-labelledby="opening-title">
      <div className="opening__screen" ref={screenRef}>
        <video ref={videoRef} className="opening__liquid-clip" src={clips[0].src} poster="/assets/midnight-marquee.png" muted loop autoPlay playsInline preload="auto" aria-hidden="true" tabIndex={-1} />
        <div className="opening__shade" aria-hidden="true" />
        <div className="opening__frame-label opening__frame-label--top"><span>FLICK2GETHER / PRIVATE CINEMA</span><span>ONE SCREEN — YOUR PEOPLE</span></div>
        <div className="opening__side-credit" aria-hidden="true"><span>ONE SCREEN</span><i /><span>EVERYWHERE</span></div>
        <div className="opening__left-note"><span className="opening__tiny-mark">F2</span><span>A room for your people<br />and the stories you keep.</span></div>
        <div className="opening__copy">
          <p className="eyebrow"><span className="eyebrow__line" />A private screening, wherever life finds you</p>
          <h1 id="opening-title">The film begins<br /><em>when we arrive.</em></h1>
          <p className="opening__lead">Bring everyone into the same scene. Keep the movie in front, the conversation close, and the distance out of it.</p>
          <div className="opening__actions">
            <button className="ticket-button ticket-button--light" type="button" onClick={onCreateRoom}>Create a room <Icon name="arrow" /></button>
            <button className="opening__join" type="button" onClick={onJoinRoom}>Have a room code? <span>Join here <Icon name="arrow" /></span></button>
          </div>
        </div>
        <div className="opening__facts" aria-label="Room details">
          <div><span>THE ROOM</span><strong>Private by invite</strong></div>
          <div><span>THE COMPANY</span><strong>Up to 10 seats</strong></div>
          <div><span>THE MOMENT</span><strong>One shared screen</strong></div>
        </div>
        <div className="opening__bottom-line"><span>SCROLL TO ENTER</span><span className="opening__scroll-mark"><i /><i /><i /></span><span>THE SHARED SCREEN</span></div>
      </div>
    </section>
  );
}

function StoryArtwork({ art, title, year, clip }: { art: string; title: string; year: string; clip: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        video.pause();
        return;
      }
      if (entries.some((entry) => entry.isIntersecting)) void video.play().catch(() => undefined);
      else video.pause();
    }, { rootMargin: '80px' });
    observer.observe(video);
    return () => { observer.disconnect(); video.pause(); };
  }, []);

  return (
    <div className={`story-art story-art--${art}`}>
      <video ref={videoRef} className="story-art__video" src={clip} poster="/assets/midnight-marquee.png" muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} />
      <span className="story-art__grain" aria-hidden="true" />
      <span className="story-art__top"><span>F2 / SHARED STORIES</span><span>{year}</span></span>
      <span className="story-art__shape" aria-hidden="true"><i /><i /><i /></span>
      <span className="story-art__title">{title}</span>
      <span className="story-art__bottom"><span>A STORY, TOGETHER</span><span>✳</span></span>
    </div>
  );
}

function GalleryPanel({ sectionRef, stageRef, viewportRef, trackRef, progressRef, activeStory, onCreateRoom }: {
  sectionRef: RefObject<HTMLElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  viewportRef: RefObject<HTMLDivElement | null>;
  trackRef: RefObject<HTMLDivElement | null>;
  progressRef: RefObject<HTMLSpanElement | null>;
  activeStory: number;
  onCreateRoom: () => void;
}) {
  const story = stories[activeStory];
  return (
    <section className="journey" id="the-journey" ref={sectionRef} data-section="2" aria-labelledby="gallery-title">
      <div className="journey__stage" ref={stageRef}>
        <div className="journey__copy">
          <p className="eyebrow"><span className="eyebrow__line" />A little closer, wherever you are</p>
          <h2 id="gallery-title">Some stories<br />are better <em>shared.</em></h2>
          <p className="journey__description">The lights go low. The chat gets quiet. Then the opening scene begins, together.</p>
          <div className="journey__current" aria-live="polite">
            <span className="journey__current-number">{story.year}</span>
            <span><strong>{story.title}</strong><small>{story.genre}</small></span>
          </div>
          <div className="journey__current-line"><span style={{ width: `${((activeStory + 1) / stories.length) * 100}%` }} /></div>
          <span className="journey__scroll-note">Scroll to drift through the frames</span>
          <button className="text-link text-link--dark journey__create-link" type="button" onClick={onCreateRoom}>Start your own screening <Icon name="arrow" /></button>
        </div>
        <div className="journey__viewport" ref={viewportRef}>
          <div className="journey__track" ref={trackRef}>
            {stories.map((item) => (
              <article className="gallery-film" key={item.title}>
                <PixelTransition
                  className="gallery-card__transition"
                  firstContent={<StoryArtwork art={item.art} title={item.title} year={item.year} clip={clips[item.clipIndex].src} />}
                  secondContent={<div className={`story-back story-back--${item.art}`}><span className="story-back__number">{item.year} / THE FEELING</span><span className="story-back__stamp">F2</span><span className="story-back__title">{item.line}</span><span className="story-back__genre">{item.genre}</span><span className="story-back__instruction">PRESS TO RETURN TO THE POSTER</span></div>}
                  gridSize={9} pixelColor="#e9bd78" animationStepDuration={0.36} pattern="ripple" pixelAnimation="grow" pixelShape="square" gap={2} trigger="click" aspectRatio="0.74"
                />
                <div className="gallery-film__meta"><span>{item.year} / 04 — F2 ORIGINALS</span><strong>{item.genre}</strong></div>
              </article>
            ))}
            <div className="journey__end-card"><p className="eyebrow">Your next scene</p><p>Pick a film.<br />Bring your people.</p><button className="text-link text-link--dark" type="button" onClick={onCreateRoom}>Create a room <Icon name="arrow" /></button></div>
          </div>
        </div>
        <div className="journey__progress" aria-hidden="true"><span ref={progressRef} /></div>
        <div className="journey__mobile-hint" aria-hidden="true">Swipe the posters <span>→</span></div>
      </div>
    </section>
  );
}

function PreviewPanel() {
  const [activePreview, setActivePreview] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const activeClip = clips[activePreview];
  return (
    <section className="journey-panel journey-panel--preview" id="inside-the-room" data-section="1" aria-labelledby="preview-title">
      <div className="preview__content">
        <div className="preview__heading">
          <p className="eyebrow"><span className="eyebrow__line" />A look inside the room</p>
          <h2 id="preview-title">The film stays<br /><em>front and centre.</em></h2>
          <p>A peek at the kind of room we’re building: the story gets the big screen, while your people stay close by.</p>
          <span className="preview__caption">LOCAL CLIP PREVIEW / {String(activePreview + 1).padStart(2, '0')}</span>
        </div>
        <div className="preview__assembly">
          <div className="preview__ambient" aria-hidden="true">
            <video key={`ambient-${activeClip.src}`} src={activeClip.src} muted loop autoPlay playsInline preload="auto" tabIndex={-1} />
          </div>
          <div className="preview__screen">
            <video key={activeClip.src} className="preview__video" src={activeClip.src} autoPlay muted playsInline preload="auto" poster="/assets/midnight-marquee.png" aria-label={`Local video preview: ${activeClip.label}`} onError={() => setVideoError(true)} onLoadedData={() => setVideoError(false)} onEnded={() => setActivePreview((index) => (index + 1) % clips.length)} />
            <div className="preview__screen-top"><span>FLICK2GETHER / PREVIEW REEL</span><span>LOCAL CLIP</span></div>
            {videoError && <p className="preview__error" role="status">This preview format is not supported here. Try another clip.</p>}
            <div className="preview__screen-bottom"><span>{activeClip.label}</span><span>SELECTED REEL / {activePreview + 1}</span></div>
          </div>
          <aside className="preview__room-card" aria-label="Room interface concept">
            <div className="preview__room-top"><span>INTERFACE STUDY</span><span>F2 / 01</span></div>
            <div className="preview__seats" aria-hidden="true"><i>Y</i><i>M</i><i>+</i></div>
            <strong>Everyone gets<br />a place in the story.</strong>
            <span className="preview__room-note">MOVIE FIRST / PEOPLE CLOSE</span>
          </aside>
          <div className="preview__selector" aria-label="Choose a local preview clip">
            {clips.map((clip, index) => <button key={clip.src} type="button" className={activePreview === index ? 'is-active' : ''} aria-pressed={activePreview === index} onClick={() => { setVideoError(false); setActivePreview(index); }}><span className="preview__selector-number">{String(index + 1).padStart(2, '0')}</span><span><strong>{clip.label}</strong><small>{clip.detail}</small></span><span className="preview__selector-arrow"><Icon name="arrow" /></span></button>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function RitualPanel({ onCreateRoom }: Pick<JourneyProps, 'onCreateRoom'>) {
  return (
    <section className="journey-panel journey-panel--ritual" id="how-it-works" data-section="3" aria-labelledby="ritual-title">
      <div className="ritual__content">
        <div className="ritual__intro">
          <p className="eyebrow"><span className="eyebrow__line" />A simple little ritual</p>
          <h2 id="ritual-title">Three things<br />between you<br /><em>and play.</em></h2>
          <p>Keep the setup light. Save the effort for choosing what to watch.</p>
          <button className="ticket-button ticket-button--dark" type="button" onClick={onCreateRoom}>Make tonight a screening <Icon name="arrow" /></button>
        </div>
        <ol className="ritual__steps">
          <li className="ritual__step"><span className="ritual__index">01</span><span className="ritual__line" aria-hidden="true" /><span className="ritual__symbol"><Icon name="film" /></span><span className="ritual__copy"><strong>Choose the film</strong><small>Start with a video from the host’s device.</small></span><span className="ritual__stamp">THE STORY</span></li>
          <li className="ritual__step"><span className="ritual__index">02</span><span className="ritual__line" aria-hidden="true" /><span className="ritual__symbol"><Icon name="ticket" /></span><span className="ritual__copy"><strong>Save them a seat</strong><small>Share a private room link with your people.</small></span><span className="ritual__stamp">THE INVITE</span></li>
          <li className="ritual__step"><span className="ritual__index">03</span><span className="ritual__line" aria-hidden="true" /><span className="ritual__symbol"><Icon name="play" /></span><span className="ritual__copy"><strong>Meet at the opening scene</strong><small>Playback follows the host’s room state.</small></span><span className="ritual__stamp">THE MOMENT</span></li>
        </ol>
        <p className="ritual__footnote">THE ROOM IS DESIGNED AROUND THE FILM, NOT THE MEETING.</p>
      </div>
    </section>
  );
}

function ClosingPanel({ onCreateRoom, onJoinRoom, onBackToTop }: Pick<JourneyProps, 'onCreateRoom' | 'onJoinRoom'> & { onBackToTop: () => void }) {
  const { prepare: prepareTearSound, play: playTearSound } = useTicketTearSound();
  const [ticketTorn, setTicketTorn] = useState(false);

  function handleTear() {
    playTearSound();
    setTicketTorn(true);
  }

  return (
    <section className="journey-panel journey-panel--closing" id="begin" data-section="4" aria-labelledby="closing-title">
      <DriftWall columns={5} tileWidth={248} tileHeight={166} gap={16} speed={52} blur={6} />
      <div className="closing__wash" aria-hidden="true" />
      <div className="closing__content">
        <p className="eyebrow"><span className="eyebrow__line" />Your next movie night starts here</p>
        <h2 id="closing-title" className="closing__title">Save them<br /><em>a seat.</em></h2>
        <div className="closing__ticket-shell" onPointerDownCapture={prepareTearSound} onKeyDownCapture={prepareTearSound}>
          <Suspense fallback={<div className="closing__ticket-fallback" aria-hidden="true" />}>
            <TearTicket
              className="closing__ticket"
              image="/assets/midnight-marquee.png"
              imageAlt="A glowing cinema marquee at night"
              width={850}
              height={300}
              stubSize={190}
              radius={18}
              holes={9}
              holeSize={10}
              notch={8}
              roughness={1.2}
              stretch={36}
              resistance={0.5}
              rotate={2.4}
              tilt
              tiltMax={4}
              parallax={4}
              perspective={1200}
              background="#0a0909"
              stubBackground="#100d0c"
              color="#f4eee3"
              border
              borderColor="rgba(244, 238, 226, .58)"
              onTear={handleTear}
              ariaLabel="Drag or press Enter to tear the screening ticket"
              stub={
                <div className="ticket-stub">
                  <span className="ticket-stub__prompt">TEAR TO BEGIN</span>
                  <div className="ticket-stub__code" aria-hidden="true">
                    <span className="ticket-stub__code-text">F2-2026-0724</span>
                    <span className="ticket-stub__barcode" />
                  </div>
                  <span className="ticket-stub__arrow" aria-hidden="true">↓</span>
                </div>
              }
            >
              <div className="ticket-face">
                <div className="ticket-face__top"><span>FLICK2GETHER / PRIVATE CINEMA</span><span>ADMIT ONE</span></div>
                <div className="ticket-face__middle">
                  <span className="ticket-face__seal">F<span>2</span></span>
                  <div className="ticket-face__title"><span>ONE SCREEN / YOUR PEOPLE</span><strong>A room for your<br /><em>next movie night.</em></strong></div>
                </div>
                <div className="ticket-face__bottom">
                  <div><span>THE SHOW</span><strong>Any film / Together</strong></div>
                  <div><span>THE COMPANY</span><strong>Everyone you invite</strong></div>
                  <span className="ticket-face__serial">F2 — 001 / TONIGHT</span>
                </div>
              </div>
            </TearTicket>
          </Suspense>
        </div>
        <p className="closing__lead">Send the invite. Pick the film. Find each other in the first frame.</p>
        <div className={`closing__actions${ticketTorn ? ' is-revealed' : ''}`} aria-hidden={!ticketTorn} inert={!ticketTorn}><button className="ticket-button ticket-button--light" type="button" tabIndex={ticketTorn ? 0 : -1} onClick={onCreateRoom}>Create a room <Icon name="arrow" /></button><button className="closing__join" type="button" tabIndex={ticketTorn ? 0 : -1} onClick={onJoinRoom}>I have a room code <span>Join here <Icon name="arrow" /></span></button></div>
        <div className="closing__bottom"><span>FLICK2GETHER / A ROOM FOR YOUR PEOPLE</span><button type="button" onClick={onBackToTop}>Back to the beginning ↑</button><span>© 2026 FLICK2GETHER</span></div>
      </div>
    </section>
  );
}

export function CinematicJourney({ onCreateRoom, onJoinRoom, navigationRef }: JourneyProps) {
  const storySectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<ScrollTrigger | null>(null);
  const [activeStory, setActiveStory] = useState(0);
  const [activeSection, setActiveSection] = useState(0);

  function scrollToSection(index: number) {
    const destination = destinations[Math.max(0, Math.min(destinations.length - 1, index))];
    document.getElementById(destination.id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  }

  useEffect(() => {
    navigationRef.current = scrollToSection;
    return () => { navigationRef.current = null; };
  });

  useGSAP(() => {
    const section = storySectionRef.current;
    const stage = stageRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!section || !stage || !viewport || !track) return;
    const media = gsap.matchMedia();

    media.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', () => {
      const cards = Array.from(track.querySelectorAll<HTMLElement>('.gallery-film'));
      const getDistance = () => Math.max(0, track.scrollWidth - viewport.clientWidth);
      const endDistance = () => Math.max(window.innerHeight * 2.7, getDistance() * 1.15);
      const horizontalTween = gsap.to(track, {
        x: () => -getDistance(),
        ease: 'none',
        scrollTrigger: {
          id: 'flick2gether-film-gallery',
          trigger: section,
          start: 'top top',
          end: () => `+=${endDistance()}`,
          pin: stage,
          scrub: 0.72,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onRefresh: (self) => { triggerRef.current = self; },
          onUpdate: (self) => {
            triggerRef.current = self;
            progressRef.current?.style.setProperty('transform', `scaleX(${self.progress})`);
            const next = Math.min(stories.length - 1, Math.floor(self.progress * stories.length));
            setActiveStory((current) => current === next ? current : next);
          },
          onKill: () => { triggerRef.current = null; },
        },
      });

      cards.forEach((card) => {
        gsap.fromTo(card, { y: 34, rotationY: 8, autoAlpha: 0.5 }, {
          y: 0, rotationY: 0, autoAlpha: 1, ease: 'none',
          scrollTrigger: { trigger: card, containerAnimation: horizontalTween, start: 'left 94%', end: 'center 62%', scrub: 0.5 },
        });
      });

      const resizeObserver = new ResizeObserver(() => ScrollTrigger.refresh());
      resizeObserver.observe(track);
      resizeObserver.observe(viewport);
      resizeObserver.observe(stage);
      requestAnimationFrame(() => ScrollTrigger.refresh());
      return () => { resizeObserver.disconnect(); triggerRef.current = null; };
    });

    const sectionElements = Array.from(document.querySelectorAll<HTMLElement>('[data-section]'));
    sectionElements.forEach((element, index) => {
      ScrollTrigger.create({
        trigger: element,
        start: 'top center',
        end: 'bottom center',
        onEnter: () => setActiveSection(index),
        onEnterBack: () => setActiveSection(index),
      });
    });

    let dragStart: { x: number; scrollY: number; pointerId: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      if (!triggerRef.current || event.pointerType !== 'mouse' || event.button !== 0) return;
      if (event.target instanceof Element && event.target.closest('button,a,input,video,[role="button"]')) return;
      dragStart = { x: event.clientX, scrollY: window.scrollY, pointerId: event.pointerId };
      stage.classList.add('is-dragging');
      viewport.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragStart || dragStart.pointerId !== event.pointerId) return;
      event.preventDefault();
      const trigger = triggerRef.current;
      if (!trigger) return;
      const distance = Math.max(1, trigger.end - trigger.start);
      window.scrollTo({ top: dragStart.scrollY - (event.clientX - dragStart.x) * (distance / Math.max(1, getGalleryDistance(track, viewport))), behavior: 'auto' });
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!dragStart || dragStart.pointerId !== event.pointerId) return;
      dragStart = null;
      stage.classList.remove('is-dragging');
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    };
    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove, { passive: false });
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('pointercancel', onPointerUp);

    return () => {
      media.revert();
      triggerRef.current = null;
      viewport.removeEventListener('pointerdown', onPointerDown);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerup', onPointerUp);
      viewport.removeEventListener('pointercancel', onPointerUp);
    };
  }, { scope: storySectionRef });

  function getGalleryDistance(track: HTMLDivElement, viewport: HTMLDivElement) {
    return Math.max(1, track.scrollWidth - viewport.clientWidth);
  }

  return (
    <div className="experience">
      <OpeningPanel onCreateRoom={onCreateRoom} onJoinRoom={onJoinRoom} />
      <section className="manifesto" aria-label="The promise">
        <p className="manifesto__overline">A small room for a big feeling</p>
        <div className="manifesto__line"><span>Same film.</span><span className="manifesto__asterisk">✳</span><em>Same moment.</em></div>
        <p className="manifesto__support">Different sofas. One story unfolding together.</p>
      </section>
      <div className="manifesto-grid" aria-hidden="true">
        <GridMotion
          items={manifestoGridItems}
          rows={3}
          aspectRatio={1.75}
          gap={18}
          radius={12}
          angle={-8}
          speed={14}
          parallax={0.4}
          spotlight={0.55}
          dim={0.2}
          fade={0.5}
          tileColor="#141214"
          textColor="rgba(244, 239, 232, 0.72)"
          theme="dark"
        />
      </div>
      <PreviewPanel />
      <GalleryPanel sectionRef={storySectionRef} stageRef={stageRef} viewportRef={viewportRef} trackRef={trackRef} progressRef={progressRef} activeStory={activeStory} onCreateRoom={onCreateRoom} />
      <RitualPanel onCreateRoom={onCreateRoom} />
      <ClosingPanel onCreateRoom={onCreateRoom} onJoinRoom={onJoinRoom} onBackToTop={() => scrollToSection(0)} />
      <nav className="journey__side-nav" aria-label="Page sections">
        <span className="journey__side-label">THE NIGHT</span>
        {destinations.map((destination, index) => <button key={destination.id} type="button" className={activeSection === index ? 'is-active' : ''} aria-label={`Go to ${destination.title}`} aria-current={activeSection === index ? 'location' : undefined} onClick={() => scrollToSection(index)}><span>{String(index + 1).padStart(2, '0')}</span><i aria-hidden="true" /></button>)}
      </nav>
    </div>
  );
}
