import React from 'react';
import { Tv } from 'lucide-react';
import '../lifts/shilohRack.css';
import CoachBoardTab from '../lifts/coach/CoachBoardTab';
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';

// Programs > Whiteboard (v5.40.0): the same controls as the rack iPad's coach "TV board" tab, for a
// coach on a laptop or phone: which teams or programs show on the TV, TV-only groups, the day's note,
// racks. Saves to the shared whiteboard row; the TV picks it up within a minute.
export default function TvSetupScreen({ athletes, onOpenTv }) {
  const { programs, today } = useTodaysWorkouts(true);
  return (
    <div className="shiloh-rack rounded-lg p-4" data-testid="tv-setup" style={{ background: 'var(--sr-neutral-50, #f6f8fb)' }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold flex items-center gap-2"><Tv size={20} /> Whiteboard</h2>
        <button type="button" data-testid="tv-open" className="sr-btn sr-btn-primary min-h-[44px] px-4 font-bold" onClick={onOpenTv}>Show on the TV</button>
      </div>
      <CoachBoardTab athletes={athletes} programs={programs} today={today} />
    </div>
  );
}
