import React from 'react';
import '../lifts/shilohRack.css';
import CoachBoardTab from '../lifts/coach/CoachBoardTab';
import { useTodaysWorkouts } from '../programs/useTodaysWorkouts';
import { PageTitle } from '../../components/PageTitle';

// Programs > Whiteboard: pick a team and a program for the weight-room TV, then "Show on the TV".
// Saves to the shared whiteboard row; the TV picks it up within a minute.
export default function TvSetupScreen({ onOpenTv }) {
  const { programs, today } = useTodaysWorkouts(true);
  return (
    <div className="flex flex-col gap-6" data-testid="tv-setup">
      <header className="page-head"><PageTitle eyebrow="Programs" sub="Choose what the weight-room TV shows.">Whiteboard</PageTitle></header>
      <div className="shiloh-rack tv-setup-app" style={{ maxWidth: '860px' }}>
        <CoachBoardTab programs={programs} today={today} onOpenTv={onOpenTv} />
      </div>
    </div>
  );
}
