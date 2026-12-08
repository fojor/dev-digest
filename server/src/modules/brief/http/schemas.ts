import { GenerateBriefBody, PrBriefResponse } from '@devdigest/shared';
import { IdParams } from '../../_shared/schemas.js';

export { IdParams };
export const BriefResponse = PrBriefResponse;
/** An absent body means a user-triggered run (`.nullish().transform`, not `.default`). */
export const GenerateBody = GenerateBriefBody.nullish().transform(
  (b) => b ?? { trigger: 'user' as const },
);
