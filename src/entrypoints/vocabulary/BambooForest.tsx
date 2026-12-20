import React from 'react';

interface StalkProps {
  x: number;
  width: number;
  /** Where the first joint sits, so neighbouring stalks do not line up. */
  offset: number;
  lean: number;
  fill: string;
  joint: string;
}

const HEIGHT = 1000;

/** A culm: straight internodes that flare a little at every joint. */
function Stalk({ x, width, offset, lean, fill, joint }: StalkProps) {
  const half = width / 2;
  const flare = width * 0.09;
  const joints: number[] = [];
  // Internodes get longer towards the top of the plant
  for (let y = HEIGHT + offset, length = width * 4; y > -200; y -= length) {
    joints.push(y);
    length = Math.min(length * 1.07, width * 8);
  }
  return (
    <g transform={`translate(${x} 0) rotate(${lean} 0 ${HEIGHT})`}>
      {joints.slice(0, -1).map((bottom, i) => {
        const top = joints[i + 1] ?? 0;
        const middle = (top + bottom) / 2;
        return (
          <g key={bottom}>
            <path
              fill={fill}
              d={`M${-half - flare} ${bottom - 2}Q${-half} ${middle} ${-half - flare} ${top + 2}H${half + flare}Q${half} ${middle} ${half + flare} ${bottom - 2}Z`}
            />
            <rect
              x={-half - flare * 1.6}
              y={top - 2}
              width={width + flare * 3.2}
              height={4}
              rx={2}
              fill={joint}
            />
          </g>
        );
      })}
    </g>
  );
}

const LEAF = 'M0 0C14-9 52-13 96 0C56 9 18 8 0 0Z';

interface LeavesProps {
  x: number;
  y: number;
  scale: number;
  angles: number[];
  fill: string;
}

/** Bamboo leaves fan out from one point and hang down. */
function Leaves({ x, y, scale, angles, fill }: LeavesProps) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill={fill}>
      {angles.map((angle, i) => (
        <path key={angle} d={LEAF} transform={`rotate(${angle}) scale(${1 - (i % 3) * 0.14})`} />
      ))}
    </g>
  );
}

const FAR: StalkProps[] = [90, 210, 290, 430, 560, 640, 790, 905, 1010, 1130, 1260, 1345].map(
  (x, i) => ({
    x,
    width: 9 + (i % 3) * 3,
    offset: (i * 37) % 70,
    lean: ((i % 5) - 2) * 0.7,
    fill: '#dbe8d8',
    joint: '#c9dbc6',
  }),
);

const MIDDLE: StalkProps[] = [30, 150, 372, 720, 980, 1190, 1405].map((x, i) => ({
  x,
  width: 15 + (i % 2) * 5,
  offset: (i * 53) % 90,
  lean: ((i % 3) - 1) * 0.9,
  fill: '#c3d9bd',
  joint: '#abc8a4',
}));

/** Decorative misty backdrop, darkest at the screen edges so the content stays readable. */
export function BambooForest() {
  return (
    <div className="forest" aria-hidden="true">
      <svg className="forest-back" viewBox="0 0 1440 1000" preserveAspectRatio="xMidYMax slice">
        {FAR.map((stalk) => (
          <Stalk key={stalk.x} {...stalk} />
        ))}
        {MIDDLE.map((stalk) => (
          <Stalk key={stalk.x} {...stalk} />
        ))}
      </svg>
      <div className="forest-mist" />
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className={`forest-edge forest-edge-${side}`}>
          <svg className="forest-culms" viewBox="0 0 150 1000" preserveAspectRatio="xMinYMax slice">
            <Stalk x={78} width={17} offset={64} lean={1.2} fill="#7fae6c" joint="#5f9150" />
            <Stalk x={24} width={30} offset={20} lean={-0.6} fill="#4f8a45" joint="#356a33" />
          </svg>
          <svg className="forest-leaves" viewBox="0 0 260 260">
            <Leaves x={30} y={10} scale={1.5} angles={[18, 42, 66, 92]} fill="#3f7a3a" />
            <Leaves x={92} y={4} scale={1.15} angles={[10, 34, 60, 84]} fill="#6ba257" />
          </svg>
          <svg className="forest-leaves forest-leaves-low" viewBox="0 0 260 260">
            <Leaves x={20} y={20} scale={1.1} angles={[8, 30, 58]} fill="#5b9549" />
          </svg>
        </div>
      ))}
    </div>
  );
}
