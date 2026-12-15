import { useSharedValue } from './sharedValue';
import { cleanAthleteGroups, EMPTY_GROUPS } from './athleteGroups';

// [{ groups: [{ id, name, athleteIds }] }, save(updater)] - see athleteGroups.js.
export const useAthleteGroups = () => useSharedValue('athlete_groups', cleanAthleteGroups, EMPTY_GROUPS);
