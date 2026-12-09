import React from 'react';
import { Tv } from 'lucide-react';
import '../lifts/shilohRack.css';
import CoachBoardTab from '../lifts/coach/CoachBoardTab';
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';

// Programs > Whiteboard: pick a team and a program for the weight-room TV, then "Show on the TV".
// Saves to the shared whiteboard row; the TV picks it up within a minute.
export default function TvSetupScreen({ onOpenTv }) {
  const { programs, today } = useTodaysWorkouts(true);
  return (
    <div className="shiloh-rack rounded-lg p-4" data-testid="tv-setup" style={{ background: 'var(--sr-neutral-50, #f6f8fb)', maxWidth: '860px' }}>
      <h2 className="text-xl font-bold flex items-center gap-2 m-0"><Tv size={20} /> Whiteboard</h2>
      <CoachBoardTab programs={programs} today={today} onOpenTv={onOpenTv} />
    </div>
  );
}
