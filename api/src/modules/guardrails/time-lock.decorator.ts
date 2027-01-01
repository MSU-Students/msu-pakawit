import { SetMetadata } from '@nestjs/common';

export const TIME_LOCK_FEATURE_KEY = 'time_lock_feature';

export const TimeLockFeature = (feature: string) =>
  SetMetadata(TIME_LOCK_FEATURE_KEY, feature);
