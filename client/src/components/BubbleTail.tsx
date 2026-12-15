// The pointed tail at a chat bubble's top-left corner (the same 10 x 12 px shape as the live chat's astrologer bubbles):
// 8 px stick out to the left and 2 px lie over the box's border, from its outer top edge (top -1px). Put it inside a
// positioned element whose box has `rounded-tl-none`, and pass the box's background and border colours.
export const LeftBubbleTail = ({ fill = '#FFFFFF', stroke = '#F3E8FF' }: { fill?: string; stroke?: string }) => (
	<svg
		aria-hidden
		width='10'
		height='12'
		viewBox='0 0 10 12'
		className='absolute pointer-events-none'
		style={{ top: -1, left: -9 }}
	>
		<path
			d='M10 0 H0 L8 12 H10 Z'
			fill={fill}
		/>
		{/* the box's border, continued around the tail */}
		<path
			d='M10 0.5 H0.9 L8.5 12'
			fill='none'
			stroke={stroke}
			strokeWidth='1'
		/>
	</svg>
);

// The same tail mirrored, at a bubble's top-right corner (the user's own bubbles). Put it inside a positioned element
// whose box has `rounded-tr-none`, and pass the box's background and border colours.
export const RightBubbleTail = ({ fill = '#FFFFFF', stroke = '#F3E8FF' }: { fill?: string; stroke?: string }) => (
	<svg
		aria-hidden
		width='10'
		height='12'
		viewBox='0 0 10 12'
		className='absolute pointer-events-none'
		style={{ top: -1, right: -9 }}
	>
		<path
			d='M0 0 H10 L2 12 H0 Z'
			fill={fill}
		/>
		{/* the box's border, continued around the tail */}
		<path
			d='M0 0.5 H9.1 L1.5 12'
			fill='none'
			stroke={stroke}
			strokeWidth='1'
		/>
	</svg>
);
