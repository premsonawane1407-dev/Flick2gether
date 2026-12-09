import type { CSSProperties } from 'react';

type DriftWallItem = {
  image: string;
  title: string;
};

type DriftWallProps = {
  items?: DriftWallItem[];
  columns?: number;
  tileWidth?: number;
  tileHeight?: number;
  gap?: number;
  speed?: number;
  blur?: number;
};

const defaultItems: DriftWallItem[] = [
  { image: '/assets/midnight-marquee.png', title: 'The marquee' },
  { image: '/assets/midnight-marquee.png', title: 'The late show' },
  { image: '/assets/midnight-marquee.png', title: 'One more scene' },
  { image: '/assets/midnight-marquee.png', title: 'The shared screen' },
  { image: '/assets/midnight-marquee.png', title: 'After hours' },
];

/** Local, cinematic adaptation of the supplied React Bits DriftWall reference. */
export default function DriftWall({
  items = defaultItems,
  columns = 5,
  tileWidth = 250,
  tileHeight = 170,
  gap = 17,
  speed = 55,
  blur = 5,
}: DriftWallProps) {
  const safeColumns = Math.max(3, Math.min(6, columns));
  const wallStyle = {
    '--dw-columns': safeColumns,
    '--dw-tile-w': `${tileWidth}px`,
    '--dw-tile-h': `${tileHeight}px`,
    '--dw-gap': `${gap}px`,
    '--dw-blur': `${blur}px`,
  } as CSSProperties;

  return (
    <div className="drift-wall" style={wallStyle} aria-hidden="true">
      <div className="drift-wall__plane">
        {Array.from({ length: safeColumns }, (_, column) => (
          <div className="drift-wall__column" key={column}>
            <div
              className={`drift-wall__track${column % 2 === 1 ? ' drift-wall__track--reverse' : ''}`}
              style={{
                animationDuration: `${speed + column * 6}s`,
                animationDelay: `${-column * 8}s`,
              }}
            >
              {[0, 1].map((copy) => (
                <div className="drift-wall__copy" key={copy}>
                  {items.map((item, index) => (
                    <div
                      className="drift-wall__tile"
                      key={`${item.title}-${index}`}
                      style={{ backgroundImage: `url("${item.image}")` }}
                    >
                      <span className="drift-wall__tile-label">{item.title}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="drift-wall__veil" />
    </div>
  );
}
