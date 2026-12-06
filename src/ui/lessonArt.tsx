import type { ReactNode } from 'react';
import { bridge } from '../game/bridge';
import { animalSpriteDataUri } from '../game/sprites';
import { ObjectIcon } from './icons';

/**
 * The pictures in a station activity (src/lessons.ts, LessonDef.art).
 *
 * An art reference is one of three kinds:
 *   a:<animal id>   the animal's own sprite, as the journal draws it
 *   o:<object id>   a habitat object (or a sprite shape) as the build menu draws it
 *   g:<glyph>       one of the small pictures below, for ideas no sprite shows:
 *                   warmer and colder, rain, the moon, a trail, a food web,
 *                   and the prints the track plate is about
 *
 * Every glyph is drawn on the same 48 by 48 grid in the same few colors, so a
 * row of choices reads as one set whichever kinds it mixes.
 */
export function LessonArt({ art, size = 56 }: { art?: string; size?: number }) {
	if (!art) return null;
	const data = bridge.shared.data;
	const [kind, id] = [art.slice(0, 1), art.slice(2)];
	if (kind === 'a') {
		const animal = data?.animals.find((a) => a.id === id);
		if (!animal) return null;
		return (
			<img
				className="lesson-art-img"
				src={animalSpriteDataUri(animal.id, animal.kind)}
				width={size}
				height={size}
				alt=""
				aria-hidden="true"
			/>
		);
	}
	if (kind === 'o') {
		const obj = data?.habitatObjects?.find((o) => o.id === id);
		return <ObjectIcon shape={obj?.shape || id} size={size} className="lesson-art-img" />;
	}
	const draw = GLYPHS[id];
	if (!draw) return null;
	return (
		<svg
			className="lesson-art-img"
			viewBox="0 0 48 48"
			width={size}
			height={size}
			aria-hidden="true"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			{draw()}
		</svg>
	);
}

/** Whether a reference names a glyph that exists (for tests). */
export const hasGlyph = (name: string) => name in GLYPHS;

const SUN = '#f2b84b';
const WATER = '#4f9bd1';
const LEAF = '#6aa35a';
const LEAF_DARK = '#4c7f3f';
const EARTH = '#9a6b44';
const SAND = '#e3c48f';
const RED = '#d9604c';
const STONE = '#9a9690';
const CLOUD = '#eef2f5';
const INK = '#4a3d30';

const thermo = (fill: string, level: number) => (
	<>
		<rect x="19" y="6" width="10" height="30" rx="5" fill="#fbf7ee" stroke={INK} strokeWidth="2" />
		<rect x="22" y={36 - level} width="4" height={level} fill={fill} />
		<circle cx="24" cy="37" r="7" fill={fill} stroke={INK} strokeWidth="2" />
		{[14, 20, 26].map((y) => (
			<line key={y} x1="31" y1={y} x2="35" y2={y} stroke={INK} strokeWidth="1.5" />
		))}
	</>
);

const cloud = (fill = CLOUD, stroke = '#9fb3c4', dy = 0) => (
	<g transform={`translate(0 ${dy})`}>
		<path d="M13 30 a7 7 0 0 1 1-14 a9 9 0 0 1 17-2 a7 7 0 0 1 4 16 z" fill={fill} stroke={stroke} strokeWidth="2" />
	</g>
);

const drop = (fill: string, x = 24, y = 8, s = 1) => (
	<path
		d={`M${x} ${y} C${x + 9 * s} ${y + 13 * s} ${x + 11 * s} ${y + 18 * s} ${x + 11 * s} ${y + 21 * s} a${11 * s} ${11 * s} 0 0 1 ${-22 * s} 0 C${x - 11 * s} ${y + 18 * s} ${x - 9 * s} ${y + 13 * s} ${x} ${y} z`}
		fill={fill}
		stroke={INK}
		strokeOpacity="0.35"
		strokeWidth="1.5"
	/>
);

const ground = (fill = EARTH) => <rect x="4" y="34" width="40" height="10" rx="4" fill={fill} />;

const arrow = (up: boolean, color = '#6f9cc4') => (
	<path
		d={up ? 'M24 6 L38 22 H29 V42 H19 V22 H10 Z' : 'M24 42 L38 26 H29 V6 H19 V26 H10 Z'}
		fill={color}
		stroke={INK}
		strokeOpacity="0.3"
		strokeWidth="1.5"
	/>
);

/** Tracks pressed into mud: a square of wet earth with the print darker in it. */
const MUD = '#c9a77c';
const PRESS = '#5b4330';
const mud = (body: ReactNode) => (
	<>
		<rect x="2" y="2" width="44" height="44" rx="10" fill={MUD} />
		<circle cx="9" cy="40" r="1.2" fill={PRESS} opacity="0.25" />
		<circle cx="40" cy="8" r="1.2" fill={PRESS} opacity="0.25" />
		<g fill={PRESS}>{body}</g>
	</>
);
const toe = (x: number, y: number, rx = 3, ry = 4, r = 0) => (
	<ellipse key={`${x},${y}`} cx={x} cy={y} rx={rx} ry={ry} transform={r ? `rotate(${r} ${x} ${y})` : undefined} />
);

const PRINT_GLYPHS: Record<string, () => ReactNode> = {
	// A cat: four toes round a wide pad with three lobes behind, and no claw marks.
	'print-cat': () =>
		mud(
			<>
				<path d="M14 31 q0 -8 10 -8 q10 0 10 8 q0 6 -3.5 7 q-2.5 0.5 -3.5 -1.5 q-3 3 -6 0 q-1 2 -3.5 1.5 q-3.5 -1 -3.5 -7 z" />
				{toe(13, 20, 3.2, 4.2, -20)}
				{toe(20, 14.5, 3.2, 4.4)}
				{toe(28, 14.5, 3.2, 4.4)}
				{toe(35, 20, 3.2, 4.2, 20)}
			</>,
		),
	// A dog or fox: four toes, and a claw mark in front of each one.
	'print-claws': () =>
		mud(
			<>
				<path d="M17 32 q7 -9 14 0 q2 6 -7 7 q-9 -1 -7 -7 z" />
				{toe(16, 23, 2.8, 3.8, -15)}
				{toe(21, 17, 2.8, 4)}
				{toe(27, 17, 2.8, 4)}
				{toe(32, 23, 2.8, 3.8, 15)}
				<circle cx="14" cy="17" r="1.3" />
				<circle cx="20.5" cy="10.5" r="1.3" />
				<circle cx="27.5" cy="10.5" r="1.3" />
				<circle cx="34" cy="17" r="1.3" />
			</>,
		),
	// A raccoon: five long toes spread from a small palm, like a hand.
	'print-raccoon': () =>
		mud(
			<>
				<path d="M15 30 q9 -8 18 0 q1 8 -9 9 q-10 -1 -9 -9 z" />
				<g stroke={PRESS} strokeWidth="3.6" strokeLinecap="round">
					<line x1="16" y1="28" x2="9" y2="20" />
					<line x1="20" y1="25" x2="16" y2="12" />
					<line x1="24" y1="24" x2="24" y2="9" />
					<line x1="28" y1="25" x2="32" y2="12" />
					<line x1="32" y1="28" x2="39" y2="20" />
				</g>
			</>,
		),
	// A bear: five toes in a row over a broad pad, the claws marked in front.
	'print-bear': () =>
		mud(
			<>
				<path d="M9 30 q15 -6 30 0 q1 8 -15 10 q-16 -2 -15 -10 z" />
				{toe(10, 21, 2.8, 3.6, -15)}
				{toe(16.5, 18, 3, 3.8)}
				{toe(24, 17, 3, 3.8)}
				{toe(31.5, 18, 3, 3.8)}
				{toe(38, 21, 2.8, 3.6, 15)}
				{[9, 16, 24, 32, 39].map((x, i) => (
					<circle key={x} cx={x} cy={[14, 11, 10, 11, 14][i]} r="1.3" />
				))}
			</>,
		),
	// A bounding trail: two groups of four, the long back feet landing ahead.
	'trail-bound': () =>
		mud(
			<>
				{[6, 26].map((y) => (
					<g key={y}>
						{toe(18, y + 4, 2.6, 4.5)}
						{toe(30, y + 4, 2.6, 4.5)}
						{toe(21, y + 13, 1.8, 2.4)}
						{toe(27, y + 13, 1.8, 2.4)}
					</g>
				))}
			</>,
		),
	// A walking trail: one print after another, left and right.
	'trail-walk': () =>
		mud(
			<>
				{toe(18, 39, 3.6, 4.4)}
				{toe(30, 30, 3.6, 4.4)}
				{toe(18, 21, 3.6, 4.4)}
				{toe(30, 12, 3.6, 4.4)}
			</>,
		),
	// A frog: two long, splayed back feet and two small front ones.
	'print-frog': () =>
		mud(
			<>
				<g stroke={PRESS} strokeWidth="2.2" strokeLinecap="round" fill="none">
					<path d="M18 32 L9 16 M18 32 L13 13 M18 32 L18 12 M18 32 L22 15" />
					<path d="M30 32 L39 16 M30 32 L35 13 M30 32 L30 12 M30 32 L26 15" />
				</g>
				{toe(18, 33, 2.4, 3)}
				{toe(30, 33, 2.4, 3)}
				<circle cx="20" cy="41" r="2" />
				<circle cx="28" cy="41" r="2" />
			</>,
		),
};

/** A numbered disc, for groups that are steps in an order. */
const step = (n: number) => () => (
	<>
		<circle cx="24" cy="24" r="18" fill="#fbf7ee" stroke={INK} strokeWidth="2.5" />
		<text x="24" y="31" textAnchor="middle" fontSize="20" fontWeight="800" fill={INK} fontFamily="sans-serif">
			{n}
		</text>
	</>
);

const GLYPHS: Record<string, () => ReactNode> = {
	...PRINT_GLYPHS,
	n1: step(1),
	n2: step(2),
	n3: step(3),
	n4: step(4),
	sun: () => (
		<>
			{Array.from({ length: 8 }, (_, i) => {
				const a = (i * Math.PI) / 4;
				return (
					<line
						key={i}
						x1={24 + Math.cos(a) * 14}
						y1={24 + Math.sin(a) * 14}
						x2={24 + Math.cos(a) * 20}
						y2={24 + Math.sin(a) * 20}
						stroke={SUN}
						strokeWidth="3.5"
					/>
				);
			})}
			<circle cx="24" cy="24" r="10" fill={SUN} stroke="#d99a2b" strokeWidth="2" />
		</>
	),
	moon: () => (
		<>
			<path d="M30 8 a16 16 0 1 0 10 26 a13 13 0 1 1 -10 -26 z" fill="#f1d98a" stroke="#c9a94e" strokeWidth="2" />
			<path d="M38 9 l1.5 3 3 1.5 -3 1.5 -1.5 3 -1.5 -3 -3 -1.5 3 -1.5 z" fill="#f1d98a" />
			<circle cx="42" cy="24" r="1.6" fill="#f1d98a" />
		</>
	),
	cloud: () => cloud(),
	rain: () => (
		<>
			{cloud(CLOUD, '#9fb3c4', -6)}
			{[16, 24, 32].map((x) => (
				<line key={x} x1={x} y1="30" x2={x - 3} y2="40" stroke={WATER} strokeWidth="3" />
			))}
		</>
	),
	storm: () => (
		<>
			{cloud('#a7b1bb', '#6f7b87', -6)}
			<path d="M25 24 L18 35 H24 L21 44 L31 31 H25 L28 24 Z" fill={SUN} stroke="#b98420" strokeWidth="1.5" />
		</>
	),
	wind: () => (
		<>
			<path d="M6 16 H30 a5 5 0 1 0 -5 -5" fill="none" stroke="#7fa9c0" strokeWidth="3.5" />
			<path d="M6 26 H38 a5 5 0 1 1 -5 5" fill="none" stroke="#7fa9c0" strokeWidth="3.5" />
			<path d="M6 36 H22" fill="none" stroke="#7fa9c0" strokeWidth="3.5" />
		</>
	),
	snow: () => (
		<g stroke="#6fa6d0" strokeWidth="3.5">
			{[0, 60, 120].map((r) => (
				<g key={r} transform={`rotate(${r} 24 24)`}>
					<line x1="24" y1="6" x2="24" y2="42" />
					<path d="M19 10 L24 15 L29 10 M19 38 L24 33 L29 38" fill="none" />
				</g>
			))}
		</g>
	),
	drop: () => drop(WATER, 24, 6, 1.4),
	'drop-dirty': () => (
		<>
			{drop('#9a8a5c', 24, 6, 1.4)}
			{[
				[20, 30],
				[28, 34],
				[24, 25],
				[19, 37],
			].map(([x, y]) => (
				<circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill="#5e5236" />
			))}
		</>
	),
	'drop-red': () => drop(RED, 24, 6, 1.4),
	vapor: () => (
		<>
			<ellipse cx="24" cy="40" rx="18" ry="5" fill={WATER} />
			{[14, 24, 34].map((x) => (
				<path key={x} d={`M${x} 32 c-4 -4 4 -6 0 -10 c-4 -4 4 -6 0 -10`} fill="none" stroke="#9fc3dc" strokeWidth="3" />
			))}
		</>
	),
	soak: () => (
		<>
			<rect x="4" y="22" width="40" height="22" rx="4" fill={EARTH} />
			<rect x="4" y="18" width="40" height="6" rx="3" fill={LEAF} />
			{drop(WATER, 16, 26, 0.45)}
			{drop(WATER, 30, 31, 0.45)}
			{drop(WATER, 23, 36, 0.35)}
		</>
	),
	spring: () => (
		<>
			<rect x="4" y="26" width="40" height="18" rx="4" fill={EARTH} />
			<path d="M24 44 V30" stroke={WATER} strokeWidth="4" />
			{drop(WATER, 24, 4, 0.75)}
			<path d="M10 26 q14 -6 28 0" fill="none" stroke={WATER} strokeWidth="3" />
		</>
	),
	wave: () => (
		<>
			<path d="M4 20 q5 -6 10 0 t10 0 t10 0 t10 0" fill="none" stroke={WATER} strokeWidth="4" />
			<path d="M4 32 q5 -6 10 0 t10 0 t10 0 t10 0" fill="none" stroke="#7fb8de" strokeWidth="4" />
		</>
	),
	river: () => (
		<>
			<rect x="4" y="4" width="40" height="40" rx="8" fill="#b9d89b" />
			<path d="M12 4 C30 14 10 26 26 34 S36 44 36 44" fill="none" stroke={WATER} strokeWidth="7" />
		</>
	),
	hot: () => thermo(RED, 24),
	cold: () => thermo('#5d9fd6', 6),
	mild: () => thermo('#e9a33f', 14),
	equal: () => (
		<>
			<rect x="10" y="15" width="28" height="6" rx="3" fill={STONE} />
			<rect x="10" y="27" width="28" height="6" rx="3" fill={STONE} />
		</>
	),
	no: () => <path d="M13 13 L35 35 M35 13 L13 35" stroke="#c9705f" strokeWidth="6" />,
	yes: () => <path d="M10 25 L20 35 L38 13" fill="none" stroke={LEAF} strokeWidth="6" />,
	question: () => (
		<>
			<path d="M16 17 a8 8 0 1 1 12 7 c-3 2 -4 4 -4 8" fill="none" stroke="#8a74b8" strokeWidth="5" />
			<circle cx="24" cy="40" r="3" fill="#8a74b8" />
		</>
	),
	up: () => arrow(true),
	down: () => arrow(false),
	summit: () => (
		<>
			<path d="M4 42 L20 14 L28 26 L32 20 L44 42 Z" fill={STONE} stroke={INK} strokeOpacity="0.35" strokeWidth="1.5" />
			<path d="M15 23 L20 14 L25 22 L22 21 L19 24 Z" fill="#fff" />
			<line x1="20" y1="14" x2="20" y2="4" stroke={INK} strokeWidth="2" />
			<path d="M20 4 L29 7 L20 10 Z" fill={RED} />
		</>
	),
	clock: () => (
		<>
			<circle cx="24" cy="24" r="17" fill="#fbf7ee" stroke={INK} strokeWidth="2.5" />
			<path d="M24 13 V24 L32 28" fill="none" stroke={INK} strokeWidth="3" />
		</>
	),
	sprout: () => (
		<>
			<ellipse cx="24" cy="40" rx="15" ry="5" fill={EARTH} />
			<path d="M24 39 V22" stroke={LEAF_DARK} strokeWidth="3" />
			<path d="M24 26 C14 26 10 18 12 12 C20 12 24 18 24 26 Z" fill={LEAF} />
			<path d="M24 22 C32 22 37 15 36 9 C28 9 24 14 24 22 Z" fill={LEAF} />
		</>
	),
	sapling: () => (
		<>
			<ellipse cx="24" cy="42" rx="12" ry="3" fill={EARTH} opacity="0.5" />
			<rect x="22" y="22" width="4" height="20" rx="2" fill={EARTH} />
			<circle cx="24" cy="18" r="10" fill={LEAF} />
			<circle cx="18" cy="22" r="6" fill={LEAF_DARK} />
		</>
	),
	treetop: () => (
		<>
			<circle cx="14" cy="26" r="10" fill={LEAF_DARK} />
			<circle cx="34" cy="26" r="10" fill={LEAF_DARK} />
			<circle cx="24" cy="18" r="13" fill={LEAF} />
			<path d="M8 40 H40" stroke={EARTH} strokeWidth="3" strokeDasharray="2 5" />
		</>
	),
	soil: () => (
		<>
			<rect x="4" y="10" width="40" height="10" rx="3" fill="#7a5235" />
			<rect x="4" y="20" width="40" height="12" fill={EARTH} />
			<rect x="4" y="32" width="40" height="10" rx="3" fill="#b88a5c" />
			<path d="M10 26 c4 -4 8 4 12 0 s8 4 12 0" fill="none" stroke="#e59a9a" strokeWidth="3" />
		</>
	),
	acorn: () => (
		<>
			<path
				d="M12 20 C12 36 20 44 24 44 C28 44 36 36 36 20 Z"
				fill="#c99a5b"
				stroke={INK}
				strokeOpacity="0.3"
				strokeWidth="1.5"
			/>
			<path d="M9 20 C9 12 39 12 39 20 Z" fill="#7a5235" />
			<line x1="24" y1="13" x2="27" y2="6" stroke="#7a5235" strokeWidth="3" />
		</>
	),
	web: () => (
		<>
			<g stroke={INK} strokeOpacity="0.45" strokeWidth="2">
				<line x1="12" y1="12" x2="36" y2="14" />
				<line x1="12" y1="12" x2="24" y2="36" />
				<line x1="36" y1="14" x2="24" y2="36" />
				<line x1="36" y1="14" x2="40" y2="36" />
				<line x1="24" y1="36" x2="40" y2="36" />
			</g>
			<circle cx="12" cy="12" r="6" fill={LEAF} />
			<circle cx="36" cy="14" r="6" fill={SUN} />
			<circle cx="24" cy="36" r="6" fill={RED} />
			<circle cx="40" cy="36" r="5" fill={WATER} />
		</>
	),
	camera: () => (
		<>
			<rect
				x="10"
				y="12"
				width="28"
				height="26"
				rx="5"
				fill="#6b7b4e"
				stroke={INK}
				strokeOpacity="0.4"
				strokeWidth="2"
			/>
			<circle cx="24" cy="26" r="7" fill="#2f3a2a" stroke="#cfd8c0" strokeWidth="2" />
			<circle cx="16" cy="17" r="2" fill={RED} />
			<rect x="6" y="20" width="4" height="10" rx="1" fill={EARTH} />
		</>
	),
	dots: () => (
		<>
			{ground('#c9a678')}
			{[
				[9, 30],
				[17, 24],
				[25, 31],
				[33, 22],
				[40, 29],
				[13, 16],
				[29, 12],
			].map(([x, y]) => (
				<circle key={`${x}${y}`} cx={x} cy={y} r="3" fill="#7a5235" />
			))}
		</>
	),
	bulb: () => (
		<>
			<path
				d="M24 6 a12 12 0 0 1 7 22 v5 h-14 v-5 a12 12 0 0 1 7 -22 z"
				fill="#ffe08a"
				stroke="#c9a032"
				strokeWidth="2"
			/>
			<rect x="17" y="34" width="14" height="6" rx="2" fill={STONE} />
			<path d="M8 10 L4 7 M40 10 L44 7 M6 22 H2 M42 22 H46" stroke={SUN} strokeWidth="2.5" />
		</>
	),
	coin: () => (
		<>
			<circle cx="24" cy="24" r="17" fill={SUN} stroke="#c98a20" strokeWidth="2.5" />
			<circle cx="24" cy="24" r="11" fill="none" stroke="#c98a20" strokeWidth="2" />
		</>
	),
	shield: () => (
		<>
			<path
				d="M24 5 L40 11 V24 C40 34 32 41 24 44 C16 41 8 34 8 24 V11 Z"
				fill={LEAF}
				stroke={LEAF_DARK}
				strokeWidth="2"
			/>
			<path d="M16 24 L22 30 L32 18" fill="none" stroke="#fff" strokeWidth="4" />
		</>
	),
	bubbles: () => (
		<g fill="none" stroke={WATER} strokeWidth="2.5">
			<circle cx="18" cy="34" r="7" />
			<circle cx="30" cy="22" r="5" />
			<circle cx="22" cy="12" r="3" />
		</g>
	),
	sparkle: () => (
		<>
			<path d="M22 6 L26 18 L38 22 L26 26 L22 38 L18 26 L6 22 L18 18 Z" fill={SUN} />
			<path d="M38 32 L40 37 L45 39 L40 41 L38 46 L36 41 L31 39 L36 37 Z" fill={SUN} />
		</>
	),
	leaf: () => (
		<>
			<path d="M8 40 C8 18 22 8 42 6 C40 26 30 40 8 40 Z" fill={LEAF} stroke={LEAF_DARK} strokeWidth="2" />
			<path d="M8 40 L32 16" stroke={LEAF_DARK} strokeWidth="2" />
		</>
	),
	roots: () => (
		<>
			<rect x="4" y="18" width="40" height="26" rx="3" fill="#b9d6e8" />
			<rect x="14" y="10" width="20" height="8" rx="2" fill="#c49a6c" />
			<path d="M20 10 C18 6 22 4 24 2 M28 10 C30 6 26 4 30 2" stroke={LEAF} strokeWidth="3" fill="none" />
			<path
				d="M18 18 C16 28 20 34 16 42 M24 18 V44 M30 18 C32 28 28 34 32 42"
				stroke={EARTH}
				strokeWidth="2.5"
				fill="none"
			/>
		</>
	),
	raft: () => (
		<>
			<path d="M4 34 q5 -5 10 0 t10 0 t10 0 t10 0" fill="none" stroke={WATER} strokeWidth="3.5" />
			<rect
				x="10"
				y="24"
				width="28"
				height="7"
				rx="2"
				fill="#c49a6c"
				stroke={INK}
				strokeOpacity="0.35"
				strokeWidth="1.5"
			/>
			<path d="M16 24 C14 16 18 12 18 8 M24 24 V8 M32 24 C34 16 30 12 30 8" stroke={LEAF} strokeWidth="3" fill="none" />
		</>
	),
	algae: () => (
		<>
			<ellipse cx="24" cy="28" rx="20" ry="13" fill={WATER} />
			{[
				[16, 26, 6],
				[28, 24, 7],
				[22, 33, 5],
				[33, 32, 4],
			].map(([x, y, r]) => (
				<circle key={`${x}${y}`} cx={x} cy={y} r={r} fill="#7dbb4b" />
			))}
		</>
	),
	sand: () => (
		<>
			<path d="M4 40 C12 22 34 20 44 40 Z" fill={SAND} stroke="#c9a46a" strokeWidth="2" />
			{[
				[16, 34],
				[24, 30],
				[30, 35],
				[21, 38],
			].map(([x, y]) => (
				<circle key={`${x}${y}`} cx={x} cy={y} r="1.5" fill="#a8814a" />
			))}
		</>
	),
	shade: () => (
		<>
			<circle cx="38" cy="10" r="6" fill={SUN} />
			<ellipse cx="20" cy="38" rx="16" ry="5" fill="#000" opacity="0.18" />
			<path
				d="M8 36 C8 22 18 16 26 18 C32 20 34 28 34 36 Z"
				fill={STONE}
				stroke={INK}
				strokeOpacity="0.35"
				strokeWidth="1.5"
			/>
		</>
	),
	trail: () => (
		<>
			<rect x="4" y="4" width="40" height="40" rx="8" fill="#d8c49a" />
			<path d="M14 44 C14 30 34 26 30 4" fill="none" stroke="#b58c58" strokeWidth="9" />
			<circle cx="10" cy="14" r="3" fill={STONE} />
			<circle cx="38" cy="34" r="4" fill={STONE} />
		</>
	),
	tracks: () => (
		<g fill={INK} opacity="0.75">
			{[
				[14, 38, -10],
				[26, 30, 10],
				[18, 20, -10],
				[30, 12, 10],
			].map(([x, y, r]) => (
				<ellipse key={`${x}${y}`} cx={x} cy={y} rx="4" ry="6" transform={`rotate(${r} ${x} ${y})`} />
			))}
		</g>
	),
	pin: () => (
		<>
			<path
				d="M24 44 C14 30 10 24 10 18 a14 14 0 0 1 28 0 c0 6 -4 12 -14 26 z"
				fill={RED}
				stroke="#a3402f"
				strokeWidth="2"
			/>
			<circle cx="24" cy="18" r="5" fill="#fff" />
		</>
	),
	book: () => (
		<>
			<path d="M24 12 C18 8 10 8 6 10 V38 C10 36 18 36 24 40 Z" fill="#fbf7ee" stroke={INK} strokeWidth="2" />
			<path d="M24 12 C30 8 38 8 42 10 V38 C38 36 30 36 24 40 Z" fill="#fbf7ee" stroke={INK} strokeWidth="2" />
			<path d="M10 16 H19 M10 22 H19 M29 16 H38 M29 22 H38" stroke={STONE} strokeWidth="2" />
		</>
	),
	house: () => (
		<>
			<path d="M8 22 L24 8 L40 22" fill="none" stroke={RED} strokeWidth="4" />
			<rect
				x="12"
				y="21"
				width="24"
				height="20"
				rx="2"
				fill="#f0dfbf"
				stroke={INK}
				strokeOpacity="0.35"
				strokeWidth="1.5"
			/>
			<rect x="21" y="29" width="7" height="12" fill={EARTH} />
		</>
	),
	spiral: () => (
		<>
			<circle cx="24" cy="26" r="16" fill="#e9c99a" stroke="#b58c58" strokeWidth="2" />
			<path
				d="M24 26 a3 3 0 0 1 6 0 a6 6 0 0 1 -12 0 a9 9 0 0 1 18 0 a12 12 0 0 1 -24 0"
				fill="none"
				stroke="#9a6b44"
				strokeWidth="2.5"
			/>
		</>
	),
	clam: () => (
		<>
			<path d="M6 30 C6 14 42 14 42 30 L30 38 H18 Z" fill="#d7c6e8" stroke="#8f7aa8" strokeWidth="2" />
			<path d="M24 38 V18 M18 38 L14 20 M30 38 L34 20 M13 36 L8 26 M35 36 L40 26" stroke="#8f7aa8" strokeWidth="1.8" />
		</>
	),
	broom: () => (
		<>
			<line x1="34" y1="6" x2="22" y2="28" stroke={EARTH} strokeWidth="4" />
			<path d="M14 26 L30 32 L24 44 L6 38 Z" fill={SUN} stroke="#c9a032" strokeWidth="2" />
		</>
	),
	'turn-back': () => (
		<>
			<ellipse cx="24" cy="34" rx="16" ry="9" fill={STONE} stroke={INK} strokeOpacity="0.35" strokeWidth="1.5" />
			<path d="M12 18 a13 13 0 0 1 24 0" fill="none" stroke={LEAF} strokeWidth="3.5" />
			<path d="M36 10 V18 H28" fill="none" stroke={LEAF} strokeWidth="3.5" />
		</>
	),
	heart: () => (
		<path
			d="M24 42 C10 32 6 24 6 17 a9 9 0 0 1 18 -3 a9 9 0 0 1 18 3 c0 7 -4 15 -18 25 z"
			fill="#e8807a"
			stroke="#b9554f"
			strokeWidth="2"
		/>
	),
	fish: () => (
		<>
			<path d="M8 24 C14 14 30 14 36 24 C30 34 14 34 8 24 Z" fill="#8fb6cf" stroke="#4f7d99" strokeWidth="2" />
			<path d="M36 24 L44 16 V32 Z" fill="#8fb6cf" stroke="#4f7d99" strokeWidth="2" />
			<circle cx="15" cy="22" r="2" fill={INK} />
		</>
	),
	egg: () => (
		<>
			<ellipse cx="24" cy="26" rx="13" ry="17" fill="#f3ead6" stroke="#b9a57e" strokeWidth="2" />
			{[
				[19, 20],
				[28, 26],
				[22, 32],
				[30, 18],
			].map(([x, y]) => (
				<circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill="#9a855c" />
			))}
		</>
	),
	seed: () => (
		<g fill="#d2a865" stroke="#9a6b44" strokeWidth="1.5">
			<ellipse cx="16" cy="28" rx="5" ry="8" transform="rotate(-25 16 28)" />
			<ellipse cx="30" cy="22" rx="5" ry="8" transform="rotate(20 30 22)" />
			<ellipse cx="28" cy="38" rx="4" ry="6" transform="rotate(70 28 38)" />
		</g>
	),
	eye: () => (
		<>
			<path d="M4 24 C14 10 34 10 44 24 C34 38 14 38 4 24 Z" fill="#fbf7ee" stroke={INK} strokeWidth="2.5" />
			<circle cx="24" cy="24" r="8" fill="#b08a4e" />
			<circle cx="24" cy="24" r="3.5" fill={INK} />
		</>
	),
	fast: () => (
		<>
			<path d="M6 16 H18 M4 24 H16 M8 32 H18" stroke={STONE} strokeWidth="3" />
			<path d="M20 10 L44 24 L20 38 Z" fill="#6f9cc4" stroke={INK} strokeOpacity="0.3" strokeWidth="1.5" />
		</>
	),
	'reflect-sun': () => (
		<>
			<circle cx="12" cy="12" r="7" fill={SUN} />
			<path d="M18 18 L28 30 M28 30 L40 16" stroke={SUN} strokeWidth="3" strokeDasharray="3 3" />
			<rect x="10" y="32" width="30" height="10" rx="5" fill="#f3e6c9" stroke="#c9b48a" strokeWidth="2" />
		</>
	),
};
