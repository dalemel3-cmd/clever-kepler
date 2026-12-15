import { useSharedValue } from './sharedValue';
import { cleanCoachNames, EMPTY_COACHES } from './coachIdentity';

// [{ names: [...] }, save(updater)] - the coaches who can be named in the change history.
export const useCoachNames = () => useSharedValue('coach_names', cleanCoachNames, EMPTY_COACHES);
