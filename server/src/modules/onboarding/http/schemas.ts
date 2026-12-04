import { z } from 'zod';
import { OnboardingView } from '@devdigest/shared';

export const RepoParams = z.object({ repoId: z.string().uuid() });
export { OnboardingView };
